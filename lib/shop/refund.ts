// The one place money moves for a refund (step 12's OR-refund, OR-refunded,
// OR-refund-failed, EM-refunded, and step 9's cancel steps). Server only.
//
// Tshepo decided on 1 Jan 2027 ("Send it back"): a store's refunds go back
// through that store's own PayFast or Paystack account. sendRefund asks the
// company that took the order's payment to send the money back, with the
// account the store's checkout pays into (lib/store-pay.ts,
// lib/store-paystack.ts). No key, passphrase or company body is ever logged
// or returned: only a short code.
//
//   PayFast:  POST https://api.payfast.co.za/refunds/<payment id>, signed
//             like the subscription calls (merchant-id, version, timestamp,
//             signature over every header and body value), body amount in
//             cents. ok only on 2xx with status "success". PayFast's sandbox
//             offers no refunds, so a sandbox account is never called: it
//             answers "sandbox" (OR-refund-failed). A debit card PayFast
//             can't refund comes back refused, the same.
//   Paystack: POST https://api.paystack.co/refund with the transaction and
//             the amount in cents (Bearer secret key; test keys work in test
//             mode). ok only on 2xx, status true and a refund pending,
//             processing or processed.
//
// refundOrder is the money-safety wrapper every caller goes through: the
// order's row is locked (SELECT ... FOR UPDATE), the amount is checked again
// against what was paid less what was already refunded or is in flight, and a
// "sending" RefundAttempt (the history line: who, how much) is written in the
// same transaction before the call. A second press at the same time finds the
// try in flight and stops. A timeout, no connection, a 5xx or an unclear body
// is recorded "unknown", never "failed": the company may have sent it. An
// unknown try (or one left "sending" by a crash) counts against what can be
// refunded and blocks every new try until the company itself answers
// (checkRefund); only that clear answer moves it to sent or failed. The amount always
// comes from the server's own record; nothing here takes a payee or account.
//
// The steps are open by default; ORDER_CANCEL=off shuts refunds, cancels and
// returns again (lib/shop/refunds-open.ts).
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { apiSignature, payfastMode } from "@/lib/payfast";
import { PAYSTACK_API, paystackMode } from "@/lib/paystack";
import { storeMerchant } from "@/lib/store-pay";
import { storePaystack } from "@/lib/store-paystack";
export { refundsOpen } from "./refunds-open";

/** "unknown": a timeout, no connection, a server error or an unclear body.
 *  The company may have sent the money, so it is never treated as refused. */
export type RefundAnswer = { ok: true; code: string; refId?: string } | { ok: false; reason: "refused" | "not_available" | "unknown"; code: string; refId?: string };

/** What the refund call needs to see of a response. */
export type RefundFetcher = (url: string, init: RequestInit) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface RefundOrder {
  storeId: string;
  paymentProvider: string;
  payfastPaymentId: string | null;
  paystackTransactionId: string | null;
}

export const PAYFAST_REFUND_URL = "https://api.payfast.co.za/refunds/";
export const PAYSTACK_REFUND_URL = `${PAYSTACK_API}/refund`;
const TIMEOUT_MS = 15_000;
const MAX_CENTS = 100_000_000;

const fail = (code: string, reason: "refused" | "not_available" | "unknown" = "refused"): RefundAnswer => ({ ok: false, reason, code });
const unknown = (code: string): RefundAnswer => ({ ok: false, reason: "unknown", code });
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const errCode = (err: unknown) => (err instanceof Error && err.name === "TimeoutError" ? "timeout" : "unreachable");

async function readJson(res: { json(): Promise<unknown> }): Promise<Record<string, unknown>> {
  try {
    return obj(await res.json());
  } catch {
    return {};
  }
}

