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
// try in flight and stops. A try left "sending" by a crash is never retried
// by itself, and still counts against what can be refunded. The amount always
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

export type RefundAnswer = { ok: true; code: string } | { ok: false; reason: "refused" | "not_available"; code: string };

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

const fail = (code: string, reason: "refused" | "not_available" = "refused"): RefundAnswer => ({ ok: false, reason, code });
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
    return fail(`payfast_${res.status}`);
  } catch (err) {
    return fail(errCode(err));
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
    if (res.status >= 200 && res.status < 300 && data.status === true && ["pending", "processing", "processed"].includes(state)) return { ok: true, code: "accepted" };
    return fail(`paystack_${res.status}`);
  } catch (err) {
    return fail(errCode(err));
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
  | { ok: false; reason: "failed"; code: string; attemptId: string };

/** What was paid less what was refunded, marked refunded, or is in flight. */
export async function refundableCents(tx: Tx, order: { id: string; totalCents: number }): Promise<number> {
  const taken = await tx.refundAttempt.aggregate({ where: { orderId: order.id, state: { in: ["sending", "sent"] } }, _sum: { cents: true } });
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
  cents: (order: LockedOrder, left: number) => number;
  claim: (tx: Tx, order: LockedOrder, cents: number) => Promise<boolean>;
  fetcher?: RefundFetcher;
  now?: Date;
}): Promise<RefundOrderResult> {
  const started = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedOrder[]>`
      SELECT "id", "storeId", "status", "totalCents", "refundState", "paymentProvider", "payfastPaymentId", "paystackTransactionId"
      FROM "StoreOrder" WHERE "id" = ${opts.orderId} AND "storeId" = ${opts.storeId}
      FOR UPDATE`;
    const order = rows[0];
    if (!order) return { ok: false as const, reason: "not_found" as const };
    if ((await tx.refundAttempt.count({ where: { orderId: order.id, state: "sending" } })) > 0) return { ok: false as const, reason: "busy" as const };
    const left = await refundableCents(tx, order);
    const cents = opts.cents(order, left);
    if (!Number.isSafeInteger(cents) || cents <= 0 || cents > left) return { ok: false as const, reason: "over" as const };
    if (!(await opts.claim(tx, order, cents))) return { ok: false as const, reason: "claim" as const };
    const attempt = await tx.refundAttempt.create({
      data: { storeId: order.storeId, orderId: order.id, kind: opts.kind, returnId: opts.returnId ?? null, cents, provider: order.paymentProvider, byUserId: opts.byUserId },
      select: { id: true },
    });
    return { ok: true as const, order, cents, attemptId: attempt.id };
  });
  if (!started.ok) return started;
  let answer: RefundAnswer;
  try {
    answer = await sendRefund(started.order, started.cents, opts.fetcher);
  } catch {
    answer = fail("error");
  }
  await prisma.refundAttempt.updateMany({
    where: { id: started.attemptId, state: "sending" },
    data: { state: answer.ok ? "sent" : "failed", code: answer.code.slice(0, 40), doneAt: opts.now ?? new Date() },
  });
  return answer.ok ? { ok: true, attemptId: started.attemptId } : { ok: false, reason: "failed", code: answer.code, attemptId: started.attemptId };
}
