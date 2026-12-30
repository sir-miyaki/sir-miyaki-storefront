// The shopper's PDFs an email carries, by reference: made fresh when the email
// sends (lib/email/send.ts), from lib/shop/receipts.ts. Pure, so the sender
// can check a row without loading the shop code.
export type ShopDocumentRef = { kind: "shop-invoice" | "shop-receipt"; storeId: string; orderId: string };

export function isShopDocRef(x: unknown): x is ShopDocumentRef {
  if (!x || typeof x !== "object") return false;
  const r = x as Record<string, unknown>;
  return (r.kind === "shop-invoice" || r.kind === "shop-receipt") && typeof r.storeId === "string" && typeof r.orderId === "string";
}
