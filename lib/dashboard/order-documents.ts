// A store order's invoice, receipt and receipt email, from the store to the
// shopper (step 9; second canvas: DOC-order-invoice, DOC-order-receipt and
// EM-order-receipt with their phone versions, FI-order, FI-emailed,
// FI-email-failed, FI-unpaid).
//
// - They exist only for a paid order: status "paid" or "fulfilled", with
//   paidAt set. Only lib/shop/paid.ts marks an order paid, after a verified
//   PayFast notice or Paystack check, so nothing here can make one early.
// - The receipt email goes through the outbox (EmailOutbox) with both PDFs as
//   references, made fresh when the email is sent (lib/email/send.ts). It is
//   queued once when the order turns paid (since step 10 as the shopper's
//   EM-receipt, lib/shop/receipts.ts; queueOrderReceipt stays for tests), and again each
//   time the owner presses "Email them to <name> again" (emailOrderAgain),
//   which is rate-limited.
// - Every row's dedupe key starts with "order_receipt:<order id>:", so the
//   order page can read when the receipt was emailed and whether the latest
//   email went.
// - Only the amounts, the shopper's name, contact and address the order
//   holds appear: never card details.
import { BIG_ITEM_ROW } from "@/lib/shop/big-item";
import { giftRows } from "@/lib/shop/gift";
import { randomUUID } from "node:crypto";
import type { DocumentSpec } from "@/components/documents/spec";
import { prisma } from "@/lib/db";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { formatRand } from "@/lib/plans";
import { docDate, docDateTime } from "@/lib/plan-documents";
import { hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";
import { safeEmail } from "@/lib/shop/theme";
import { webAddress } from "./details";
import { shortName } from "./alerts";

export const ORDER_RECEIPT_KIND = "order_receipt";
export const ORDER_RECEIPT_AGAIN_KIND = "order_receipt_again";

/** The statuses that have documents: paid, and paid then sent. */
export const DOCUMENT_STATUSES = ["paid", "fulfilled"] as const;

export function hasDocuments(order: { status: string; paidAt: Date | null }): boolean {
  return order.paidAt !== null && (DOCUMENT_STATUSES as readonly string[]).includes(order.status);
}

/** "PayFast" or "Paystack", the company the order is paid through. */
export function providerName(provider: string): string {
  return provider === "paystack" ? "Paystack" : "PayFast";
}

/** The code after "KG-": KG-7F3K2QABCD gives 7F3K2QABCD. */
function code(reference: string): string {
  const i = reference.indexOf("-");
  return i >= 0 ? reference.slice(i + 1) : reference;
}

/** "INV-7F3K2QABCD" and "RCT-7F3K2QABCD" for order KG-7F3K2QABCD. */
export function orderDocNumbers(reference: string): { invoice: string; receipt: string } {
  const c = code(reference);
  return { invoice: `INV-${c}`, receipt: `RCT-${c}` };
}

export function orderDocFiles(reference: string): { invoice: string; receipt: string } {
  const n = orderDocNumbers(reference);
  return { invoice: `${n.invoice}.pdf`, receipt: `${n.receipt}.pdf` };
}

/** The store's name as the documents' brand: a demo store's name without
 *  "Kgosi demo: " ("Streetwear", as DOC-order-invoice draws it). */
export function brandName(store: { name: string; isDemo: boolean }): string {
  return store.isDemo ? store.name.replace(/^Kgosi demo:\s*/, "") || store.name : store.name;
}

const SA = "Africa/Johannesburg";
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: SA, ...opts });
const dayMonthFmt = fmt({ day: "numeric", month: "short" });
const longDayFmt = fmt({ day: "numeric", month: "long" });
const timeFmt = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "17 Dec". */
export function shortDay(d: Date): string {
  return dayMonthFmt.format(d);
}
/** "09:42". */
export function clock(d: Date): string {
  return timeFmt.format(d);
}
/** "17 Dec, 09:42" (the order page's small line). */
export function dayTime(d: Date): string {
  return `${shortDay(d)}, ${clock(d)}`;
}

/** The address on one line: "12 Jacaranda Street, Pretoria, 0083". */
export function addressLine(address: string): string {
  return address
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(", ");
}

/** "Heavyweight tee, M × 1"; with a colour (step 16) "Textured stoneware vase, Large, Sage × 1". */
export function itemLabel(line: { name: string; size: string; colour?: string; personal?: string; qty: number }): string {
  return `${line.name}${line.size ? `, ${line.size}` : ""}${line.colour ? `, ${line.colour}` : ""}${line.personal ? `, Name: ${line.personal}` : ""} × ${line.qty}`;
}

export interface OrderDocContext {
  order: {
    id: string;
    reference: string;
    status: string;
    name: string;
    email: string;
    address: string;
    subtotalCents: number;
    deliveryCents: number;
    /** The big-item fee (step 16); missing or 0 for none. */
    bigItemCents?: number;
    /** A gift store's wrap and "Send it ahead" fee (step 16); missing or 0 for none. */
    giftWrapCents?: number;
    splitShipCents?: number;
    discountCode: string | null;
    discountCents: number;
    totalCents: number;
    paymentProvider: string;
    payfastPaymentId: string | null;
    paystackTransactionId: string | null;
    paidAt: Date;
    lines: { name: string; size: string; colour?: string; personal?: string; qty: number; unitCents: number }[];
  };
  store: { id: string; name: string; slug: string; isDemo: boolean; contactEmail: string | null };
}