async function payfastRefund(order: RefundOrder, cents: number, fetcher: RefundFetcher): Promise<RefundAnswer> {
  if (payfastMode() === "off") return fail("not_linked", "not_available");
  const store = await prisma.store.findUnique({
    where: { id: order.storeId },
    select: { payfastMerchantId: true, payfastMerchantKey: true, payfastPassphrase: true, usePlatformSandbox: true },
  });
  const creds = store ? storeMerchant(store).creds : null;
  if (!creds || !/^\d{8,20}$/.test(creds.merchantId)) return fail("not_linked", "not_available");
  // PayFast's sandbox has no refunds: never pretend one went.
  if (creds.mode === "sandbox") return fail("sandbox", "not_available");
  const id = order.payfastPaymentId ?? "";
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) return fail("no_payment_id");
  const headers: Record<string, string> = {
    "merchant-id": creds.merchantId,
    version: "v1",
    timestamp: `${new Date().toISOString().slice(0, 19)}+00:00`,
  };
  // Kgosi sends the shopper its own email (EM-refunded), so PayFast doesn't.
  const body = { amount: String(cents), notify_buyer: "0" };
  const signature = apiSignature({ ...headers, ...body }, creds.passphrase);
  try {
    const res = await fetcher(`${PAYFAST_REFUND_URL}${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { ...headers, signature, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await readJson(res);
    if (res.status >= 200 && res.status < 300 && String(data.status ?? "").toLowerCase() === "success") return { ok: true, code: "accepted" };
    // Only a 4xx is a clear refusal; a 5xx or an unclear 2xx may have sent it.
    if (res.status >= 400 && res.status < 500) return fail(`payfast_${res.status}`);
    return unknown(`payfast_${res.status}`);
  } catch (err) {
    return unknown(errCode(err));
  }
}

async function paystackRefund(order: RefundOrder, cents: number, fetcher: RefundFetcher): Promise<RefundAnswer> {
  if (paystackMode() === "off") return fail("not_linked", "not_available");
  const store = await prisma.store.findUnique({ where: { id: order.storeId }, select: { paystackSecretKey: true, usePlatformSandbox: true } });
  const creds = store ? storePaystack(store).creds : null;
  if (!creds) return fail("not_linked", "not_available");
  const transaction = order.paystackTransactionId ?? "";
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(transaction)) return fail("no_payment_id");
  try {
    const res = await fetcher(PAYSTACK_REFUND_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${creds.secretKey}`, "content-type": "application/json" },
      body: JSON.stringify({ transaction, amount: cents }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = await readJson(res);
    const state = String(obj(data.data).status ?? "").toLowerCase();
    // Paystack's own id for the refund, when the answer carries one.
    const rawId = obj(data.data).id;
    const refId = (typeof rawId === "number" || typeof rawId === "string") && /^[A-Za-z0-9_-]{1,40}$/.test(String(rawId)) ? String(rawId) : undefined;
    if (res.status >= 200 && res.status < 300 && data.status === true && ["pending", "processing", "processed"].includes(state)) return { ok: true, code: "accepted", refId };
    if (res.status >= 400 && res.status < 500) return fail(`paystack_${res.status}`);
    if (res.status >= 200 && res.status < 300 && data.status === false) return fail(`paystack_${res.status}`);
    return { ...unknown(`paystack_${res.status}`), refId };
  } catch (err) {
    return unknown(errCode(err));
  }
}

/** Asks the order's payment company to send `cents` back, through the
 *  store's own account. ok only when the company accepted the refund. */
export async function sendRefund(order: RefundOrder, cents: number, fetcher: RefundFetcher = fetch as unknown as RefundFetcher): Promise<RefundAnswer> {
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_CENTS) return fail("bad_amount");
  if (order.paymentProvider === "payfast") return payfastRefund(order, cents, fetcher);
  if (order.paymentProvider === "paystack") return paystackRefund(order, cents, fetcher);
  return fail("not_linked", "not_available");
}

// ------------------------------------------------------------ the check --

