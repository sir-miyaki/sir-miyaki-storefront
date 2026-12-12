// Store brand. Kgosi is the house brand ("Bone and Forest") and the only
// brand this codebase serves today. Client stores will come from the
// multi-store platform later, not from a build-time switch, so STORE_BRAND is
// no longer read here.
export type BrandId = "kgosi";

export interface Brand {
  id: BrandId;
  name: string;
  /** Studio email shown on the contact page. */
  email: string;
  /** Online store name shown on the stockists list. */
  site: string;
}

const KGOSI: Brand = { id: "kgosi", name: "Kgosi", email: "hello@kgosi.shop", site: "kgosi.shop" };

export function getBrand(): Brand {
  return KGOSI;
}

/** Page title helper: "Account" -> "Account — Kgosi". */
export function brandTitle(page: string): string {
  return `${page} — ${getBrand().name}`;
}
