// PayFast ITN (payment notice) handling: works out what the notice is about,
// checks it with lib/payfast verifyItn against the right merchant account and
// the amount we expect, records it, and only then changes anything.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { cancelEmailKind, cardAdded, chargeFailed, chargeSucceeded, openUntil } from "@/lib/billing";
import { queuePlanCancelled, queuePlanFailed } from "@/lib/email/owner-emails";
import { amountToCents, platformMerchant, verifyItn, type Fetcher } from "@/lib/payfast";
import { getPlan, isPlanId } from "@/lib/plans";
import { storeMerchant } from "@/lib/store-pay";
import { orderProvider } from "@/lib/store-payments";
import { codeOverLimit } from "./discount";
import { markOrderFailed, markOrderPaid, notePayment } from "./paid";
import { isReference } from "./reference";
import { holdPaymentFailed, queuePaymentFailed } from "./payment-failed";
import { slotStillFits } from "./slots-data";

export type ItnKind = "order" | "subscription" | "unknown";

export interface ItnOutcome {
  kind: ItnKind;
  refId: string;
  valid: boolean;
  reason: string;
  /** What changed, e.g. "order_paid", or "none". */
  applied: string;
}

export const ITN_MAX_BYTES = 10 * 1024;

/** Form body to ordered pairs, as PayFast sent them. */
export function parseItnBody(body: string): Array<[string, string]> {
  return [...new URLSearchParams(body).entries()];
}

function payloadOf(pairs: Array<[string, string]>): Prisma.InputJsonObject {
  const out: Record<string, string> = {};
  for (const [k, v] of pairs) {
    if (k === "signature") continue;
    out[k.slice(0, 64)] = v.slice(0, 1000);
  }
  return out;
}

const TOKEN_RE = /^[A-Za-z0-9-]{8,64}$/;

/** Reasons that mean the notice never passed the signature check. */
const UNSIGNED_REASONS = new Set([
  "bad_signature",
  "unknown_reference",
  "unknown_order",
  "unknown_subscription",
  "no_merchant",
  "wrong_provider",
]);
let droppedNotices = 0;
const STORE_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export async function handleItn(
  pairs: Array<[string, string]>,
  opts: { fetcher?: Fetcher } = {},
): Promise<ItnOutcome> {
  const get = (k: string) => pairs.find(([key]) => key === k)?.[1] ?? "";
  const mPaymentId = get("m_payment_id").trim();
  const status = get("payment_status").trim().toUpperCase();

  let outcome: ItnOutcome;
  if (mPaymentId.startsWith("o_")) {
    outcome = await handleOrder(mPaymentId.slice(2), status, pairs, get, opts.fetcher);
  } else if (mPaymentId.startsWith("s_")) {
    outcome = await handleSubscription(mPaymentId.slice(2), status, pairs, get, opts.fetcher);
  } else {
    outcome = { kind: "unknown", refId: mPaymentId.slice(0, 100), valid: false, reason: "unknown_reference", applied: "none" };
  }

  // Only notices that passed every check are kept, so anyone posting junk to
  // this address can't fill the database (a merchant with no passphrase has a
  // signature anyone can work out). Signed notices that failed a later check
  // are logged by reason, without their contents.
  if (!outcome.valid) {
    if (!UNSIGNED_REASONS.has(outcome.reason)) {
      console.warn(`payfast itn: refused a signed ${outcome.kind} notice (${outcome.reason})`);
    } else {
      droppedNotices += 1;
      if (droppedNotices % 100 === 1) console.warn(`payfast itn: ignored ${droppedNotices} unsigned or unknown notice(s)`);
    }
    return outcome;
  }
  await prisma.paymentEvent.create({
    data: {
      kind: outcome.kind,
      refId: outcome.refId,
      valid: outcome.valid,
      reason: outcome.applied === "none" ? outcome.reason : `${outcome.reason}:${outcome.applied}`,
      payload: payloadOf(pairs),
    },
  });
  return outcome;
}

