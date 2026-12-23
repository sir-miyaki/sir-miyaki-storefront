// Paystack for store orders: sends the shopper to Paystack's hosted checkout,
// and marks the order paid only after Paystack itself, asked with the store's
// own secret key, says the payment succeeded for the order's amount in rand.
// A notice (webhook) or the shopper coming back from Paystack only prompts
// that check; neither counts as payment on its own. Money that can't be
// applied (a second payment, or one for a cancelled order) is kept in the
// payment log for a refund.
import { randomInt } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  accountIdOf,
  initializeTransaction,
  verifyTransaction,
  webhookSignatureOk,
  type Fetcher,
  type PaystackCreds,
  type VerifiedTransaction,
} from "@/lib/paystack";
import { publicUrl } from "@/lib/secret";
import { storePaystack } from "@/lib/store-paystack";
import { orderProvider } from "@/lib/store-payments";
import { markOrderPaid } from "./paid";
import { REFERENCE_ALPHABET } from "./reference";

/** A trip to Paystack's checkout is reused for this long before a new one starts. */
export const ATTEMPT_REUSE_MS = 10 * 60_000;
/** Most trips to Paystack one order may start (reloads, retries). */
export const MAX_ATTEMPTS = 10;

const ATTEMPT_RE = /^KG-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;

export function isAttemptReference(value: string): boolean {
  return ATTEMPT_RE.test(value);
}

/** The order's reference plus four characters: one per trip to Paystack. */
export function newAttemptReference(orderReference: string): string {
  let code = "";
  for (let i = 0; i < 4; i++) code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return `${orderReference}-${code}`;
}

type StoreForPay = Parameters<typeof storePaystack>[0] & { slug: string };

export type StartResult =
  | { ok: true; checkoutUrl: string }
  | { ok: false; reason: "paid" | "not_waiting" | "closed" | "too_many" | "unavailable" | "busy" };

/** How long one request may take to start a trip before another may try. */
export const START_LEASE_MS = 60_000;

type AttemptRow = { reference: string; authorizationUrl: string; createdAt: Date; accountId: string };