export const PAYSTACK_REFUND_LIST_URL = `${PAYSTACK_API}/refund`;
/** The one safe time for an open try, well above both calls' 15-second
 *  timeout: a try still "sending" this long after it began lost its answer
 *  and is treated exactly like an "unknown" one (re-checked, confirmable by
 *  the owner, worded as unclear); and Paystack's list is never read sooner
 *  than this after a try began, so a refund Paystack creates late is seen. */
export const STALE_SENDING_MS = 120_000;
/** A Paystack refund counts as this try's only if Paystack made it from a
 *  little before the try began (clocks differ) up to the safe time after. */
const MATCH_BEFORE_MS = 60_000;
/** The code an open try gets once a check came back unclear: only then does
 *  an unclear Paystack try offer the owner's "I refunded in Paystack". */
export const CHECKED_UNCLEAR = "checked_unclear";

/** A try with no clear answer: "unknown", or "sending" past the safe time. */
export const isOpenAttempt = (a: { state: string; createdAt: Date }, now: Date = new Date()) =>
  a.state === "unknown" || (a.state === "sending" && now.getTime() - a.createdAt.getTime() > STALE_SENDING_MS);

export type CheckAnswer = "sent" | "not_sent" | "unclear" | "too_soon";

/** The open try being checked. */
export interface CheckAttempt {
  cents: number;
  createdAt: Date;
  providerRefId?: string | null;
}

/** Asks the company itself whether an unclear refund went. Paystack: its
 *  documented refund list for the transaction (GET /refund?transaction=…).
 *  Every refund that isn't failed or reversed is set against every refund
 *  Kgosi knows about for the transaction (`knownCents`: sent by Kgosi, or
 *  marked refunded by the owner from their own account). When Paystack's
 *  first answer carried its refund id, only that refund decides. Otherwise
 *  this try's refund must be the one listed refund of exactly its amount made
 *  within its time window, with everything else listed adding up to what
 *  Kgosi knows; nothing in the window and the rest adding up: it didn't go.
 *  Anything else is unclear. Never read before the safe time ("too_soon").
 *  PayFast documents no reliable way to list a payment's refunds, so a
 *  PayFast try stays unclear until the owner confirms it in their account. */
