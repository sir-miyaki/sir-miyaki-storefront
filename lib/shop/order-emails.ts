// Two order emails (second canvas, step 9):
//  - EM-owner-new-order: to the store's owners when an order turns paid
//    (markOrderPaid in lib/shop/paid.ts), once per order and owner.
//  - EM-order-cancelled: to the shopper when the owner cancels a paid order
//    (lib/shop/order-cancel.ts), once per order.
// Words as drawn. Both go through EmailOutbox like every other email; a
// dedupeKey keeps each to once. Card details never appear: only the amounts,
// the shopper's name and the address the order holds.
import { prisma } from "@/lib/db";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { dayMonth, firstName, storeOwners } from "@/lib/email/owner-emails";
import { formatRand } from "@/lib/plans";
import { publicUrl } from "@/lib/secret";
import { safeEmail } from "./theme";

export const NEW_ORDER_KIND = "owner_new_order";
export const ORDER_CANCELLED_KIND = "order_cancelled";

/** "PayFast" or "Paystack", as the order was paid. */
export function providerName(provider: string): string {
  return provider === "paystack" ? "Paystack" : "PayFast";
}

/** "Lerato M.": the first name and the last name's first letter, as drawn. */
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "The shopper";
  const first = words[0].slice(0, 60);
  if (words.length === 1) return first;
  return `${first} ${Array.from(words[words.length - 1])[0].toUpperCase()}.`;
}

export interface OrderLineFacts {
  name: string;
  size: string;
  qty: number;
  unitCents: number;
}

/** "Heavyweight tee, M × 1" with the line's total, as the drawn rows. */
export function lineRows(lines: OrderLineFacts[]): { label: string; value: string }[] {
  return lines.map((l) => ({ label: `${l.name}${l.size ? `, ${l.size}` : ""} × ${l.qty}`, value: formatRand(l.unitCents * l.qty) }));
}

/** A discount line, only when the order has one (undrawn on these emails). */
function discountRows(o: { discountCode: string | null; discountCents: number }): { label: string; value: string }[] {
  return o.discountCode && o.discountCents > 0 ? [{ label: `Discount · ${o.discountCode}`, value: `−${formatRand(o.discountCents)}` }] : [];
}

export interface NewOrderFacts {
  storeName: string;
  slug: string;
  ownerName: string;
  reference: string;
  shopper: string;
  provider: string;
  paidAt: Date;
  lines: OrderLineFacts[];
  deliveryCents: number;
  discountCode: string | null;
  discountCents: number;
  totalCents: number;
  collect: boolean;
  address: string;
}

/** The town of a typed address: the last part that isn't only a postcode,
 *  with a trailing postcode taken off ("Pretoria, 0083" gives "Pretoria"). */
export function townOf(address: string): string {
  const parts = address
    .split(/[\r\n,]+/)
    .map((p) => p.trim().replace(/\s+\d{4}$/, "").trim())
    .filter((p) => p && !/^\d+$/.test(p));
  return parts[parts.length - 1] ?? "";
}

/** EM-owner-new-order, from Kgosi to one owner. */
export function ownerNewOrderEmail(o: NewOrderFacts, site: string): RenderedEmail {
  const total = formatRand(o.totalCents);
  const who = shortName(o.shopper);
  const provider = providerName(o.provider);
  // As drawn ("Lerato M., Johannesburg"): name and town only, never the street.
  const town = townOf(o.address);
  const first = firstName(o.ownerName, "");
  return renderEmail({
    subject: `New order ${o.reference}, ${total}`,
    brand: { kind: "kgosi" },
    kicker: `${o.storeName} · New order`,
    heading: first ? `You have a new order, ${first}.` : "You have a new order.",
    parts: [
      { type: "paragraph", text: `${who} paid ${total} through ${provider} on ${dayMonth(o.paidAt)}. The money goes to your ${provider} account.` },
      {
        type: "rows",
        // A free or collected order has no delivery charge; a zero row isn't drawn, so it is left out.
        rows: [...lineRows(o.lines), ...discountRows(o), ...(o.deliveryCents > 0 ? [{ label: "Delivery", value: formatRand(o.deliveryCents) }] : [])],
        total: { label: "Total paid", value: total },
      },
      // A collected order has no address to deliver to (undrawn): the line is left out.
      ...(o.collect ? [] : [{ type: "detail" as const, label: "Deliver to", value: town ? `${who}, ${town}` : who }]),
      { type: "button", label: "Open the order", href: `${site.replace(/\/+$/, "")}/dashboard/${o.slug}/orders/${encodeURIComponent(o.reference)}` },
    ],
    footer: "You keep 100% of your sales. You get this email because you have a store on Kgosi.",
    siteUrl: site,
  });
}