function reusable(latest: AttemptRow | undefined, accountId: string, now: number): latest is AttemptRow {
  return Boolean(latest && latest.accountId === accountId && now - latest.createdAt.getTime() < ATTEMPT_REUSE_MS);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Starts (or reuses) a trip to Paystack's checkout for a waiting order.
 *  One request at a time per order (a short lease on the order row, so no
 *  database connection is held while Paystack answers): two pay-page loads at
 *  once can't start two trips. */
export async function startPaystackPayment(
  store: StoreForPay,
  order: { id: string; reference: string; email: string; totalCents: number; status: string; paymentProvider: string },
  opts: { fetcher?: Fetcher; now?: () => number; makeReference?: (orderReference: string) => string; waitMs?: number } = {},
): Promise<StartResult> {
  if (order.status !== "pending_payment" || orderProvider(order) !== "paystack") return { ok: false, reason: "not_waiting" };
  const creds = storePaystack(store).creds;
  if (!creds) return { ok: false, reason: "closed" };
  const accountId = accountIdOf(creds.secretKey);
  const clock = opts.now ?? Date.now;
  const attemptsOf = () =>
    prisma.paystackAttempt.findMany({
      where: { orderId: order.id },
      orderBy: { createdAt: "desc" },
      select: { reference: true, authorizationUrl: true, createdAt: true, accountId: true },
    });

  let attempts = await attemptsOf();
  if (reusable(attempts[0], accountId, clock())) return { ok: true, checkoutUrl: attempts[0].authorizationUrl };
  // Before a new trip, make sure no earlier trip already paid: an older
  // Paystack page can still be open in another tab.
  for (const attempt of attempts) {
    const outcome = await confirmPaystackReference(attempt.reference, { fetcher: opts.fetcher, via: "return" });
    if (outcome.applied === "order_paid") return { ok: false, reason: "paid" };
  }
  const fresh = await prisma.storeOrder.findUnique({ where: { id: order.id }, select: { status: true } });
  if (fresh?.status !== "pending_payment") return { ok: false, reason: "not_waiting" };
  if (attempts.length >= MAX_ATTEMPTS) return { ok: false, reason: "too_many" };

  // Take the lease. Whoever doesn't get it waits a moment for the trip the
  // other request is starting.
  const lease = new Date(clock() + START_LEASE_MS);
  const taken = await prisma.storeOrder.updateMany({
    where: { id: order.id, status: "pending_payment", OR: [{ paystackStartUntil: null }, { paystackStartUntil: { lt: new Date(clock()) } }] },
    data: { paystackStartUntil: lease },
  });
  if (taken.count !== 1) {
    const waitMs = opts.waitMs ?? 4_000;
    for (let waited = 0; waited < waitMs; waited += 250) {
      await sleep(250);
      attempts = await attemptsOf();
      if (reusable(attempts[0], accountId, clock())) return { ok: true, checkoutUrl: attempts[0].authorizationUrl };
    }
    return { ok: false, reason: "busy" };
  }
  try {
    attempts = await attemptsOf();
    if (reusable(attempts[0], accountId, clock())) return { ok: true, checkoutUrl: attempts[0].authorizationUrl };
    for (let tries = 0; tries < 3; tries++) {
      const reference = (opts.makeReference ?? newAttemptReference)(order.reference);
      if (await prisma.paystackAttempt.findUnique({ where: { reference }, select: { id: true } })) continue;
      const init = await initializeTransaction({
        creds,
        email: order.email,
        amountCents: order.totalCents,
        reference,
        callbackUrl: `${publicUrl()}/${store.slug}/order/${order.reference}`,
        fetcher: opts.fetcher,
      });
      if (!init.ok) {
        console.warn(`paystack: could not start a payment (${init.reason})`);
        return { ok: false, reason: "unavailable" };
      }
      await prisma.paystackAttempt.create({
        data: { reference, orderId: order.id, authorizationUrl: init.authorizationUrl, accountId },
      });
      return { ok: true, checkoutUrl: init.authorizationUrl };
    }
    return { ok: false, reason: "unavailable" };
  } finally {
    // Only our own lease: if it ran out and another request took it, leave theirs.
    await prisma.storeOrder.updateMany({ where: { id: order.id, paystackStartUntil: lease }, data: { paystackStartUntil: null } });
  }
}

export interface PaystackOutcome {
  refId: string;
  valid: boolean;
  reason: string;
  /** What changed: "order_paid" or "none". */
  applied: string;
}

async function loadAttempt(reference: string) {
  if (!isAttemptReference(reference)) return null;
  return prisma.paystackAttempt.findUnique({
    where: { reference },
    include: { order: { include: { store: true, lines: true } } },
  });
}

/** True when Paystack charged the order's amount: exactly, or, when the owner
 *  passes Paystack's fee on to shoppers, the amount asked for is exact and the
 *  charge covers it. */
function amountMatches(tx: VerifiedTransaction, totalCents: number): boolean {
  if (tx.amountCents === totalCents) return true;
  return tx.requestedCents === totalCents && tx.amountCents >= totalCents;
}

/** Asks Paystack how one trip went and applies it to the order.
 *  `via` only says what prompted the check, for the payment log. */
export async function confirmPaystackReference(
  reference: string,
  opts: { fetcher?: Fetcher; via: "webhook" | "return"; creds?: PaystackCreds },
): Promise<PaystackOutcome> {
  const attempt = await loadAttempt(reference);
  if (!attempt) return { refId: reference.slice(0, 100), valid: false, reason: "unknown_reference", applied: "none" };
  const order = attempt.order;
  const base = { refId: order.reference };
  if (orderProvider(order) !== "paystack") return { ...base, valid: false, reason: "wrong_provider", applied: "none" };
  // strict: a saved key that can't be opened throws, so a notice is answered
  // with an error and Paystack sends it again once the key is back.
  const creds = opts.creds ?? storePaystack(order.store, { strict: true }).creds;
  if (!creds) return { ...base, valid: false, reason: "no_account", applied: "none" };
  if (accountIdOf(creds.secretKey) !== attempt.accountId) {
    // The trip was paid into an account whose key the store no longer has.
    console.warn("paystack: a trip was started with a Paystack account the store no longer uses");
    return { ...base, valid: false, reason: "account_changed", applied: "none" };
  }

  const check = await verifyTransaction({ creds, reference, fetcher: opts.fetcher });
  if (!check.ok) return { ...base, valid: false, reason: `not_confirmed:${check.reason}`, applied: "none" };
  const tx = check.transaction;
  if (tx.reference !== reference) return record({ ...base, valid: false, reason: "wrong_reference", applied: "none" }, opts.via, tx);
  // A declined card, an abandoned page and the like change nothing: the
  // shopper can try again, and only a success pays.
  if (tx.status !== "success") return { ...base, valid: true, reason: "ok", applied: "none" };
  if (tx.currency !== "ZAR") return record({ ...base, valid: false, reason: "wrong_currency", applied: "none" }, opts.via, tx);
  if (!amountMatches(tx, order.totalCents)) return record({ ...base, valid: false, reason: "wrong_amount", applied: "none" }, opts.via, tx);

  // Paystack's id for the payment, or its reference when Paystack gives none.
  const paymentId = tx.id ?? tx.reference;
  if (await markOrderPaid(order, { paystackTransactionId: paymentId })) {
    return record({ ...base, valid: true, reason: "ok", applied: "order_paid" }, opts.via, tx);
  }
  const now = await prisma.storeOrder.findUnique({ where: { id: order.id }, select: { status: true, paystackTransactionId: true } });
  const settled = now?.status === "paid" || now?.status === "fulfilled";
  if (settled && (now?.paystackTransactionId === paymentId || now?.paystackTransactionId === tx.reference)) {
    // The same payment again (Paystack resends, or the shopper comes back).
    return { ...base, valid: true, reason: "ok", applied: "none" };
  }
  // Real money that can't be applied: a second payment on a paid order, or a
  // payment for an order that was cancelled. Kept for the owner to refund.
  const reason = settled ? "duplicate_payment" : "needs_refund";
  console.warn(`paystack: a successful payment couldn't be applied (${reason}); refund it`);
  return record({ ...base, valid: true, reason, applied: "none" }, opts.via, tx);
}

/** Keeps every confirmed answer from Paystack that changed or refused
 *  something, or needs a refund, without any card or customer details. */
async function record(outcome: PaystackOutcome, via: "webhook" | "return", tx: VerifiedTransaction): Promise<PaystackOutcome> {
  const reason = outcome.applied === "none" ? `paystack:${outcome.reason}` : `paystack:${outcome.reason}:${outcome.applied}`;
  if (!outcome.valid) console.warn(`paystack: refused a confirmed transaction (${outcome.reason})`);
  const payload: Prisma.InputJsonObject = {
    provider: "paystack",
    via,
    reference: tx.reference.slice(0, 100),
    status: tx.status.slice(0, 40),
    amount: tx.amountCents,
    requested_amount: tx.requestedCents,
    currency: tx.currency.slice(0, 8),
    transaction_id: tx.id,
  };
  // The same answer about the same payment is kept once, however often it is
  // checked, even when a notice and the shopper's return arrive together.
  await logOnce(outcome.refId, reason, [{ path: ["reference"], value: tx.reference.slice(0, 100) }], {
    kind: "order",
    refId: outcome.refId,
    valid: outcome.valid,
    reason,
    payload,
  });
  return outcome;
}

/** Writes a payment log entry unless one with the same order, reason and
 *  payload values exists. A short lock per order and reason makes the look
 *  and the write one step; nothing slow happens while it is held. */
async function logOnce(
  refId: string,
  reason: string,
  match: Array<{ path: string[]; value: string }>,
  data: Prisma.PaymentEventCreateInput,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payment-log:${refId}:${reason}`}))`;
    const seen = await tx.paymentEvent.findFirst({
      where: { refId, reason, AND: match.map((m) => ({ payload: { path: m.path, equals: m.value } })) },
      select: { id: true },
    });
    if (!seen) await tx.paymentEvent.create({ data });
  });
}

