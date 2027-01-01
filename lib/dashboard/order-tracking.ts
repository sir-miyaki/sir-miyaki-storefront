// Order tracking, the owner's side (step 10): FE-send's "Mark KS-1052 as
// sent?" (courier, tracking number, and whether to email the shopper), then
// FE-sent; and Mark as delivered (not drawn: a plain button). Each change
// queues its shopper email once: EM-shipped when the order is marked sent with
// the box ticked, EM-delivered when it is marked delivered.
//
// Security (OWASP ASVS L2):
// - Only the owner calls these (the actions check requireStoreAccess with
//   ["owner"]); the store id comes from the session, never the browser.
// - Every update is scoped by storeId and moves only from the step before
//   (paid to sent, sent to delivered), so a repeat or a stale form does nothing.
// - The courier is one of COURIERS; the tracking number is capped and limited
//   to letters, digits, spaces and dashes before it is stored or emailed.
// - Each email has a dedupe key per order and change, so it can't be queued twice.
import { BIG_ITEM_ROW } from "@/lib/shop/big-item";
import { giftRows } from "@/lib/shop/gift";
import { prisma } from "@/lib/db";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { formatRand } from "@/lib/plans";
import { publicUrl } from "@/lib/secret";
import type { Limit } from "@/lib/rate-limit";
import { isGroceryKind } from "@/lib/shop/grocery";
import { refundsOpen } from "@/lib/shop/refunds-open";
import { returnNewPath } from "@/lib/shop/shopper-paths";
import { safeEmail } from "@/lib/shop/theme";
import { OWN_DELIVERY, expectedBy, longDate, longWeekday } from "@/lib/shop/track-view";
import { addressLine, itemLabel } from "./order-documents";

export { OWN_DELIVERY };

/** FE-send's Courier list. The drawing shows The Courier Guy chosen; the
 *  others are the couriers Kgosi stores link (Pargo, Uber Direct) and the
 *  store's own driver (GR-track's Out for delivery). */
export const COURIERS = ["The Courier Guy", "Pargo", "Uber Direct", OWN_DELIVERY] as const;
export const MAX_TRACKING = 40;

/** Owner tracking changes per person: FE-send's Mark as sent and Mark as
 *  delivered. Each email is queued once per order anyway; this stops a
 *  script from hammering the database. */
export const TRACKING_LIMIT: Limit = { limit: 20, windowMs: 60_000 };

export const SHIPPED_KIND = "order_shipped";
export const DELIVERED_KIND = "order_delivered";

/** Approved 28 Dec: "Make this shorter." under a field that is too long. */
export const TRACKING_ERRORS = {
  long: "Make this shorter.",
  // Not drawn: an empty or unusable tracking number.
  missing: "Enter the tracking number from the courier.",
  chars: "Use only letters, numbers, spaces and dashes.",
} as const;
export type TrackingError = keyof typeof TRACKING_ERRORS;

export type SendInput = { courier: string; tracking: string; email: boolean };
export type ParsedSend = { ok: true; input: SendInput } | { ok: false; error: TrackingError; courier: string };

/** FE-send's form, checked. The tracking number is needed for a courier,
 *  and not for the store's own driver. */
export function parseSend(form: { courier?: unknown; tracking?: unknown; email?: unknown }): ParsedSend {
  const courier = typeof form.courier === "string" && (COURIERS as readonly string[]).includes(form.courier) ? form.courier : COURIERS[0];
  const raw = typeof form.tracking === "string" ? form.tracking.slice(0, 500).replace(/\s+/g, " ").trim() : "";
  const email = form.email === "on";
  if (raw.length > MAX_TRACKING) return { ok: false, error: "long", courier };
  if (raw && !/^[A-Za-z0-9 -]+$/.test(raw)) return { ok: false, error: "chars", courier };
  if (!raw && courier !== OWN_DELIVERY) return { ok: false, error: "missing", courier };
  return { ok: true, input: { courier, tracking: raw, email } };
}

/** The shopper's track page for an order. */
export function trackUrl(slug: string, reference: string, site = publicUrl()): string {
  return `${site}/${slug}/track/${reference}`;
}