export async function checkRefund(
  order: RefundOrder,
  attempt: CheckAttempt,
  knownCents: number,
  fetcher: RefundFetcher = fetch as unknown as RefundFetcher,
  now: Date = new Date(),
): Promise<CheckAnswer> {
  if (order.paymentProvider !== "paystack" || paystackMode() === "off") return "unclear";
  if (now.getTime() - attempt.createdAt.getTime() < STALE_SENDING_MS) return "too_soon";
  const store = await prisma.store.findUnique({ where: { id: order.storeId }, select: { paystackSecretKey: true, usePlatformSandbox: true } });
  const creds = store ? storePaystack(store).creds : null;
  const transaction = order.paystackTransactionId ?? "";
  if (!creds || !/^[A-Za-z0-9_-]{1,100}$/.test(transaction)) return "unclear";
  try {
    const url = `${PAYSTACK_REFUND_LIST_URL}?${new URLSearchParams({ transaction, currency: "ZAR", perPage: "100" }).toString()}`;
    const res = await fetcher(url, {
      method: "GET",
      headers: { authorization: `Bearer ${creds.secretKey}` },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status < 200 || res.status >= 300) return "unclear";
    const data = await readJson(res);
    if (data.status !== true || !Array.isArray(data.data) || data.data.length >= 100) return "unclear";
    const from = attempt.createdAt.getTime() - MATCH_BEFORE_MS;
    const to = attempt.createdAt.getTime() + STALE_SENDING_MS;
    const ref = attempt.providerRefId ?? null;
    let listed = 0;
    let byRef: "sent" | "not_sent" | null = null;
    const inWindow: number[] = [];
    for (const item of data.data as unknown[]) {
      const row = obj(item);
      const state = String(row.status ?? "").toLowerCase();
      const gone = state === "failed" || state === "reversed";
      if (ref !== null && String(row.id ?? "") === ref) byRef = gone ? "not_sent" : "sent";
      if (gone) continue;
      const amount = Number(row.amount);
      if (!Number.isSafeInteger(amount) || amount < 0) return "unclear";
      listed += amount;
      if (amount === attempt.cents) {
        const at = Date.parse(String(row.createdAt ?? row.created_at ?? ""));
        // A same-amount refund with no readable time can't be placed.
        if (!Number.isFinite(at)) return "unclear";
        if (at >= from && at <= to) inWindow.push(amount);
      }
    }
    if (ref !== null) return byRef ?? "unclear";
    if (inWindow.length === 0) return listed === knownCents ? "not_sent" : "unclear";
    if (inWindow.length === 1 && listed - attempt.cents === knownCents) return "sent";
    return "unclear";
  } catch {
    return "unclear";
  }
}

/** Every refund Kgosi knows went for this order: sent by Kgosi, a cancel the
 *  owner confirmed, or a return the owner marked refunded from their account. */
export async function knownRefundedCents(db: Pick<Tx, "refundAttempt" | "storeReturn">, orderId: string): Promise<number> {
  const sent = await db.refundAttempt.aggregate({ where: { orderId, OR: [{ state: "sent" }, { state: "owner", kind: "cancel" }] }, _sum: { cents: true } });
  const marked = await db.storeReturn.aggregate({ where: { orderId, status: "refunded", refundedByOwner: true }, _sum: { refundCents: true } });
  return (sent._sum.cents ?? 0) + (marked._sum.refundCents ?? 0);
}

// ------------------------------------------------------------ the guard --

type Tx = Prisma.TransactionClient;
export interface LockedOrder {
  id: string;
  storeId: string;
  status: string;
  totalCents: number;
  refundState: string | null;
  paymentProvider: string;
  payfastPaymentId: string | null;
  paystackTransactionId: string | null;
}

export type RefundOrderResult =
  | { ok: true; attemptId: string }
  | { ok: false; reason: "not_found" | "busy" | "over" | "claim" }
  | { ok: false; reason: "failed" | "unknown"; code: string; attemptId: string };

/** The tries whose answer is still open: "unknown", or "sending" long past the call. */
const openWhere = (orderId: string, now: Date) => ({
  orderId,
  OR: [{ state: "unknown" }, { state: "sending", createdAt: { lt: new Date(now.getTime() - STALE_SENDING_MS) } }],
});

/** What was paid less what was refunded, marked refunded, or is in flight. */
export async function refundableCents(tx: Tx, order: { id: string; totalCents: number }): Promise<number> {
  // A cancel's try the owner confirmed in PayFast counts as sent (a return's
  // counts through its request, below).
  const taken = await tx.refundAttempt.aggregate({
    where: { orderId: order.id, OR: [{ state: { in: ["sending", "unknown", "sent"] } }, { state: "owner", kind: "cancel" }] },
    _sum: { cents: true },
  });
  // Refunds the owner sent from their own account and marked here.
  const marked = await tx.storeReturn.aggregate({ where: { orderId: order.id, status: "refunded", refundedByOwner: true }, _sum: { refundCents: true } });
  return Math.max(0, order.totalCents - (taken._sum.cents ?? 0) - (marked._sum.refundCents ?? 0));
}

/** Sends one refund for an order of this store, safely (see the top).
 *  `cents` picks the amount from the server's record under the lock; `claim`
 *  runs under the lock and moves the caller's own row one step (false: stop). */
export async function refundOrder(opts: {
  storeId: string;
  orderId: string;
  kind: "return" | "cancel";
  returnId?: string;
  byUserId: string;
  /** A cancel's reason, kept on the try (see confirmCancelRefund). */
  reason?: string;
  cents: (order: LockedOrder, left: number) => number;
  claim: (tx: Tx, order: LockedOrder, cents: number) => Promise<boolean>;
  fetcher?: RefundFetcher;
  now?: Date;
}): Promise<RefundOrderResult> {
  const now = opts.now ?? new Date();
  // An open try is settled by the company's own answer before any new try.
  const open = await prisma.refundAttempt.findFirst({ where: openWhere(opts.orderId, now), orderBy: { createdAt: "asc" } });
  if (open) {
    // Only the caller that made it settles it; anyone else waits.
    if (open.storeId !== opts.storeId || open.kind !== opts.kind || (open.returnId ?? null) !== (opts.returnId ?? null)) return { ok: false, reason: "busy" };
    const order = await prisma.storeOrder.findFirst({
      where: { id: opts.orderId, storeId: opts.storeId },
      select: { storeId: true, paymentProvider: true, payfastPaymentId: true, paystackTransactionId: true },
    });
    if (!order) return { ok: false, reason: "not_found" };
    const known = await knownRefundedCents(prisma, opts.orderId);
    const check = await checkRefund(order, open, known, opts.fetcher, now);
    // Too soon to read Paystack's list: still open, nothing marked checked.
    if (check === "too_soon") return { ok: false, reason: "unknown", code: open.code ?? "unknown", attemptId: open.id };
    if (check === "unclear") {
      // A stale "sending" try becomes "unknown"; either way a check came back
      // unclear, which opens the owner's "I refunded in {provider}".
      await prisma.refundAttempt.updateMany({ where: { id: open.id, state: open.state }, data: { state: "unknown", code: CHECKED_UNCLEAR } });
      return { ok: false, reason: "unknown", code: CHECKED_UNCLEAR, attemptId: open.id };
    }
    const moved = await prisma.refundAttempt.updateMany({
      where: { id: open.id, state: open.state },
      data: { state: check === "sent" ? "sent" : "failed", code: check === "sent" ? "checked_sent" : "checked_not_sent", doneAt: now },
    });
    if (moved.count !== 1) return { ok: false, reason: "busy" };
    if (check === "sent") return { ok: true, attemptId: open.id };
    // Clearly not sent: a new try may go below.
  }
  const started = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedOrder[]>`
      SELECT "id", "storeId", "status", "totalCents", "refundState", "paymentProvider", "payfastPaymentId", "paystackTransactionId"
      FROM "StoreOrder" WHERE "id" = ${opts.orderId} AND "storeId" = ${opts.storeId}
      FOR UPDATE`;
    const order = rows[0];
    if (!order) return { ok: false as const, reason: "not_found" as const };
    if ((await tx.refundAttempt.count({ where: { orderId: order.id, state: { in: ["sending", "unknown"] } } })) > 0) return { ok: false as const, reason: "busy" as const };
    const left = await refundableCents(tx, order);
    const cents = opts.cents(order, left);
    if (!Number.isSafeInteger(cents) || cents <= 0 || cents > left) return { ok: false as const, reason: "over" as const };
    if (!(await opts.claim(tx, order, cents))) return { ok: false as const, reason: "claim" as const };
    const attempt = await tx.refundAttempt.create({
      data: { storeId: order.storeId, orderId: order.id, kind: opts.kind, returnId: opts.returnId ?? null, reason: opts.reason ?? null, cents, provider: order.paymentProvider, byUserId: opts.byUserId },
      select: { id: true },
    });
    return { ok: true as const, order, cents, attemptId: attempt.id };
  });
  if (!started.ok) return started;
  let answer: RefundAnswer;
  try {
    answer = await sendRefund(started.order, started.cents, opts.fetcher);
  } catch {
    answer = unknown("error");
  }
  const state = answer.ok ? "sent" : answer.reason === "unknown" ? "unknown" : "failed";
  await prisma.refundAttempt.updateMany({
    where: { id: started.attemptId, state: "sending" },
    data: { state, code: answer.code.slice(0, 40), providerRefId: answer.refId ?? null, doneAt: state === "unknown" ? null : now },
  });
  if (answer.ok) return { ok: true, attemptId: started.attemptId };
  return { ok: false, reason: state === "unknown" ? "unknown" : "failed", code: answer.code, attemptId: started.attemptId };
}