/** The shopper came back from Paystack: check the trip Paystack named in the
 *  return address when it belongs to this order, else the newest trip. */
export async function confirmOnReturn(
  orderId: string,
  opts: { reference?: string | null; fetcher?: Fetcher; onlyNamed?: boolean } = {},
): Promise<PaystackOutcome | null> {
  const named =
    opts.reference && isAttemptReference(opts.reference)
      ? await prisma.paystackAttempt.findFirst({ where: { orderId, reference: opts.reference }, select: { reference: true } })
      : null;
  const attempt =
    named ??
    (opts.onlyNamed ? null : await prisma.paystackAttempt.findFirst({ where: { orderId }, orderBy: { createdAt: "desc" }, select: { reference: true } }));
  if (!attempt) return null;
  try {
    return await confirmPaystackReference(attempt.reference, { fetcher: opts.fetcher, via: "return" });
  } catch (err) {
    // The page still shows "waiting"; the notice or the next visit tries again.
    console.error("paystack: could not check a payment:", err instanceof Error ? err.name : "error");
    return null;
  }
}

export const WEBHOOK_MAX_BYTES = 64 * 1024;

export type WebhookResult = { status: 200 | 400 | 401 };

/** Paystack notices about money going back (refunds and disputes): logged for
 *  the owner to follow up; they change no order on their own. */
