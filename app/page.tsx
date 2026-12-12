// Sir Miyaki — Home (route `/`). Composed from the storefront.jsx prototype:
// full-bleed Hero with a glass DropCountdown, Manifesto band, ProductGrid with
// category chips, and the Newsletter band. AnnouncementBar / Header / Footer are
// provided by app/layout.tsx — do NOT re-add them here.
//
// Data is read through the SM_API seam (mock until 0023). The hero countdown
// ticks to the live (else upcoming) drop's target.

import { Hero } from "./(home)/Hero";
import { Manifesto } from "./(home)/Manifesto";
import { ProductGrid } from "./(home)/ProductGrid";
import { RunwayBand } from "./(home)/RunwayBand";
import { Newsletter } from "@/components/shell";
import { SM_API, type SMDrop } from "@/lib/sm-api";

/** Pick the drop the hero countdown should tick to: live first, else upcoming,
 *  else the first drop. Live drops have no `target` → countdown shows "Live now". */
function pickHeroDrop(drops: SMDrop[]): SMDrop | undefined {
  return (
    drops.find((d) => d.status === "live") ??
    drops.find((d) => d.status === "upcoming") ??
    drops[0]
  );
}

export default async function HomePage() {
  const [products, drops] = await Promise.all([
    SM_API.getProducts(),
    SM_API.getDrops(),
  ]);

  const heroDrop = pickHeroDrop(drops);
  // Live drops carry no target → 0 renders "Available now / Live now".
  const dropTarget = heroDrop?.target ?? 0;
  const dropLabel = heroDrop ? `Drop ${heroDrop.n} — ${heroDrop.title}` : undefined;

  return (
    <>
      <Hero dropTarget={dropTarget} dropLabel={dropLabel} />
      <Manifesto />
      <RunwayBand />
      <ProductGrid products={products} />
      <Newsletter />
    </>
  );
}
