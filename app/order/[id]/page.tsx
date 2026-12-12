// Sir Miyaki — /order/:id route (spec 0017). The order confirmation screen,
// bound to GET /api/order/:id (spec 0008) via the swappable checkout-client seam.
import { OrderConfirmationView } from "./OrderConfirmationView";

export default async function OrderRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrderConfirmationView id={id} />;
}
