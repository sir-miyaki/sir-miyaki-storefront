// PayFast ITN (payment notice) handling: works out what the notice is about,
// checks it with lib/payfast verifyItn against the right merchant account and
// the amount we expect, records it, and only then changes anything.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { cardAdded, chargeSucceeded } from "@/lib/billing";
import { platformMerchant, verifyItn, type Fetcher } from "@/lib/payfast";
import { storeMerchant } from "@/lib/store-pay";
import { isReference } from "./reference";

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
const UNSIGNED_REASONS = new Set(["bad_signature", "unknown_reference", "unknown_order", "unknown_subscription", "no_merchant"]);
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
  // strict: a saved passphrase that can't be opened throws, so the route answers
  // 500 and PayFast sends the notice again once the key is back.
  const creds = storeMerchant(order.store, { strict: true }).creds;
  if (!creds) return { ...base, valid: false, reason: "no_merchant", applied: "none" };

  const check = await verifyItn({ pairs, creds, expectedCents: order.totalCents, fetcher });
  if (!check.ok) return { ...base, valid: false, reason: check.reason, applied: "none" };

  if (status === "COMPLETE") {
    const pfPaymentId = get("pf_payment_id").trim().slice(0, 64) || null;
    const paid = await prisma.$transaction(async (tx) => {
      // The status guard makes a repeated notice a no-op, even when two arrive at once.
      const marked = await tx.storeOrder.updateMany({
        where: { id: order.id, storeId: order.storeId, status: "pending_payment" },
        data: { status: "paid", paidAt: new Date(), payfastPaymentId: pfPaymentId },
      });
      if (marked.count !== 1) return false;
      for (const line of order.lines) {
        if (!line.productId) continue;
        if (line.size) {
          // A product sold in sizes: take the stock of the size bought, never below 0.
          const sized = { productId: line.productId, label: line.size, product: { storeId: order.storeId } };
          const takenSize = await tx.storeProductSize.updateMany({
            where: { ...sized, stock: { gte: line.qty } },
            data: { stock: { decrement: line.qty } },
          });
          if (takenSize.count === 0) await tx.storeProductSize.updateMany({ where: sized, data: { stock: 0 } });
        }
        // The product's own stock is the total across its sizes, so it goes down too.
        const taken = await tx.storeProduct.updateMany({
          where: { id: line.productId, storeId: order.storeId, stock: { gte: line.qty } },
          data: { stock: { decrement: line.qty } },
        });
        if (taken.count === 0) {
          await tx.storeProduct.updateMany({ where: { id: line.productId, storeId: order.storeId }, data: { stock: 0 } });
        }
      }
      return true;
    });
    return { ...base, valid: true, reason: "ok", applied: paid ? "order_paid" : "none" };
  }
  if (status === "FAILED") {
    const failed = await prisma.storeOrder.updateMany({
      where: { id: order.id, storeId: order.storeId, status: "pending_payment" },
      data: { status: "failed" },
    });
    return { ...base, valid: true, reason: "ok", applied: failed.count ? "order_failed" : "none" };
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

  const expectedCents = sub.cardAddedAt ? sub.amountCents : 0;
  const check = await verifyItn({ pairs, creds, expectedCents, fetcher });
  if (!check.ok) return { ...base, valid: false, reason: check.reason, applied: "none" };

  if (status === "COMPLETE") {
    if (!sub.cardAddedAt) {
      const token = get("token").trim();
      await cardAdded(storeId, TOKEN_RE.test(token) ? token : null, fetcher);
      return { ...base, valid: true, reason: "ok", applied: "card_added" };
    }
    await chargeSucceeded(storeId, new Date(), { pfPaymentId: get("pf_payment_id"), plan: sub.plan, amountCents: expectedCents });
    return { ...base, valid: true, reason: "ok", applied: "charge_succeeded" };
  }
  if (status === "CANCELLED") {
    const cancelled = await prisma.storeSubscription.updateMany({
      where: { storeId, status: { not: "cancelled" } },
      data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "payfast" },
    });
    return { ...base, valid: true, reason: "ok", applied: cancelled.count ? "subscription_cancelled" : "none" };
  }
  return { ...base, valid: true, reason: "ok", applied: "none" };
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
