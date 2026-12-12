// Store brand switch. One codebase serves more than one storefront: the
// default is Sir Miyaki (red/black); STORE_BRAND=kgosi serves the Kgosi house
// brand (Bone and Forest). Read on the server at request time (the root layout
// is force-dynamic), so one Docker image can run either brand.
export type BrandId = "miyaki" | "kgosi";

export interface Brand {
  id: BrandId;
  name: string;
}

const BRANDS: Record<BrandId, Brand> = {
  miyaki: { id: "miyaki", name: "Sir Miyaki" },
  kgosi: { id: "kgosi", name: "Kgosi" },
};

export function getBrand(): Brand {
  const id = (process.env.STORE_BRAND ?? "").trim().toLowerCase();
  return id === "kgosi" ? BRANDS.kgosi : BRANDS.miyaki;
}

/** Page title helper: "Account" -> "Account — Sir Miyaki" (or "— Kgosi"). */
export function brandTitle(page: string): string {
  return `${page} — ${getBrand().name}`;
}
