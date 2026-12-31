// Loads a shopper's order by its reference, always inside one store.
import { prisma } from "@/lib/db";
import { buildForm, centsToAmount, type MerchantCreds, type PayfastForm } from "@/lib/payfast";
import { publicUrl } from "@/lib/secret";
import { isReference } from "./reference";
import { decodeParam } from "./store";

/** Whether a store has an order with this reference, without reading it. */
export async function orderExists(storeId: string, rawRef: string): Promise<boolean> {
  const reference = decodeParam(rawRef);
  if (!reference || !isReference(reference)) return false;
  return (await prisma.storeOrder.count({ where: { reference, storeId } })) > 0;
}

export async function loadOrder(storeId: string, rawRef: string) {
  const reference = decodeParam(rawRef);
  if (!reference || !isReference(reference)) return null;
  return prisma.storeOrder.findFirst({
    where: { reference, storeId },
    select: {
      id: true,
      reference: true,
      status: true,
      paymentProvider: true,
      name: true,
      email: true,
      subtotalCents: true,
      deliveryCents: true,
      bigItemCents: true,
      giftWrapCents: true,
      splitShipCents: true,
      totalCents: true,
      collect: true,
      slotDate: true,
      slotStartMinute: true,
      slotEndMinute: true,
      discountCode: true,
      discountCents: true,
      lines: { select: { id: true, name: true, size: true, colour: true, personal: true, unitCents: true, qty: true }, orderBy: { id: "asc" } },
    },
  });
}

/** The PayFast hosted form for one shopper order. */
export function orderPayForm(
  creds: MerchantCreds,
  store: { slug: string; name: string },
  order: { reference: string; name: string; email: string; totalCents: number },
  /** A Grocery store's cancel goes to GR-cancelled, which keeps the bag. */
  opts: { grocery?: boolean } = {},
): PayfastForm {
  const base = publicUrl();
  const firstName = order.name.trim().split(/\s+/)[0]?.slice(0, 100) ?? "";
  return buildForm(creds, {
    return_url: `${base}/${store.slug}/order/${order.reference}`,
    cancel_url: opts.grocery ? `${base}/${store.slug}/order/${order.reference}?cancelled=1` : `${base}/${store.slug}/cart`,
    notify_url: `${base}/api/payfast/itn`,
    name_first: firstName,
    email_address: order.email,
    m_payment_id: `o_${order.reference}`,
    amount: centsToAmount(order.totalCents),
    item_name: `Order ${order.reference} at ${store.name}`.slice(0, 100),
  });
}
