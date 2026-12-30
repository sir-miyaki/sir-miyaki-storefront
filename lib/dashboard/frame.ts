// The owner dashboard's frame (components/platform/AppFrame.tsx) for one
// store: its colours, menu, shortcuts, phone tabs and the person.
//
// Until each section's approved screen is built, its link goes to today's
// older page where there is one, and is left out where there isn't (decided
// 23 Dec 2026; every such link is listed under "Temporary links" in the build
// plan, and switches to the approved screen when that step lands):
//   - Customers (step 14): built; the owner's only (a shopper's details are
//     shown to no one else), so staff don't see it.
// The search box and the bell (TH-overview-search, TH-overview-alerts) open
// /dashboard/<slug>/search and /dashboard/<slug>/alerts; the page passes the
// bell's count of new alerts (newAlertCount in lib/dashboard/alerts-seen.ts).
// Share store (OS-share) and the phone's More tab (OS-more) are built.
import type { Store } from "@prisma/client";
import type { AppFrameProps, FrameLink } from "@/components/platform/AppFrame";
import { frameColours, type FrameColourSource } from "@/lib/platform/frame-colours";
import { getPlan } from "@/lib/plans";
import { MAX_QUERY } from "@/lib/dashboard/search-limits";
import type { StoreRole } from "@/lib/platform";

type FrameStore = Pick<Store, "slug" | "name" | "isDemo"> & FrameColourSource;

export function storeFrame(
  store: FrameStore,
  person: { name: string; role: string },
  current: string,
  title: string,
  extra: { role?: StoreRole; newAlerts?: number; query?: string; onAlerts?: boolean } = {},
): Omit<AppFrameProps, "children"> {
  const base = `/dashboard/${store.slug}`;
  // The search box and the bell are the owner's only (staff and anyone else never see them).
  const owner = extra.role === "owner";
  const nav: FrameLink[] = [
    { href: base, label: "Overview", icon: "dashboard" },
    { href: `${base}/products`, label: "Products", icon: "inventory_2" },
    { href: `${base}/orders`, label: "Orders", icon: "receipt_long" },
    ...(owner ? [{ href: `${base}/customers`, label: "Customers", icon: "group" } satisfies FrameLink] : []),
    { href: `${base}/settings`, label: "Settings", icon: "settings" },
  ];
  return {
    colours: frameColours(store),
    kicker: "Your store",
    name: store.name,
    navLabel: "Store",
    nav,
    shortcuts: [
      { href: `/${store.slug}`, label: "View store", icon: "open_in_new" },
      { href: `${base}/share`, label: "Share store", icon: "share" },
    ],
    phoneNav: [...nav.slice(0, 3), { href: `${base}/more`, label: "More", icon: "menu" }],
    current,
    // Staff: their name with "Staff" under it, in place of the plan (approved 28 Dec).
    person: extra.role === "staff" ? { ...person, role: "Staff" } : person,
    title,
    sampleData: store.isDemo,
    search: owner ? { action: `${base}/search`, label: "Search products, orders and customers", value: extra.query, maxLength: MAX_QUERY } : undefined,
    alerts: owner ? { href: `${base}/alerts`, count: extra.newAlerts ?? 0, current: extra.onAlerts } : undefined,
  };
}

/** "Store owner · Middle plan", as the menu shows the person. */
export function ownerRole(plan: string | null | undefined): string {
  return plan ? `Store owner · ${getPlan(plan).name} plan` : "Store owner";
}