/** The item rows, the delivery and any discount, as the invoice and the
 *  email list them. A discount line shows only when the order has one (not
 *  drawn; worded as EM-payment-failed words it). */
export function orderRows(o: OrderDocContext["order"]): { label: string; amount: string }[] {
  return [
    ...o.lines.map((l) => ({ label: itemLabel(l), amount: formatRand(l.unitCents * l.qty) })),
    ...(o.discountCode && o.discountCents > 0 ? [{ label: `Discount · ${o.discountCode}`, amount: `−${formatRand(o.discountCents)}` }] : []),
    { label: "Delivery", amount: formatRand(o.deliveryCents) },
    ...((o.bigItemCents ?? 0) > 0 ? [{ label: BIG_ITEM_ROW, amount: formatRand(o.bigItemCents!) }] : []),
    ...giftRows(o).map((r) => ({ label: r.label, amount: formatRand(r.cents) })),
  ];
}

function storeParty(ctx: OrderDocContext) {
  return { label: "From", name: ctx.store.name, detail: webAddress(ctx.store.slug) };
}

/** DOC-order-invoice. */
export function orderInvoiceSpec(ctx: OrderDocContext): DocumentSpec {
  const { invoice } = orderDocNumbers(ctx.order.reference);
  const o = ctx.order;
  return {
    brand: { kind: "store", name: brandName(ctx.store) },
    title: "Invoice",
    number: invoice,
    parties: [storeParty(ctx), { label: "To", name: shortName(o.name), detail: addressLine(o.address) }],
    facts: [
      { label: "Invoice", value: invoice },
      { label: "Order", value: o.reference },
      { label: "Date", value: docDate(o.paidAt) },
    ],
    lines: orderRows(o),
    total: { label: "Total", amount: formatRand(o.totalCents) },
    stamp: `Paid in full on ${docDate(o.paidAt)}`,
    note: `Sold by ${ctx.store.name}. The shopper paid the store on ${providerName(o.paymentProvider)}. This store runs on Kgosi.`,
  };
}

/** The payment company's own reference for the payment. */
function paymentReference(o: OrderDocContext["order"]): string {
  return (o.paymentProvider === "paystack" ? o.paystackTransactionId : o.payfastPaymentId) ?? "";
}

/** DOC-order-receipt. */
export function orderReceiptSpec(ctx: OrderDocContext): DocumentSpec {
  const { receipt } = orderDocNumbers(ctx.order.reference);
  const o = ctx.order;
  const provider = providerName(o.paymentProvider);
  const total = formatRand(o.totalCents);
  const ref = paymentReference(o);
  return {
    brand: { kind: "store", name: brandName(ctx.store) },
    title: "Receipt",
    number: receipt,
    parties: [storeParty(ctx), { label: "Received from", name: shortName(o.name), detail: addressLine(o.address) }],
    facts: [
      { label: "Receipt", value: receipt },
      { label: "For order", value: o.reference },
      { label: "Paid", value: docDateTime(o.paidAt) },
    ],
    lines: [{ label: `Paid on ${provider}`, amount: total }, ...(ref ? [{ label: `${provider} reference`, amount: ref }] : [])],
    total: { label: "Amount received", amount: total },
    stamp: "Payment received",
    note: `Thank you for your order. Questions? Use the Contact page at ${webAddress(ctx.store.slug)}. This store runs on Kgosi.`,
  };
}

/** EM-order-receipt: to the shopper, with both PDFs attached. */
export function orderReceiptEmail(ctx: OrderDocContext, site: string): RenderedEmail {
  const o = ctx.order;
  const files = orderDocFiles(o.reference);
  const first = o.name.trim().split(/\s+/)[0] ?? "";
  const rows = orderRows(o);
  return renderEmail({
    subject: `Your receipt for order ${o.reference}`,
    brand: { kind: "store", name: ctx.store.name },
    kicker: `Order ${o.reference} · Receipt`,
    heading: first ? `Thank you, ${first}. Here's your receipt.` : "Thank you. Here's your receipt.",
    parts: [
      {
        type: "paragraph",
        text: `We received your payment of ${formatRand(o.totalCents)} on ${providerName(o.paymentProvider)} on ${longDayFmt.format(o.paidAt)}. Your invoice and receipt are attached as PDFs.`,
      },
      { type: "rows", rows: rows.map((r) => ({ label: r.label, value: r.amount })), total: { label: "Total paid", value: formatRand(o.totalCents) } },
      { type: "attachments", files: [files.invoice, files.receipt] },
    ],
    footer: `Questions about your order? Reply to this email and it goes to ${ctx.store.name}. Store runs on Kgosi.`,
    siteUrl: site,
  });
}

/** One paid order of one store, ready for its documents; null when the store
 *  has no such order, or it isn't paid (another store's order is never found). */