interface MailOrder {
  /** The signed-in shopper who placed it (GR-return-new needs their session). */
  shopperId?: string | null;
  id: string;
  reference: string;
  name: string;
  email: string;
  address: string;
  deliveryCents: number;
  /** The big-item fee (step 16); missing or 0 for none. */
  bigItemCents?: number;
  /** A gift store's wrap and "Send it ahead" fee (step 16); missing or 0 for none. */
  giftWrapCents?: number;
  splitShipCents?: number;
  totalCents: number;
  discountCode: string | null;
  discountCents: number;
  sentAt: Date | null;
  courier: string | null;
  trackingNumber: string | null;
  deliveredAt: Date | null;
  lines: { name: string; size: string; colour?: string; qty: number; unitCents: number }[];
}
interface MailStore {
  kind?: string;
  id: string;
  slug: string;
  name: string;
  deliveryTime: string;
  contactEmail: string | null;
}

const problemUrl = (order: MailOrder, store: MailStore, site: string) =>
  refundsOpen() && order.shopperId && store.kind && isGroceryKind(store.kind) ? `${site.replace(/\/+$/, "")}${returnNewPath(store.slug, order.reference)}` : trackUrl(store.slug, order.reference, site);

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";
const footer = (store: MailStore) =>
  `Questions about your order? Reply to this email and it goes to ${store.name}. You get this email because you bought from this store. Store runs on Kgosi.`;

/** EM-shipped: to the shopper, with the tracking number. */
export function shippedEmail(order: MailOrder, store: MailStore, site: string): RenderedEmail {
  const sent = order.sentAt ?? new Date();
  const courier = order.courier && order.courier !== OWN_DELIVERY ? order.courier : null;
  const by = courier ? expectedBy(sent, store.deliveryTime) : null;
  const name = first(order.name);
  const opening = courier
    ? `The store sent your order on ${longDate(sent)} with ${courier}.${by ? ` It should reach you by ${longWeekday(by)}.` : ""}`
    : // Not drawn: the store's own driver.
      `The store sent your order on ${longDate(sent)}.`;
  return renderEmail({
    subject: `Your order ${order.reference} is on its way`,
    brand: { kind: "store", name: store.name },
    kicker: `Order ${order.reference} · Sent`,
    heading: name ? `Your order is on its way, ${name}.` : "Your order is on its way.",
    parts: [
      { type: "paragraph", text: opening },
      ...(courier && order.trackingNumber
        ? [{ type: "code-paragraph" as const, before: "Your tracking number is ", code: order.trackingNumber, after: `. Use it on ${courier}'s site to see where your parcel is.` }]
        : []),
      { type: "button", label: "Track your order", href: trackUrl(store.slug, order.reference, site) },
      { type: "detail", label: "In this parcel", value: order.lines.map(itemLabel).join(", ") },
      { type: "detail", label: "Delivering to", value: [order.name.trim(), addressLine(order.address)].filter(Boolean).join(", ") },
    ],
    footer: footer(store),
    siteUrl: site,
  });
}

/** EM-delivered: to the shopper, with what was in the order. */
/** EM-delivered's place: street and suburb only, as drawn ("12 Jacaranda
 *  Street, Melville"). The order keeps the address as typed, so this takes the
 *  first two parts that aren't a postal code. */
export function streetAndSuburb(address: string): string {
  return addressLine(address)
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^\d{4}$/.test(p))
    .slice(0, 2)
    .join(", ");
}

export function deliveredEmail(order: MailOrder, store: MailStore, site: string): RenderedEmail {
  const delivered = order.deliveredAt ?? new Date();
  const name = first(order.name);
  const place = streetAndSuburb(order.address);
  const rows = [
    ...order.lines.map((l) => ({ label: itemLabel(l), value: formatRand(l.unitCents * l.qty) })),
    ...(order.discountCode && order.discountCents > 0 ? [{ label: `Discount · ${order.discountCode}`, value: `−${formatRand(order.discountCents)}` }] : []),
    { label: "Delivery", value: order.deliveryCents > 0 ? formatRand(order.deliveryCents) : "Free" },
    ...((order.bigItemCents ?? 0) > 0 ? [{ label: BIG_ITEM_ROW, value: formatRand(order.bigItemCents!) }] : []),
    ...giftRows(order).map((r) => ({ label: r.label, value: formatRand(r.cents) })),
  ];
  return renderEmail({
    subject: `Your order ${order.reference} was delivered`,
    brand: { kind: "store", name: store.name },
    kicker: `Order ${order.reference} · Delivered`,
    heading: name ? `Your order was delivered, ${name}.` : "Your order was delivered.",
    parts: [
      { type: "paragraph", text: place ? `Your order reached ${place}, on ${longDate(delivered)}.` : `Your order reached you on ${longDate(delivered)}.` },
      { type: "rows", rows, total: { label: "Total paid", value: formatRand(order.totalCents) } },
      { type: "paragraph", text: "Something wrong with it? You can report a problem or ask for a return from your order." },
      // GR-return-new for a signed-in Grocery shopper's order; otherwise the
      // order's track page, which links to the store's contact.
      { type: "button", label: "Report a problem", href: problemUrl(order, store, site) },
    ],
    footer: footer(store),
    siteUrl: site,
  });
}

