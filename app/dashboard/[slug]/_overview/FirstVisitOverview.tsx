// The first-visit Overview page (OO-first, OO-first-3, OO-first-done, OB-welcome, OB-tour1
// to OB-tour3): which owners get it, and the page itself in the owner frame.
import type { Store, StoreSubscription } from "@prisma/client";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead } from "@/components/owner/OwnerPage";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { frameColours } from "@/lib/platform/frame-colours";
import { shownAddress, storeUrl } from "@/lib/dashboard/share";
import { firstVisitLead, todayKick, todoSteps, tourStop, welcomeTitle } from "@/lib/dashboard/overview";
import type { StoreRole } from "@/lib/platform";
import { storeTakesOrders } from "@/lib/billing";
import { EmailConfirmedNote } from "./EmailConfirmedNote";
import { StoreSoFar, TodoList, TourButton, TourCard, WelcomeNote, type SoFarRow } from "./FirstVisit";

type OverviewStore = Store & { subscription: StoreSubscription | null };

/** The owner of an open store whose plan runs (not cancelled, and still
 *  taking orders) and that has no paid order yet. */
export function showsFirstVisit(role: StoreRole, store: OverviewStore, paidOrders: number, now = new Date()): boolean {
  return role === "owner" && planRuns(store, now) && paidOrders === 0;
}

/** The store is open and its plan runs: not cancelled, and still taking orders. */
export function planRuns(store: OverviewStore, now = new Date()): boolean {
  const sub = store.subscription;
  return Boolean(sub && sub.status !== "cancelled" && (sub.complimentary || sub.status === "trialing" || sub.status === "active") && storeTakesOrders(store, sub, now));
}

/** The owner of such a store once it has paid orders: the Overview with figures (TH-overview). */
export function showsFigures(role: StoreRole, store: OverviewStore, paidOrders: number, now = new Date()): boolean {
  return role === "owner" && planRuns(store, now) && paidOrders > 0;
}

export function FirstVisitOverview({
  viewer,
  store,
  products,
  newAlerts,
  search,
  emailConfirmed = false,
}: {
  viewer: { name: string; email: string };
  store: OverviewStore;
  products: number;
  /** The bell's count (newAlertCount in lib/dashboard/alerts-seen.ts). */
  newAlerts: number;
  search: { welcome?: string | string[]; tour?: string | string[] };
  /** OO-first-email-confirmed (approved 29 Dec): the confirm link just landed here. */
  emailConfirmed?: boolean;
}) {
  const base = `/dashboard/${store.slug}`;
  const stop = tourStop(search.tour);
  const welcome = !stop && (Array.isArray(search.welcome) ? search.welcome[0] : search.welcome) === "1";
  const colours = frameColours(store);
  const steps = todoSteps(store, products);
  // Until Customers and Store visits have their pages (step 14), their rows show without the link.
  const soFar: SoFarRow[] = [
    { label: "Orders", icon: "receipt_long", href: `${base}/orders` },
    { label: "Customers", icon: "group", href: null },
    { label: "Store visits", icon: "visibility", href: null },
  ];
  return (
    <AppFrame {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, base, "Overview", { role: "owner", newAlerts })} ringNav={stop === 3}>
      {welcome ? (
        <WelcomeNote address={shownAddress(storeUrl(store.slug))} tourHref={`${base}?tour=1#tour`} closeHref={base} metal={colours.metal} centre={colours.primary} />
      ) : null}
      <PageHead
        kick={todayKick()}
        title={welcomeTitle(viewer.name)}
        lead={firstVisitLead(steps)}
        actions={welcome ? null : <TourButton href={`${base}?tour=1#tour`} />}
      />
      {emailConfirmed ? <EmailConfirmedNote email={viewer.email} /> : null}
      <TodoList steps={steps} ring={stop === 1} />
      <StoreSoFar rows={soFar} ring={stop === 2} />
      {stop ? <TourCard stop={stop} hrefFor={(n) => `${base}?tour=${n}#tour`} closeHref={base} /> : null}
    </AppFrame>
  );
}
