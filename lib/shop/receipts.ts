// The shopper's own copies of a paid order's invoice and receipt, and the
// receipt email to the shopper (step 10; second canvas: ST-receipt,
// ST-receipt-sent, ST-receipt-error, DOC-shop-invoice, DOC-shop-receipt and
// EM-receipt, with their phone versions). Server only.
//
// - Documents exist only for a paid order (hasDocuments in
//   lib/dashboard/order-documents.ts): lib/shop/paid.ts is the only place that
//   marks an order paid, after a verified PayFast notice or Paystack check.
// - Who may see them: an order placed while signed in (StoreOrder.shopperId,
//   set from the session at checkout) only by that shopper, signed in to this
//   store; an order placed signed out keeps the order page's rule, its
//   unguessable reference (10 characters from 31, made with node:crypto).
// - The first receipt (EM-receipt) is queued once when the order turns paid,
//   under the owner page's "order_receipt:<id>:first" key so FI-order still
//   reads when it went. "Email me a copy" queues EM-receipt again, rate-limited
//   per visitor and per order, and only ever to the order's own email.
// - Only amounts, the shopper's name, address and the payment company's own
//   reference appear: never card details.
import { randomUUID } from "node:crypto";
import type { DocumentSpec } from "@/components/documents/spec";
import { prisma } from "@/lib/db";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { formatRand } from "@/lib/plans";
import { hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";
import { safeEmail } from "@/lib/shop/theme";
import {
  ORDER_RECEIPT_KIND,
  loadOrderDocument,
  orderInvoiceSpec,
  orderReceiptSpec,
  orderRows,
  orderDocFiles,
  providerName,
  type OrderDocContext,
} from "@/lib/dashboard/order-documents";
import { getShopper } from "./shopper-auth";
import { isReference } from "./reference";
import type { ShopDocumentRef } from "./doc-ref";
export { isShopDocRef, type ShopDocumentRef } from "./doc-ref";

/** "Email me a copy" (ST-receipt-sent): its own kind, outside the owner's
 *  "order_receipt:" keys, so FI-emailed never reads a shopper's copy. */
export const SHOP_RECEIPT_COPY_KIND = "shop_receipt_copy";

/** /<store>/order/<ref>/receipt: ST-receipt. */
export const receiptPath = (slug: string, reference: string) => `/${slug}/order/${reference}/receipt`;
/** /<store>/order/<ref>/INV-<code>.pdf or RCT-<code>.pdf: DOC-shop-invoice, DOC-shop-receipt. */
export const shopDocPath = (slug: string, reference: string, file: string) => `/${slug}/order/${reference}/${file}`;

const longDayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", day: "numeric", month: "long" });

/** DOC-shop-invoice: the owner's invoice with the shopper's full name, and the
 *  note in the shopper's words ("You paid the store"). */
export function shopInvoiceSpec(ctx: OrderDocContext): DocumentSpec {
  const spec = orderInvoiceSpec(ctx);
  return {
    ...spec,
    parties: [spec.parties[0], { ...spec.parties[1], name: ctx.order.name.trim() }],
    note: `Sold by ${ctx.store.name}. You paid the store on ${providerName(ctx.order.paymentProvider)}. This store runs on Kgosi.`,
  };
}

/** DOC-shop-receipt: the owner's receipt with the shopper's full name. */
export function shopReceiptSpec(ctx: OrderDocContext): DocumentSpec {
  const spec = orderReceiptSpec(ctx);
  return { ...spec, parties: [spec.parties[0], { ...spec.parties[1], name: ctx.order.name.trim() }] };
}

/** EM-receipt: to the shopper, with their copies of both PDFs attached and a
 *  button to ST-receipt. */
export function shopReceiptEmail(ctx: OrderDocContext, site: string): RenderedEmail {
  const o = ctx.order;
  const files = orderDocFiles(o.reference);
  const first = o.name.trim().split(/\s+/)[0] ?? "";
  return renderEmail({
    subject: `Your receipt for order ${o.reference}`,
    brand: { kind: "store", name: ctx.store.name },
    kicker: `Order ${o.reference} · Receipt`,
    heading: first ? `Thank you, ${first}. Here's your receipt.` : "Thank you. Here's your receipt.",
    parts: [
      {
        type: "paragraph",
        text: `We received your payment of ${formatRand(o.totalCents)} on ${providerName(o.paymentProvider)} on ${longDayFmt.format(o.paidAt)}. Your invoice and receipt are attached as PDFs, and you can see them any time in your account.`,
      },
      { type: "button", label: "View your receipt", href: `${site}${receiptPath(ctx.store.slug, o.reference)}` },
      { type: "rows", rows: orderRows(o).map((r) => ({ label: r.label, value: r.amount })), total: { label: "Total paid", value: formatRand(o.totalCents) } },
      { type: "attachments", files: [files.invoice, files.receipt] },
    ],
    footer: `Questions about your order? Reply to this email and it goes to ${ctx.store.name}. You get this email because you bought from this store. Store runs on Kgosi.`,
    siteUrl: site,
  });
}

async function queue(ctx: OrderDocContext, kind: string, dedupeKey: string, to: string = ctx.order.email): Promise<string | null> {
  const email = shopReceiptEmail(ctx, publicUrl());
  const attachments: ShopDocumentRef[] = [
    { kind: "shop-invoice", storeId: ctx.store.id, orderId: ctx.order.id },
    { kind: "shop-receipt", storeId: ctx.store.id, orderId: ctx.order.id },
  ];
  const res = await prisma.emailOutbox.createManyAndReturn({
    data: [
      {
        to,
        storeId: ctx.store.id,
        kind,
        subject: email.subject,
        body: email.text,
        html: email.html,
        attachments,
        dedupeKey,
        replyTo: safeEmail(ctx.store.contactEmail),
      },
    ],
    skipDuplicates: true,
    select: { id: true },
  });
  return res[0]?.id ?? null;
}

/** The order turned paid: EM-receipt goes to the shopper, once, however often
 *  this is called for it. */
export async function queueShopReceipt(storeId: string, orderId: string): Promise<void> {
  const ctx = await loadOrderDocument(storeId, orderId);
  if (!ctx || !safeEmail(ctx.order.email)) return;
  await queue(ctx, ORDER_RECEIPT_KIND, `${ORDER_RECEIPT_KIND}:${orderId}:first`);
}

/** "Email me a copy": 3 a minute per visitor, and 5 an hour per order, so
 *  nobody can flood a shopper's inbox. */
export const COPY_VISITOR_LIMIT: Limit = { limit: 3, windowMs: 60_000 };
export const COPY_ORDER_LIMIT: Limit = { limit: 5, windowMs: 60 * 60_000 };

export type CopyResult = { ok: true; id: string } | { ok: false; reason: "not_found" | "too_many" };

/** Queues EM-receipt again, to "the email on your account" (ST-receipt-sent):
 *  the signed-in shopper's own email for an account order, else the order's
 *  email. The caller has checked access (shopperOrderAccess). */
export async function emailShopperCopy(access: { ctx: OrderDocContext; accountEmail: string | null }, visitor: string): Promise<CopyResult> {
  const { ctx } = access;
  const to = access.accountEmail ?? ctx.order.email;
  // Every try counts, so the limit can't be walked around.
  if (rateLimitEnabled() && !hit(`shop-receipt:${visitor}`, COPY_VISITOR_LIMIT).ok) return { ok: false, reason: "too_many" };
  if (!safeEmail(to)) return { ok: false, reason: "not_found" };
  if (rateLimitEnabled() && !hit(`shop-receipt-order:${ctx.order.id}`, COPY_ORDER_LIMIT).ok) return { ok: false, reason: "too_many" };
  const id = await queue(ctx, SHOP_RECEIPT_COPY_KIND, `shop_receipt:${ctx.order.id}:${randomUUID()}`, to);
  return id ? { ok: true, id } : { ok: false, reason: "not_found" };
}

export type ShopperDocAccess =
  | { ok: true; ctx: OrderDocContext; accountEmail: string | null }
  /** No such paid order in this store: the caller answers 404. */
  | { ok: false; reason: "not_found" }
  /** The order belongs to a shopper account and this browser isn't signed in
   *  to it: a page sends them to GR-signin; a download answers 404. */
  | { ok: false; reason: "sign_in" };

/** A paid order's documents, if this visitor may see them (see the top). */
export async function shopperOrderAccess(store: { id: string; slug: string }, reference: string): Promise<ShopperDocAccess> {
  if (!isReference(reference)) return { ok: false, reason: "not_found" };
  const row = await prisma.storeOrder.findFirst({ where: { storeId: store.id, reference }, select: { id: true, shopperId: true } });
  if (!row) return { ok: false, reason: "not_found" };
  const ctx = await loadOrderDocument(store.id, row.id);
  if (!ctx) return { ok: false, reason: "not_found" };
  if (!row.shopperId) return { ok: true, ctx, accountEmail: null };
  const shopper = await getShopper(store.slug);
  if (!shopper || shopper.id !== row.shopperId) return { ok: false, reason: "sign_in" };
  return { ok: true, ctx, accountEmail: shopper.email };
}

/** ST-receipt-error's kicker and line: the paid date and provider, read with
 *  one light query, or null when even that can't be read (the page then
 *  leaves them out rather than guess). Same store, paid and shopper rule as the page. */
export async function receiptErrorFacts(store: { id: string; slug: string }, reference: string): Promise<{ paidAt: Date; paymentProvider: string } | null> {
  if (!isReference(reference)) return null;
  try {
    const row = await prisma.storeOrder.findFirst({
      where: { storeId: store.id, reference, paidAt: { not: null }, status: { in: ["paid", "fulfilled"] } },
      select: { paidAt: true, paymentProvider: true, shopperId: true },
    });
    // An account order's facts show only to that shopper, as the page's rule.
    if (row?.shopperId && (await getShopper(store.slug))?.id !== row.shopperId) return null;
    return row?.paidAt && row.paymentProvider ? { paidAt: row.paidAt, paymentProvider: row.paymentProvider } : null;
  } catch {
    return null;
  }
}

/** How long after "Email me a copy" ST-receipt-sent's line may show. */
export const COPY_SENT_WINDOW_MS = 10 * 60_000;

/** ST-receipt-sent shows only when a copy for this order really was queued a
 *  moment ago, so a typed ?sent=1 never claims an email that didn't go. */
export async function copyRecentlyQueued(orderId: string, now: Date = new Date()): Promise<boolean> {
  const row = await prisma.emailOutbox.findFirst({
    where: { kind: SHOP_RECEIPT_COPY_KIND, dedupeKey: { startsWith: `shop_receipt:${orderId}:` }, createdAt: { gte: new Date(now.getTime() - COPY_SENT_WINDOW_MS) } },
    select: { id: true },
  });
  return row !== null;
}
