// /dashboard/<slug>/billing (owner only): plan, card on file and cancelling.
import Link from "next/link";
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { cardForm, formatDay, openUntil, restartTrialIfStale, shownTrialEnd, trialEndsAt, trialTerms } from "@/lib/billing";
import { formatRand, getPlan, REFUND_DAYS } from "@/lib/plans";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { subscriptionBadge } from "@/lib/dashboard/stores";
import { cancelPlanAction } from "../../actions";
import { badgeClass } from "../../_components/ui";
import { ActionForm } from "@/components/platform/serverForm";

export const metadata: Metadata = { title: "Billing · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = { card?: string; cancel?: string; cancelled?: string; pf?: string; missing?: string };

export default async function BillingPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const { slug } = await params;
  const sp = await searchParams;
  // Open for a store still in sign-up too, so its owner can cancel.
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/billing`, { allowDraft: true });
  // A plan still waiting for its card gets its full trial from today, before
  // the terms and the PayFast form below read the end date.
  // Not while PayFast is confirming a card the owner just added: the date it
  // was given must stay the stored one.
  const sub = store.subscription
    ? sp.card === "done"
      ? store.subscription
      : await restartTrialIfStale(store.subscription)
    : null;
  const badge = subscriptionBadge(sub);
  const cancel = cancelPlanAction.bind(null, store.slug);

  const waitingForCard = sub && !sub.complimentary && !sub.cardAddedAt && sub.status === "pending_card";
  // Back from PayFast and its confirmation hasn't landed yet: no second card
  // form, so a second click can't start a second PayFast subscription.
  const confirming = Boolean(waitingForCard && sp.card === "done");
  const needsCard = waitingForCard && !confirming;
  const form = needsCard ? cardForm(store, sub, viewer.email) : null;
  const until = sub ? openUntil(sub) : null;
  const canCancel = sub && !sub.complimentary && sub.status !== "cancelled";

  return (
    <AppShell area={store.name || "Your new store"} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <div className={ui.between}>
          <h1 className={ui.h1}>Billing</h1>
          <span className={badgeClass(badge.tone)}>{badge.label}</span>
        </div>

        {confirming ? (
          <p className={`${ui.notice} ${ui.noticeOk}`} role="status">
            PayFast is confirming your card. Refresh in a minute. Still waiting after a few minutes?{" "}
            <a href={`/dashboard/${store.slug}/billing`}>Try again</a>.
          </p>
        ) : null}
        {sp.card === "done" && sub?.cardAddedAt ? (
          <p className={`${ui.notice} ${ui.noticeOk}`} role="status">
            Your card is on file.
          </p>
        ) : null}
        {sp.card === "cancelled" ? (
          <p className={ui.notice} role="status">
            You left PayFast before adding a card. Nothing was charged. You can try again below.
          </p>
        ) : null}
        {sp.cancel === "failed" ? (
          <p className={`${ui.notice} ${ui.noticeDanger}`} role="alert">
            We couldn&apos;t cancel your plan. Please try again or contact the Kgosi team.
          </p>
        ) : null}

        {!sub ? (
          <section className={ui.card}>
            <p>This store has no plan yet. Contact the Kgosi team.</p>
          </section>
        ) : (
          <>
            <section className={ui.card} aria-labelledby="plan-h">
              <h2 id="plan-h" className={ui.h2}>
                Your plan
              </h2>
              <dl className={ui.stack}>
                <div className={ui.between}>
                  <dt>Plan</dt>
                  <dd>
                    {getPlan(sub.plan).name}, {formatRand(sub.amountCents)} a month
                  </dd>
                </div>
                <div className={ui.between}>
                  <dt>Status</dt>
                  <dd>{badge.label}</dd>
                </div>
                {!sub.complimentary ? (
                  <>
                    <div className={ui.between}>
                      <dt>{sub.status === "active" ? "Trial ended" : "Free trial ends"}</dt>
                      <dd>{formatDay(confirming ? trialEndsAt(sub) : shownTrialEnd(sub))}</dd>
                    </div>
                    <div className={ui.between}>
                      <dt>Card</dt>
                      <dd>{sub.cardAddedAt ? "On file" : "Not added yet"}</dd>
                    </div>
                  </>
                ) : null}
              </dl>
              {sub.complimentary ? (
                <p className={`${ui.notice} ${ui.noticeOk}`}>Kgosi covers this store&apos;s plan, so there&apos;s nothing to pay and no card needed.</p>
              ) : null}
            </section>

            {sub.status === "cancelled" ? (
              <section className={ui.card}>
                <p className={`${ui.notice} ${ui.noticeOk}`} role="status">
                  {until
                    ? `Your plan is cancelled. Your store stays open until ${formatDay(until)}.`
                    : sub.cardAddedAt
                      ? "Your plan is cancelled, and your store no longer takes orders."
                      : "Your plan is cancelled. No card was added, so nothing was charged, and your store doesn't take orders."}
                </p>
                {sp.cancelled && sp.pf === "0" ? (
                  <p className={ui.small}>
                    PayFast didn&apos;t confirm the cancellation straight away. The Kgosi team will finish cancelling it with PayFast,
                    and you won&apos;t be charged.
                  </p>
                ) : null}
              </section>
            ) : null}

            {needsCard ? (
              <section className={ui.card} aria-labelledby="card-h">
                <h2 id="card-h" className={ui.h2}>
                  Add your card
                </h2>
                <p>Before you add a card, here is exactly what you&apos;re agreeing to:</p>
                <ul className={ui.stack}>
                  {trialTerms(sub).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {form ? (
                  <form method="post" action={form.action}>
                    {form.fields.map(([name, value]) => (
                      <input key={name} type="hidden" name={name} value={value} />
                    ))}
                    <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>
                      Add card with PayFast
                    </button>
                  </form>
                ) : (
                  <p className={ui.notice}>Adding a card isn&apos;t switched on on this test site yet.</p>
                )}
              </section>
            ) : null}

            {canCancel ? (
              <section className={ui.card} aria-labelledby="cancel-h">
                <h2 id="cancel-h" className={ui.h2}>
                  Cancel your plan
                </h2>
                {sp.cancel === "confirm" ? (
                  <ActionForm action={cancel} className={ui.form}>
                    <p>
                      {until
                        ? `Cancelling stops all future charges. Your store stays open until ${formatDay(until)}, then shoppers can no longer order.`
                        : sub.cardAddedAt
                          ? "Cancelling stops all future charges, and shoppers can no longer order from your store."
                          : "No card is on file yet, so nothing has been charged. Cancelling ends the plan, and your store won't take orders."}
                    </p>
                    {sp.missing ? (
                      <p className={`${ui.notice} ${ui.noticeDanger}`} role="alert">
                        Tick the box to confirm.
                      </p>
                    ) : null}
                    <label className={ui.check}>
                      <input type="checkbox" name="confirm" required />
                      <span>Yes, cancel my plan</span>
                    </label>
                    <div className={ui.row}>
                      <button type="submit" className={`${ui.btn} ${ui.btnDanger}`}>
                        Cancel my plan
                      </button>
                      <a href={`/dashboard/${store.slug}/billing`} className={ui.btn}>
                        Keep my plan
                      </a>
                    </div>
                  </ActionForm>
                ) : (
                  <>
                    <p>
                      {sub.status === "active"
                        ? "You can cancel any time. Future charges stop straight away."
                        : `Cancel before ${formatDay(trialEndsAt(sub))} and you won't be charged.`}
                    </p>
                    <p>
                      <a href={`/dashboard/${store.slug}/billing?cancel=confirm`} className={ui.btn}>
                        Cancel my plan
                      </a>
                    </p>
                  </>
                )}
              </section>
            ) : null}
          </>
        )}

        <p className={ui.small}>
          Charged and changed your mind? Ask for a refund within {REFUND_DAYS} days. <Link href="/refunds">Read the refund policy</Link>.
        </p>
      </div>
    </AppShell>
  );
}