async function handleOrder(
  reference: string,
  status: string,
  pairs: Array<[string, string]>,
  get: (k: string) => string,
  fetcher: Fetcher | undefined,
): Promise<ItnOutcome> {
  const base = { kind: "order" as const, refId: reference.slice(0, 100) };
  if (!isReference(reference)) return { ...base, valid: false, reason: "unknown_order", applied: "none" };
  const order = await prisma.storeOrder.findUnique({
    where: { reference },
    include: { store: true, lines: true },
  });
  if (!order) return { ...base, valid: false, reason: "unknown_order", applied: "none" };
  // An order placed for Paystack is only ever paid through Paystack.
  if (orderProvider(order) !== "payfast") return { ...base, valid: false, reason: "wrong_provider", applied: "none" };
  // strict: a saved passphrase that can't be opened throws, so the route answers
  // 500 and PayFast sends the notice again once the key is back.
  const creds = storeMerchant(order.store, { strict: true }).creds;
  if (!creds) return { ...base, valid: false, reason: "no_merchant", applied: "none" };

  const check = await verifyItn({ pairs, creds, expectedCents: order.totalCents, fetcher });
  if (!check.ok) return { ...base, valid: false, reason: check.reason, applied: "none" };

  if (status === "COMPLETE") {
    const pfPaymentId = get("pf_payment_id").trim().slice(0, 64) || null;
    const paid = await markOrderPaid(order, { payfastPaymentId: pfPaymentId });
    if (!paid) {
      // A verified payment for an order the owner cancelled: the order isn't
      // reopened; it is kept on the order and in the payment log (the CRM
      // lists it) so the owner can refund it.
      const now = await prisma.storeOrder.findUnique({ where: { id: order.id }, select: { status: true } });
      if (now && now.status !== "paid" && now.status !== "fulfilled") {
        await notePayment(order.id, "paid_after_cancel");
        console.warn(`payfast itn: verified payment for ${now.status} order ${order.reference}`);
        return { ...base, valid: true, reason: "ok", applied: "paid_after_cancel" };
      }
      return { ...base, valid: true, reason: "ok", applied: "none" };
    }
    await safely(() => holdPaymentFailed(order.id));
    // The delivery time and the discount code are checked again now. The
    // money is taken, so the order stays paid; a time that filled up or a
    // one-use code another paid order used first is kept on the order and in
    // the payment log for the owner (the owner screen for it is undrawn).
    const notes: string[] = [];
    if (!(await slotStillFits(order))) notes.push("slot_full");
    if (await codeOverLimit(order)) notes.push("code_over_limit");
    for (const note of notes) await notePayment(order.id, note);
    if (notes.length) console.warn(`payfast itn: order ${order.reference} paid with ${notes.join(", ")}`);
    return { ...base, valid: true, reason: "ok", applied: ["order_paid", ...notes].join("_") };
  }
  if (status === "FAILED") {
    const failed = await markOrderFailed(order);
    if (failed) await safely(() => queuePaymentFailed(order.id));
    return { ...base, valid: true, reason: "ok", applied: failed ? "order_failed" : "none" };
  }
  return { ...base, valid: true, reason: "ok", applied: "none" };
}

