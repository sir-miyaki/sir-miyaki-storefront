// The phone's More tab (OS-more-p): its sections and rows, in the design's
// order. A row whose section has no page yet is left out (build plan,
// "Temporary links"); the rest go to the approved screen or today's older page.
import type { ICON_NAMES } from "@/app/fonts";

export interface MoreRow {
  label: string;
  href: string;
  icon: (typeof ICON_NAMES)[number];
}
export interface MoreSection {
  title: string;
  rows: MoreRow[];
}

export function moreSections(slug: string): MoreSection[] {
  const base = `/dashboard/${slug}`;
  // Payments and Delivery have their own pages under settings.
  const settings = `${base}/settings`;
  return [
    {
      title: "Your store",
      rows: [
        { label: "Customers", href: `${base}/customers`, icon: "group" },
        { label: "View store", href: `/${slug}`, icon: "open_in_new" },
        { label: "Share store", href: `${base}/share`, icon: "share" },
      ],
    },
    {
      title: "Settings",
      rows: [
        { label: "Store details", href: `${settings}/details`, icon: "storefront" },
        { label: "Look", href: `${settings}/look`, icon: "palette" },
        { label: "Payments", href: `${settings}/payments`, icon: "credit_card" },
        { label: "Delivery", href: `${settings}/delivery`, icon: "local_shipping" },
        { label: "Plan", href: `${base}/settings/plan`, icon: "workspace_premium" },
        { label: "Security", href: `${base}/settings/security`, icon: "lock" },
      ],
    },
  ];
}
