// What a shopper pays for delivery (Settings > Delivery, OS-delivery): the
// store's fee, or nothing once the order reaches "Free delivery from". Pure,
// so the cart (in the browser) and checkout (on the server) agree.

export function deliveryCharge(subtotalCents: number, feeCents: number, freeFromCents: number | null | undefined): number {
  const fee = Math.max(0, feeCents);
  if (freeFromCents !== null && freeFromCents !== undefined && freeFromCents > 0 && subtotalCents >= freeFromCents) return 0;
  return fee;
}
