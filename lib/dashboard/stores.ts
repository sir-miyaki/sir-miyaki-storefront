// The owner's stores: listing them, and the rules for a new store's address
// and kind (a new store opens through the sign-up steps, lib/signup.ts).
import type { StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { Viewer } from "@/lib/platform";
import { slugProblem } from "@/lib/routes";

export const STORE_KINDS = ["Clothing", "Food", "Beauty", "Crafts", "Home", "Other"] as const;
export type StoreKind = (typeof STORE_KINDS)[number];

/** "What you sell" in Store details, approved 28 Dec on the review page, in its order. */
export const SELL_KINDS = ["Clothes and shoes", "Groceries", "Bakery and food", "Beauty", "Home and décor", "Gifts", "Something else"] as const;
export type SellKind = (typeof SELL_KINDS)[number];

/** Dashboard pages that sit beside /dashboard/<slug>; a store can't use these. */
const DASHBOARD_PATHS = new Set(["new", "claim"]);

/** Most stores one person may own. */
export const MAX_OWNED_STORES = 3;

export async function listViewerStores(viewer: Pick<Viewer, "id">) {
  const memberships = await prisma.storeMember.findMany({
    // A store still in sign-up (status "setup") is listed only once its card
    // is on, so its owner can finish naming it or cancel before the first
    // charge; until then it has nothing to show.
    where: {
      userId: viewer.id,
      OR: [{ store: { status: { not: "setup" } } }, { store: { status: "setup", subscription: { is: { cardAddedAt: { not: null } } } } }],
    },
    include: { store: { include: { subscription: true } } },
    orderBy: { createdAt: "asc" },
  });
  return memberships.map((m) => ({
    role: m.role === "owner" ? ("owner" as const) : ("staff" as const),
    store: {
      id: m.store.id,
      slug: m.store.slug,
      name: m.store.name,
      status: m.store.status,
    },
    subscription: m.store.subscription,
  }));
}

export interface StatusBadge {
  label: string;
  tone: "ok" | "warn" | "danger" | "muted";
}

export function subscriptionBadge(sub: Pick<StoreSubscription, "status" | "complimentary"> | null): StatusBadge {
  if (!sub) return { label: "No plan", tone: "muted" };
  if (sub.complimentary) return { label: "Covered by Kgosi", tone: "ok" };
  switch (sub.status) {
    case "pending_card":
      return { label: "Card needed", tone: "warn" };
    case "trialing":
      return { label: "Free trial", tone: "ok" };
    case "active":
      return { label: "Active", tone: "ok" };
    case "cancelled":
      return { label: "Cancelled", tone: "danger" };
    default:
      return { label: sub.status, tone: "muted" };
  }
}

/** What is wrong with a new store's address, or null: the address rules
 *  (lib/routes.ts) and the dashboard's own pages beside /dashboard/<store>. */
export function addressProblem(slug: string): string | null {
  return slugProblem(slug) ?? (DASHBOARD_PATHS.has(slug) ? "That address is taken by a Kgosi page. Try another." : null);
}
