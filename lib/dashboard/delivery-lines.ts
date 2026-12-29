// The delivery lines shoppers see (Settings > Delivery, "What shoppers see at
// checkout", OS-delivery, 18 Dec), and the free delivery line the cart and
// checkout show. Pure, so the owner's form and the store's cart share it.
import { centsToInput, parseRandToCents } from "./forms";

export interface DeliveryView {
  delivery: string;
  freeFrom: string;
  deliveryTime: string;
  collectionOn: string;
  collectionWhere: string;
  collectionWhen: string;
}

/** "1,500" for "1500" (OS-delivery draws amounts with a thousands comma). */
export function withCommas(input: string): string {
  const [whole, frac] = input.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}

/** "R1,500" for an amount typed as drawn. */
export function randLabel(cents: number): string {
  return `R${withCommas(centsToInput(cents))}`;
}

/** The lines under "What shoppers see at checkout" (OS-delivery), from the
 *  values on the form. Free delivery shows only when an amount is set, and
 *  Collect only when collection is ticked. */
export function checkoutLines(v: Pick<DeliveryView, "delivery" | "freeFrom" | "deliveryTime" | "collectionOn" | "collectionWhen">): [string, string][] {
  const fee = parseRandToCents(v.delivery.replace(/,/g, "") || "0");
  const free = v.freeFrom ? parseRandToCents(v.freeFrom.replace(/,/g, "")) : null;
  const rows: [string, string][] = [];
  const feeText = fee === null ? v.delivery : fee === 0 ? "Free" : randLabel(fee);
  rows.push(["Delivery", v.deliveryTime ? `${feeText} · ${v.deliveryTime}` : feeText]);
  if (free) rows.push(["Free delivery", freeDeliveryLine(free)]);
  if (v.collectionOn) rows.push(["Collect", v.collectionWhen ? `Free · ${v.collectionWhen}` : "Free"]);
  return rows;
}

/** "On orders of R1,500 or more": the shopper's free delivery line (OS-delivery). */
export function freeDeliveryLine(freeFromCents: number): string {
  return `On orders of ${randLabel(freeFromCents)} or more`;
}

/** "Free on orders of R1,500 or more": the rule under Delivery in the
 *  shopper's bag and at checkout (GR-cart-free, approved 28 Dec). */
export function cartFreeRule(freeFromCents: number): string {
  return `Free on orders of ${randLabel(freeFromCents)} or more`;
}
