// Sir Miyaki — /product/:id route (PDP, spec 0015).
// Server component unwraps the route param and hands it to the client PDP
// surface, which binds to SM_API.getProduct(id) (mock today; real fetch in
// spec 0023). Unknown ids are handled gracefully inside <Pdp> (404 panel).
import { Pdp } from "./Pdp";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Pdp id={id} />;
}