export interface CancelledFacts {
  storeName: string;
  reference: string;
  shopper: string;
  provider: string;
  cancelledAt: Date;
  lines: OrderLineFacts[];
  deliveryCents: number;
  discountCode: string | null;
  discountCents: number;
  refundCents: number;
}

/** EM-order-cancelled, from the store to the shopper. */
export function orderCancelledEmail(o: CancelledFacts, site: string): RenderedEmail {
  const refund = formatRand(o.refundCents);
  const first = firstName(o.shopper, "");
  return renderEmail({
    subject: `Your order ${o.reference} was cancelled`,
    brand: { kind: "store", name: o.storeName },
    kicker: `Order ${o.reference} · Cancelled`,
    heading: first ? `Your order was cancelled, ${first}.` : "Your order was cancelled.",
    parts: [
      {
        type: "paragraph",
        text: `${o.storeName} cancelled your order on ${dayMonth(o.cancelledAt)}, so nothing will be sent. They refunded the full ${refund} through ${providerName(o.provider)} to the card or account you paid with. How long it takes depends on your bank.`,
      },
      {
        type: "rows",
        // Delivery shows only when the order paid for it (undrawn).
        rows: [...lineRows(o.lines), ...discountRows(o), ...(o.deliveryCents > 0 ? [{ label: "Delivery", value: formatRand(o.deliveryCents) }] : [])],
        total: { label: "Refunded", value: refund },
      },
      { type: "paragraph", text: "Questions about why? Reply to this email and it goes to the store." },
    ],
    footer: `Questions about your order? Reply to this email and it goes to ${o.storeName}. You get this email because you bought from this store. Store runs on Kgosi.`,
    siteUrl: site,
  });
}

const orderWithLines = (orderId: string) =>
  prisma.storeOrder.findUnique({
    where: { id: orderId },
    include: { lines: { orderBy: { id: "asc" } }, store: { select: { name: true, slug: true, contactEmail: true } } },
  });

/** A paid order: EM-owner-new-order to each owner, once per order and owner. */
export async function queueOwnerNewOrder(orderId: string): Promise<number> {
  const order = await orderWithLines(orderId);
  if (!order || order.status !== "paid" || !order.paidAt) return 0;
  const site = publicUrl();
  const owners = await storeOwners(order.storeId);
  const data = owners.map((owner) => {
    const email = ownerNewOrderEmail(
      {
        storeName: order.store.name,
        slug: order.store.slug,
        ownerName: owner.name,
        reference: order.reference,
        shopper: order.name,
        provider: order.paymentProvider,
        paidAt: order.paidAt!,
        lines: order.lines,
        deliveryCents: order.deliveryCents,
        discountCode: order.discountCode,
        discountCents: order.discountCents,
        totalCents: order.totalCents,
        collect: order.collect,
        address: order.address,
      },
      site,
    );
    return {
      to: owner.email,
      storeId: order.storeId,
      kind: NEW_ORDER_KIND,
      subject: email.subject,
      body: email.text,
      html: email.html,
      dedupeKey: `${NEW_ORDER_KIND}:${order.id}:${owner.email.toLowerCase()}`,
    };
  });
  if (data.length === 0) return 0;
  return (await prisma.emailOutbox.createMany({ data, skipDuplicates: true })).count;
}

/** A cancelled order: EM-order-cancelled to the shopper, once per order. */
export async function queueOrderCancelled(orderId: string): Promise<number> {
  const order = await orderWithLines(orderId);
  if (!order || order.status !== "cancelled" || !order.cancelledAt || order.refundCents === null) return 0;
  const to = safeEmail(order.email);
  if (!to) return 0;
  const email = orderCancelledEmail(
    {
      storeName: order.store.name,
      reference: order.reference,
      shopper: order.name,
      provider: order.paymentProvider,
      cancelledAt: order.cancelledAt,
      lines: order.lines,
      deliveryCents: order.deliveryCents,
      discountCode: order.discountCode,
      discountCents: order.discountCents,
      refundCents: order.refundCents,
    },
    publicUrl(),
  );
  const res = await prisma.emailOutbox.createMany({
    data: [
      {
        to,
        storeId: order.storeId,
        kind: ORDER_CANCELLED_KIND,
        subject: email.subject,
        body: email.text,
        html: email.html,
        dedupeKey: `${ORDER_CANCELLED_KIND}:${order.id}`,
        replyTo: safeEmail(order.store.contactEmail),
      },
    ],
    skipDuplicates: true,
  });
  return res.count;
}