export async function loadOrderDocument(storeId: string, orderId: string): Promise<OrderDocContext | null> {
  const order = await prisma.storeOrder.findFirst({
    where: { id: orderId, storeId, status: { in: [...DOCUMENT_STATUSES] }, paidAt: { not: null } },
    include: { lines: { orderBy: { id: "asc" } }, store: { select: { id: true, name: true, slug: true, isDemo: true, contactEmail: true } } },
  });
  if (!order || !order.paidAt) return null;
  const { store, lines, ...rest } = order;
  return {
    order: { ...rest, paidAt: order.paidAt, lines: lines.map((l) => ({ name: l.name, size: l.size, colour: l.colour, qty: l.qty, unitCents: l.unitCents })) },
    store,
  };
}

/** The same, found by the order's reference. */
export async function loadOrderDocumentByRef(storeId: string, reference: string): Promise<OrderDocContext | null> {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(reference)) return null;
  const row = await prisma.storeOrder.findFirst({ where: { storeId, reference }, select: { id: true } });
  return row ? loadOrderDocument(storeId, row.id) : null;
}

/** The PDFs an order email carries, by reference. */
export type OrderDocumentRef = { kind: "order-invoice" | "order-receipt"; storeId: string; orderId: string };

const keyPrefix = (orderId: string) => `${ORDER_RECEIPT_KIND}:${orderId}:`;

async function queue(ctx: OrderDocContext, kind: string, dedupeKey: string): Promise<string | null> {
  const email = orderReceiptEmail(ctx, publicUrl());
  const attachments: OrderDocumentRef[] = [
    { kind: "order-invoice", storeId: ctx.store.id, orderId: ctx.order.id },
    { kind: "order-receipt", storeId: ctx.store.id, orderId: ctx.order.id },
  ];
  const res = await prisma.emailOutbox.createManyAndReturn({
    data: [
      {
        to: ctx.order.email,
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

/** The order turned paid: its receipt goes to the shopper, once, however
 *  often this is called for it. */
export async function queueOrderReceipt(storeId: string, orderId: string): Promise<void> {
  const ctx = await loadOrderDocument(storeId, orderId);
  if (!ctx || !safeEmail(ctx.order.email)) return;
  await queue(ctx, ORDER_RECEIPT_KIND, `${keyPrefix(orderId)}first`);
}

/** "Email them to <name> again": 3 a minute per owner, and 5 an hour per
 *  order, so a shopper can't be flooded. */
export const EMAIL_AGAIN_LIMIT: Limit = { limit: 3, windowMs: 60_000 };
export const EMAIL_AGAIN_ORDER_LIMIT: Limit = { limit: 5, windowMs: 60 * 60_000 };

export type EmailAgainResult = { ok: true; id: string } | { ok: false; reason: "not_found" | "too_many" };

/** Queues the receipt email to the order's shopper again. The caller has
 *  checked that the viewer owns the store. */
export async function emailOrderAgain(storeId: string, reference: string, viewerId: string): Promise<EmailAgainResult> {
  // Every try counts, found or not, so the limit can't be walked around.
  if (rateLimitEnabled() && !hit(`order-receipt:${viewerId}`, EMAIL_AGAIN_LIMIT).ok) return { ok: false, reason: "too_many" };
  const ctx = await loadOrderDocumentByRef(storeId, reference);
  if (!ctx || !safeEmail(ctx.order.email)) return { ok: false, reason: "not_found" };
  if (rateLimitEnabled() && !hit(`order-receipt-order:${ctx.order.id}`, EMAIL_AGAIN_ORDER_LIMIT).ok) return { ok: false, reason: "too_many" };
  const id = await queue(ctx, ORDER_RECEIPT_AGAIN_KIND, `${keyPrefix(ctx.order.id)}${randomUUID()}`);
  return id ? { ok: true, id } : { ok: false, reason: "not_found" };
}

export interface ReceiptEmails {
  /** When the receipt first went (or was queued, where nothing sends). */
  firstAt: Date | null;
  /** The newest email the owner sent again. */
  latest: { id: string; failed: boolean; html: string | null; sentAt: Date | null } | null;
}

/** What the order page says about the receipt emails. An email that hasn't
 *  failed counts as emailed: on staging nothing leaves the server. */
export async function receiptEmails(storeId: string, orderId: string): Promise<ReceiptEmails> {
  const rows = await prisma.emailOutbox.findMany({
    where: { storeId, dedupeKey: { startsWith: keyPrefix(orderId) } },
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, createdAt: true, sentAt: true, failedAt: true, lastError: true, html: true },
    take: 200,
  });
  const ok = (r: (typeof rows)[number]) => !r.failedAt && !(r.lastError && !r.sentAt);
  const first = rows.find((r) => r.kind === ORDER_RECEIPT_KIND && ok(r));
  const again = rows.filter((r) => r.kind === ORDER_RECEIPT_AGAIN_KIND);
  const last = again[again.length - 1];
  return {
    firstAt: first ? (first.sentAt ?? first.createdAt) : null,
    latest: last ? { id: last.id, failed: !ok(last), html: last.html, sentAt: last.sentAt } : null,
  };
}