async function handleSubscription(
  storeId: string,
  status: string,
  pairs: Array<[string, string]>,
  get: (k: string) => string,
  fetcher: Fetcher | undefined,
): Promise<ItnOutcome> {
  const base = { kind: "subscription" as const, refId: storeId.slice(0, 100) };
  if (!STORE_ID_RE.test(storeId)) return { ...base, valid: false, reason: "unknown_subscription", applied: "none" };
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId } });
  if (!sub) return { ...base, valid: false, reason: "unknown_subscription", applied: "none" };
  const creds = platformMerchant();
  if (!creds) return { ...base, valid: false, reason: "no_merchant", applied: "none" };

  // After the owner changed plan (FG-confirm), PayFast charges the new plan's
  // price from the next payment on; a notice for an earlier payment still
  // carries the old one. The amount only picks which of the two to check
  // against: the signature and PayFast's own confirmation still decide.
  const pending = sub.cardAddedAt && sub.nextPlan && isPlanId(sub.nextPlan) ? getPlan(sub.nextPlan) : null;
  // After the switch, a notice for the old plan's last payment can still
  // arrive late, at the old price. It is a real payment and is kept, for the
  // old plan's month (chargeSucceeded).
  const gross = amountToCents(get("amount_gross"));
  const late =
    !pending && sub.cardAddedAt && sub.previousPlan && isPlanId(sub.previousPlan) && sub.previousAmountCents !== null && gross === sub.previousAmountCents && gross !== sub.amountCents;
  const chargedPlan = pending && gross === pending.priceCents ? pending.id : late && sub.previousPlan ? sub.previousPlan : sub.plan;
  const expectedCents = !sub.cardAddedAt
    ? 0
    : late && sub.previousAmountCents !== null
      ? sub.previousAmountCents
      : chargedPlan === sub.plan
        ? sub.amountCents
        : getPlan(chargedPlan).priceCents;
  const check = await verifyItn({ pairs, creds, expectedCents, fetcher });
  if (!check.ok) return { ...base, valid: false, reason: check.reason, applied: "none" };

  if (status === "COMPLETE") {
    if (!sub.cardAddedAt) {
      const token = get("token").trim();
      await cardAdded(storeId, TOKEN_RE.test(token) ? token : null, fetcher, get("custom_str1").trim());
      return { ...base, valid: true, reason: "ok", applied: "card_added" };
    }
    await chargeSucceeded(storeId, new Date(), { pfPaymentId: get("pf_payment_id"), plan: chargedPlan, amountCents: expectedCents, late: !!late });
    return { ...base, valid: true, reason: "ok", applied: "charge_succeeded" };
  }
  if (status === "FAILED" && sub.cardAddedAt) {
    // The store stays open; it goes on hold 10 days after the first try.
    // EM-plan-failed goes out for that first try only, not PayFast's retry.
    if (await chargeFailed(storeId)) await queuePlanFailed(storeId);
    return { ...base, valid: true, reason: "ok", applied: "charge_failed" };
  }
  if (status === "CANCELLED") {
    const cancelledAt = new Date();
    const cancelled = await prisma.storeSubscription.updateMany({
      where: { storeId, status: { not: "cancelled" } },
      data: { status: "cancelled", cancelledAt, cancelledBy: "payfast" },
    });
    // EM-plan-cancelled-payfast for a plan with a paid month still running;
    // during the free trial, the trial email's PayFast line (approved 29 Dec).
    const until = cancelled.count ? openUntil(sub, cancelledAt) : null;
    const paid = until && sub.paidUntil && until.getTime() === sub.paidUntil.getTime();
    const inTrial = until && !sub.paidUntil;
    if (until && (paid || inTrial)) {
      try {
        await queuePlanCancelled(storeId, cancelledAt, until, paid ? "payfast" : "trial_payfast");
      } catch {
        console.error(`itn: couldn't queue the PayFast cancel email for store ${storeId}`);
      }
    }
    if (!cancelled.count) {
      // The owner's own cancel that PayFast hadn't confirmed (FH-done-pending,
      // "We'll email you once PayFast confirms"): now it has, so the owner's
      // cancel email goes out, once.
      const confirmed = await prisma.storeSubscription.updateMany({
        where: { storeId, status: "cancelled", payfastCancelPendingAt: { not: null } },
        data: { payfastCancelPendingAt: null },
      });
      if (confirmed.count) {
        const now = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
        const kind = now.cancelledAt && now.cancelledBy && !now.cancelledBy.startsWith("kgosi:") ? cancelEmailKind(now, now.cancelledAt) : null;
        if (kind && now.cancelledAt) {
          try {
            await queuePlanCancelled(storeId, now.cancelledAt, kind.until, kind.kind);
          } catch {
            console.error(`itn: couldn't queue the confirmed cancel email for store ${storeId}`);
          }
        }
        return { ...base, valid: true, reason: "ok", applied: "cancel_confirmed" };
      }
    }
    return { ...base, valid: true, reason: "ok", applied: cancelled.count ? "subscription_cancelled" : "none" };
  }
  return { ...base, valid: true, reason: "ok", applied: "none" };
}

/** A mail problem never undoes a payment notice. */
async function safely(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch {
    console.error("itn: couldn't update the payment-failed email");
  }
}

/** Reads a request body as text, giving up past maxBytes. */
export async function readBodyCapped(request: Request, maxBytes = ITN_MAX_BYTES): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
