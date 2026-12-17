// Kgosi's own legal pages and the links to them that every footer carries
// (the Kgosi site's and each store's), in the original footer's order:
// POPIA · Terms · Privacy. Pure module, safe in client components.
import type { FooterLink } from "@/components/shell/Footer";

export const PRIVACY_HREF = "/privacy";
export const TERMS_HREF = "/terms";
/** The POPIA part of the privacy notice. */
export const POPIA_ANCHOR = "popia";
export const POPIA_HREF = `${PRIVACY_HREF}#${POPIA_ANCHOR}`;

export const KGOSI_LEGAL: FooterLink[] = [
  { label: "POPIA", href: POPIA_HREF },
  { label: "Terms", href: TERMS_HREF },
  { label: "Privacy", href: PRIVACY_HREF },
];