const FOLLOW_UP_EVENTS = /^(refund\.|charge\.dispute\.)/;

/** The reference of the charge a notice is about, wherever the event keeps it. */
function noticeReference(data: unknown): string {
  if (typeof data !== "object" || data === null) return "";
  const d = data as Record<string, unknown>;
  const nested = typeof d.transaction === "object" && d.transaction !== null ? (d.transaction as Record<string, unknown>).reference : undefined;
  for (const v of [d.reference, d.transaction_reference, nested]) {
    if (typeof v === "string") return v;
  }
  return "";
}

/** Handles one Paystack notice sent to a store's own Kgosi webhook link
 *  (/pay/paystack/<slug>). The signature must match that store's Paystack
 *  secret key; the payment must belong to an order paid into that same
 *  Paystack account; and only a fresh check with Paystack marks it paid. */
export async function handlePaystackWebhook(
  slug: string,
  rawBody: string,
  signature: string | null,
  opts: { fetcher?: Fetcher; now?: Date } = {},
): Promise<WebhookResult> {
  const store = slug && slug.length <= 40 ? await prisma.store.findUnique({ where: { slug } }) : null;
  // strict: a saved key that can't be opened throws (500), so Paystack resends.
  const paying = store ? storePaystack(store, { strict: true }) : null;
  // An unknown store and a store without Paystack answer like a bad signature,
  // so the link doesn't tell anyone which stores use Paystack.
  if (!store || !paying?.creds || !webhookSignatureOk(rawBody, signature, paying.creds.secretKey)) return { status: 401 };
  if (paying.source === "own") {
    await prisma.store.update({ where: { id: store.id }, data: { paystackWebhookAt: opts.now ?? new Date() } });
  }

  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { status: 400 };
  }
  if (typeof event !== "object" || event === null) return { status: 400 };
  const { event: name, data } = event as { event?: unknown; data?: unknown };
  if (typeof name !== "string" || (name !== "charge.success" && !FOLLOW_UP_EVENTS.test(name))) return { status: 200 };
  const reference = noticeReference(data);
  const attempt = await loadAttempt(reference);
  // Not one of ours (another app on the same Paystack account): nothing to do.
  if (!attempt || orderProvider(attempt.order) !== "paystack") return { status: 200 };
  // The order must be paid into the account that signed the notice.
  const orderCreds = storePaystack(attempt.order.store, { strict: true }).creds;
  if (!orderCreds || orderCreds.secretKey !== paying.creds.secretKey) return { status: 200 };

  if (name === "charge.success") {
    await confirmPaystackReference(reference, { fetcher: opts.fetcher, via: "webhook", creds: orderCreds });
    return { status: 200 };
  }
  const d = data as Record<string, unknown>;
  const reason = `paystack:follow_up:${name.slice(0, 60)}`;
  const status = typeof d.status === "string" ? d.status.slice(0, 40) : "";
  // Paystack resends notices: keep each refund or dispute step once.
  await logOnce(
    attempt.order.reference,
    reason,
    [
      { path: ["reference"], value: reference },
      { path: ["status"], value: status },
    ],
    {
      kind: "order",
      refId: attempt.order.reference,
      valid: true,
      reason,
      payload: {
        provider: "paystack",
        via: "webhook",
        event: name.slice(0, 60),
        reference,
        status,
        amount: typeof d.amount === "number" && Number.isSafeInteger(d.amount) ? d.amount : null,
      },
    },
  );
  return { status: 200 };
}