const MAIL_SELECT = {
  id: true,
  reference: true,
  name: true,
  email: true,
  address: true,
  deliveryCents: true,
  bigItemCents: true,
  giftWrapCents: true,
  splitShipCents: true,
  totalCents: true,
  discountCode: true,
  discountCents: true,
  sentAt: true,
  courier: true,
  trackingNumber: true,
  deliveredAt: true,
  shopperId: true,
  lines: { select: { name: true, size: true, colour: true, personal: true, qty: true, unitCents: true }, orderBy: { id: "asc" as const } },
  store: { select: { id: true, slug: true, name: true, deliveryTime: true, contactEmail: true, kind: true } },
} as const;

type Tx = Pick<typeof prisma, "storeOrder" | "emailOutbox">;

async function queueMail(db: Tx, orderId: string, storeId: string, kind: typeof SHIPPED_KIND | typeof DELIVERED_KIND): Promise<string | null> {
  const row = await db.storeOrder.findFirst({ where: { id: orderId, storeId }, select: MAIL_SELECT });
  if (!row) return null;
  const to = safeEmail(row.email);
  if (!to) return null;
  const { store, ...order } = row;
  const site = publicUrl();
  const mail = kind === SHIPPED_KIND ? shippedEmail(order, store, site) : deliveredEmail(order, store, site);
  const res = await db.emailOutbox.createManyAndReturn({
    data: [
      {
        to,
        storeId,
        kind,
        subject: mail.subject,
        body: mail.text,
        html: mail.html,
        dedupeKey: `${kind}:${orderId}`,
        replyTo: safeEmail(store.contactEmail),
      },
    ],
    skipDuplicates: true,
    select: { id: true },
  });
  return res[0]?.id ?? null;
}

/** mailId: the email just queued, so it can be sent straight away. */
export type SendResult = { ok: true; mailId: string | null } | { ok: false };

/** FE-send's Mark as sent: a paid delivery order of this store becomes sent
 *  (the Fulfilled tag), with its courier and tracking number. */
export async function markSent(storeId: string, reference: string, input: SendInput, now = new Date()): Promise<SendResult> {
  const order = await prisma.storeOrder.findFirst({ where: { storeId, reference, status: "paid", collect: false, refundState: null }, select: { id: true } });
  if (!order) return { ok: false };
  // The update and its email go together: both happen or neither does.
  return prisma.$transaction(async (tx): Promise<SendResult> => {
    const res = await tx.storeOrder.updateMany({
      // refundState null: not held by a cancel's refund (lib/shop/order-cancel.ts).
      where: { id: order.id, storeId, status: "paid", collect: false, refundState: null },
      data: { status: "fulfilled", sentAt: now, courier: input.courier, trackingNumber: input.tracking || null },
    });
    if (res.count === 0) return { ok: false };
    const mailId = input.email ? await queueMail(tx, order.id, storeId, SHIPPED_KIND) : null;
    return { ok: true, mailId };
  });
}

/** Mark as delivered (not drawn): a sent order of this store, once. */
export async function markDelivered(storeId: string, reference: string, now = new Date()): Promise<{ ok: true; mailId: string | null } | { ok: false }> {
  const order = await prisma.storeOrder.findFirst({
    where: { storeId, reference, status: "fulfilled", collect: false, sentAt: { not: null }, deliveredAt: null },
    select: { id: true },
  });
  if (!order) return { ok: false };
  return prisma.$transaction(async (tx): Promise<SendResult> => {
    const res = await tx.storeOrder.updateMany({
      where: { id: order.id, storeId, status: "fulfilled", deliveredAt: null },
      data: { deliveredAt: now },
    });
    if (res.count === 0) return { ok: false };
    return { ok: true, mailId: await queueMail(tx, order.id, storeId, DELIVERED_KIND) };
  });
}
