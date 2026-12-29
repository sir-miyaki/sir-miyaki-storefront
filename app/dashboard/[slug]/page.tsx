// /dashboard/<slug>: the store's Overview.
//
// An owner whose store has no paid order yet gets the first-visit Overview
// (build plan step 3; designs OO-first, OO-first-3, OB-welcome, OB-tour1 to
// OB-tour3, phone and computer): the welcome after sign-up (?welcome=1), the
// to-do list, the store so far and the quick tour (?tour=1 to 3).
//
// Once the store has a paid order, its owner gets the Overview with figures
// (build plan step 3; TH-overview and its versions): sales, orders, visits,
// what needs them today and the sales chart (?range=7d|30d|12m, ?view=table).
//
// Everyone else sees today's older overview until their screen is built
// (build plan, "Temporary links"): staff, a store on hold, and a plan waiting
// for a card or cancelled, whose next step (add the card, or the date the
// store closes) only the older page shows.
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { formatDay, holdUnpaidPlans, openUntil, shownTrialEnd } from "@/lib/billing";
import { getPlan } from "@/lib/plans";
import { prisma } from "@/lib/db";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { storeCounts } from "@/lib/dashboard/orders";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { shareLinks } from "@/lib/dashboard/share";
import { subscriptionBadge } from "@/lib/dashboard/stores";
import { badgeClass } from "../_components/ui";

function cancelledLine(until: Date | null): string {
  return until
    ? `Your plan is cancelled. Your store stays open until ${formatDay(until)}.`
    : "Your plan is cancelled, and your store doesn't take orders.";
}
import { CopyButton } from "../_components/CopyButton";
import { FirstVisitOverview, showsFigures, showsFirstVisit } from "./_overview/FirstVisitOverview";
import { FiguresOverview } from "./_overview/FiguresOverview";
import { loadFigures } from "@/lib/dashboard/figures-data";
import { rangeOf, viewOf } from "@/lib/dashboard/figures";

export const metadata: Metadata = { title: "Store overview · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = { welcome?: string | string[]; tour?: string | string[]; range?: string | string[]; view?: string | string[]; email?: string | string[] };

export default async function StoreOverview({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<Search> }) {
  const { slug } = await params;
  const sp = (await searchParams) ?? {};
  const { viewer, role, store } = await requireStoreAccess(slug);
  // A plan charge unpaid 10 days after its first failed try puts the store on hold.
  if (store.status === "open" && (await holdUnpaidPlans(store.id)) > 0) store.status = "on_hold";
  const sub = store.subscription;
  const counts = await storeCounts(store.id);
  // TH-overview-email-confirmed and OO-first-email-confirmed: only once the address really is confirmed.
  const confirmed = async () => sp.email === "confirmed" && (await prisma.user.findUnique({ where: { id: viewer.id }, select: { emailVerified: true } }))?.emailVerified === true;
  if (showsFirstVisit(role, store, counts.paidOrders)) {
    return <FirstVisitOverview viewer={viewer} store={store} products={counts.products} newAlerts={await newAlertCount(store)} search={sp} emailConfirmed={await confirmed()} />;
  }
  if (showsFigures(role, store, counts.paidOrders)) {
    const { inputs, facts } = await loadFigures(store);
    return (
      <FiguresOverview
        viewer={viewer}
        store={store}
        inputs={inputs}
        facts={facts}
        range={rangeOf(sp.range)}
        view={viewOf(sp.view)}
        newAlerts={await newAlertCount(store)}
        emailConfirmed={await confirmed()}
      />
    );
  }
  const share = shareLinks(store.name, store.slug);
  const badge = subscriptionBadge(sub);
  const isOwner = role === "owner";
  const inTrial = sub && !sub.complimentary && (sub.status === "pending_card" || sub.status === "trialing");

  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <div className={ui.between}>
          <h1 className={ui.h1}>{store.name}</h1>
          <span className={badgeClass(badge.tone)}>{badge.label}</span>
        </div>

        {store.status === "on_hold" ? (
          <p className={`${ui.notice} ${ui.noticeDanger}`}>This store is on hold, so shoppers can&apos;t order. Contact the Kgosi team.</p>
        ) : null}

        <section className={ui.card} aria-labelledby="plan-h">
          <h2 id="plan-h" className={ui.h2}>
            Your plan
          </h2>
          {sub ? (
            <div className={ui.stack}>
              <p>
                {getPlan(sub.plan).name} plan
                {sub.complimentary ? ", covered by Kgosi." : "."}
              </p>
              {inTrial ? <p>Your free trial ends on {formatDay(shownTrialEnd(sub))}.</p> : null}
              {sub.status === "cancelled" ? (
                <p>
                  {cancelledLine(openUntil(sub))}
                </p>
              ) : null}
              {!sub.complimentary ? (
                <p>{sub.cardAddedAt ? "A card is on file." : "No card on file yet."}</p>
              ) : null}
              {isOwner && !sub.complimentary && sub.status === "pending_card" ? (
                <p>
                  <a href={`/dashboard/${store.slug}/billing`} className={`${ui.btn} ${ui.btnPrimary}`}>
                    Add your card
                  </a>
                </p>
              ) : null}
              {isOwner && inTrial ? (
                <p>
                  <a href={`/dashboard/${store.slug}/billing`}>Cancel before your trial ends</a>
                </p>
              ) : null}
            </div>
          ) : (
            <p>This store has no plan yet. Contact the Kgosi team.</p>
          )}
        </section>

        <section className={`${ui.grid} ${ui.grid2}`} aria-label="Store numbers">
          <div className={ui.stat}>
            <span className={ui.statValue}>{counts.products}</span>
            <span className={ui.statLabel}>Products ({counts.activeProducts} showing)</span>
          </div>
          <div className={ui.stat}>
            <span className={ui.statValue}>{counts.paidOrders}</span>
            <span className={ui.statLabel}>Paid orders</span>
          </div>
        </section>

        <section className={ui.card} aria-labelledby="share-h">
          <h2 id="share-h" className={ui.h2}>
            Share your store
          </h2>
          <p className={ui.muted}>One tap to share your link with your customers.</p>
          <div className={ui.stack}>
            <p className={`${ui.code} ${ui.mono}`}>{share.url}</p>
            <div className={ui.row}>
              <CopyButton text={share.url} />
              <a className={ui.btn} href={share.whatsapp} target="_blank" rel="noopener noreferrer">
                Share on WhatsApp
              </a>
              <a className={ui.btn} href={share.facebook} target="_blank" rel="noopener noreferrer">
                Share on Facebook
              </a>
            </div>
            <div className={ui.stack}>
              <h3 className={ui.h3}>Instagram</h3>
              <p className={ui.small}>Instagram has no share link, so copy your store link and paste it in your bio or story.</p>
              <div className={ui.row}>
                <CopyButton text={share.url} label="Copy link for Instagram" />
              </div>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
