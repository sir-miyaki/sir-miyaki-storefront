import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell, ui } from "@/components/platform/AppShell";
import { recordRead, requireStaff } from "@/lib/crm/staff";
import { shownTrialEnd } from "@/lib/billing";
import { PLANS, formatRand, getPlan } from "@/lib/plans";
import { getStoreDetail } from "@/lib/crm/queries";
import { storeIdSchema } from "@/lib/crm/stores";
import { CRM_AREA, CRM_NAV, formatDate, formatWhen, subStatusLabel } from "@/lib/crm/ui";
import {
  cancelPlanAction,
  changePlanAction,
  extendTrialAction,
  setComplimentaryAction,
  setStoreStatusAction,
} from "../../../actions";
import { NewClaimLinkForm } from "./NewClaimLinkForm";
import { ActionForm } from "@/components/platform/serverForm";
import {
  PLAN_PAYMENT_LIMIT,
  SEVERITY,
  cancelledByLabel,
  getStoreProfile,
  monthlyCents,
} from "@/lib/crm/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Store · Kgosi CRM", robots: { index: false, follow: false } };

// Messages are picked from fixed codes, so nothing from the URL is echoed.
const DONE: Record<string, string> = {
  plan: "Plan changed.",
  trial: "Trial extended by 7 days.",
  comp: "Complimentary setting saved.",
  hold: "Store put on hold. Shoppers can't place orders.",
  reopen: "Store reopened.",
  cancel: "Plan cancelled. No more charges; the store stays open until its trial or paid month ends, then goes on hold.",
};
const ERRORS: Record<string, string> = {
  plan: "That plan couldn't be set.",
  trial: "The trial couldn't be extended: this store has no plan.",
  comp: "That couldn't be saved: this store has no plan.",
  status: "The store's status couldn't be changed.",
  cancel: "The plan couldn't be cancelled: this store has no plan.",
  confirm: "Tick the box to confirm before cancelling.",
  input: "That didn't look right. Try again.",
};

function pick(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

export default async function CrmStorePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string | string[]; error?: string | string[] }>;
}) {
  const { id: rawId } = await params;
  const parsedId = storeIdSchema.safeParse(rawId);
  if (!parsedId.success) notFound();
  const { viewer, who } = await requireStaff(`/crm/stores/${parsedId.data}`);
  const detail = await getStoreDetail(parsedId.data);
  if (!detail) notFound();
  const { store, orders, emails, payments } = detail;
  await recordRead(who, { action: "profile.opened", storeId: store.id, item: store.name || `kgosi.shop/${store.slug}` });
  const profile = await getStoreProfile(detail);
  const { health, history, planEvents } = profile;
  const sub = store.subscription;
  const sp = await searchParams;
  const doneMsg = DONE[pick(sp.done)];
  const errorMsg = ERRORS[pick(sp.error)];
  const owners = store.members.filter((m) => m.role === "owner");
  const staff = store.members.filter((m) => m.role !== "owner");
  const badge = subStatusLabel(sub?.status, sub?.complimentary);
  const hidden = <input type="hidden" name="storeId" value={store.id} />;

  return (
    <AppShell area={CRM_AREA} nav={CRM_NAV} who={viewer.email}>
      <p className={ui.eyebrow}>
        <Link href="/crm">Stores</Link> / {store.slug}
      </p>
      <div className={`${ui.row} ${ui.between}`}>
        <h1 className={ui.h1}>{store.name || "Not named yet"}</h1>
        <div className={ui.row}>
          {store.isDemo ? <span className={`${ui.badge} ${ui.badgeMuted}`}>Demo</span> : null}
          <span className={`${ui.badge} ${store.status === "open" ? ui.badgeOk : store.status === "setup" ? ui.badgeMuted : ui.badgeDanger}`}>
            {store.status === "open" ? "Open" : store.status === "setup" ? "Setting up" : "On hold"}
          </span>
          <span className={`${ui.badge} ${ui[badge.tone]}`}>{badge.text}</span>
        </div>
      </div>
      <p className={ui.lead}>
        <span className={ui.mono}>kgosi.shop/{store.slug}</span> · {store.kind} · created {formatDate(store.createdAt)}
      </p>

      {doneMsg ? (
        <p className={`${ui.notice} ${ui.noticeOk} ${ui.section}`} role="status">
          {doneMsg}
        </p>
      ) : null}
      {errorMsg ? (
        <p className={`${ui.notice} ${ui.noticeDanger} ${ui.section}`} role="alert">
          {errorMsg}
        </p>
      ) : null}

      <section className={ui.section} aria-labelledby="health-h">
        <div className={`${ui.row} ${ui.between}`}>
          <h2 id="health-h" className={ui.h2}>
            Health
          </h2>
          <span className={`${ui.badge} ${ui[health.tone]}`}>{health.verdict}</span>
        </div>
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">What we found</th>
                <th scope="col">Effect</th>
              </tr>
            </thead>
            <tbody>
              {health.reasons.map((r) => (
                <tr key={r.check}>
                  <td>{r.check}</td>
                  <td>{r.finding}</td>
                  <td>
                    <span className={`${ui.badge} ${ui[SEVERITY[r.severity].tone]}`}>{SEVERITY[r.severity].text}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className={`${ui.grid} ${ui.grid2} ${ui.section}`}>
        <section className={ui.card} aria-labelledby="people-h">
          <h2 id="people-h" className={ui.h3}>
            People
          </h2>
          <dl className={ui.stack} style={{ margin: 0, gap: 10 }}>
            <div>
              <dt className={ui.statLabel}>Owners</dt>
              <dd style={{ margin: 0 }}>{owners.length ? owners.map((m) => m.user.email).join(", ") : "None yet"}</dd>
            </div>
            <div>
              <dt className={ui.statLabel}>Staff</dt>
              <dd style={{ margin: 0 }}>{staff.length ? staff.map((m) => m.user.email).join(", ") : "None"}</dd>
            </div>
            <div>
              <dt className={ui.statLabel}>Invite pending for</dt>
              <dd style={{ margin: 0 }}>{store.pendingOwnerEmail ?? "—"}</dd>
            </div>
            <div>
              <dt className={ui.statLabel}>Products · orders</dt>
              <dd style={{ margin: 0 }}>
                {store._count.products} · {store._count.orders}
              </dd>
            </div>
            <div>
              <dt className={ui.statLabel}>Owner last used Kgosi</dt>
              <dd style={{ margin: 0 }}>{profile.ownerLastActiveAt ? formatWhen(profile.ownerLastActiveAt) : "Not on record"}</dd>
            </div>
          </dl>
        </section>

        <section className={ui.card} aria-labelledby="plan-h">
          <h2 id="plan-h" className={ui.h3}>
            Plan
          </h2>
          {sub ? (
            <dl className={ui.stack} style={{ margin: 0, gap: 10 }}>
              <div>
                <dt className={ui.statLabel}>Plan · amount</dt>
                <dd style={{ margin: 0 }}>
                  {getPlan(sub.plan).name} · {formatRand(monthlyCents(sub))} a month
                </dd>
              </div>
              <div>
                <dt className={ui.statLabel}>Status</dt>
                <dd style={{ margin: 0 }}>
                  {badge.text}
                  {sub.complimentary ? " (no card needed)" : ""}
                </dd>
              </div>
              <div>
                <dt className={ui.statLabel}>Trial ends</dt>
                <dd style={{ margin: 0 }}>{formatDate(shownTrialEnd(sub))}</dd>
              </div>
              <div>
                <dt className={ui.statLabel}>Paid until</dt>
                <dd style={{ margin: 0 }}>
                  {sub.paidUntil
                    ? formatDate(sub.paidUntil)
                    : sub.complimentary
                      ? "Not charged: complimentary"
                      : "No charge yet"}
                </dd>
              </div>
              <div>
                <dt className={ui.statLabel}>Card added</dt>
                <dd style={{ margin: 0 }}>{formatWhen(sub.cardAddedAt)}</dd>
              </div>
              {sub.cancelledAt ? (
                <div>
                  <dt className={ui.statLabel}>Cancelled</dt>
                  <dd style={{ margin: 0 }}>
                    {formatWhen(sub.cancelledAt)}
                    {cancelledByLabel(sub.cancelledBy) ? ` by ${cancelledByLabel(sub.cancelledBy)}` : ""}
                  </dd>
                </div>
              ) : null}
              {sub.status === "cancelled" ? (
                <div>
                  <dt className={ui.statLabel}>Store open until</dt>
                  <dd style={{ margin: 0 }}>{profile.openUntil ? formatDate(profile.openUntil) : "The plan has run out"}</dd>
                </div>
              ) : null}
              {sub.planEndHeldAt ? (
                <div>
                  <dt className={ui.statLabel}>Put on hold when the plan ran out</dt>
                  <dd style={{ margin: 0 }}>{formatWhen(sub.planEndHeldAt)}</dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <p className={ui.muted}>This store has no plan.</p>
          )}
        </section>
      </div>

      <section className={ui.section} aria-labelledby="plan-payments-h">
        <h2 id="plan-payments-h" className={ui.h2}>
          Plan payments
        </h2>
        {planEvents.length === 0 ? (
          <p className={ui.muted}>No plan payments yet.</p>
        ) : (
          <>
            <div className={ui.tableWrap}>
              <table className={ui.table}>
                <thead>
                  <tr>
                    <th scope="col">What</th>
                    <th scope="col">PayFast status</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {planEvents.map((p) => (
                    <tr key={p.id}>
                      <td>{p.label}</td>
                      <td className={ui.mono}>{p.paymentStatus ?? "—"}</td>
                      <td>{p.amountCents === null ? "—" : formatRand(p.amountCents)}</td>
                      <td>{formatWhen(p.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {profile.planEventsCapped ? <p className={ui.small}>Showing the newest {PLAN_PAYMENT_LIMIT}.</p> : null}
          </>
        )}
      </section>

      <section className={ui.section} aria-labelledby="actions-h">
        <h2 id="actions-h" className={ui.h2}>
          Actions
        </h2>
        <div className={`${ui.grid} ${ui.grid2}`}>
          {sub ? (
            <>
              <ActionForm action={changePlanAction} className={`${ui.card} ${ui.form}`}>
                {hidden}
                <div className={ui.field}>
                  <label htmlFor="plan" className={ui.label}>
                    Change plan
                  </label>
                  <select id="plan" name="plan" defaultValue={sub.plan} className={ui.select}>
                    {PLANS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}, {formatRand(p.priceCents)} a month{p.open ? "" : " (opening later)"}
                      </option>
                    ))}
                  </select>
                  {sub.cardAddedAt ? (
                    <span className={ui.hint}>
                      A card is on file: PayFast keeps charging the old amount until the subscription is updated in
                      PayFast too.
                    </span>
                  ) : null}
                </div>
                <div>
                  <button type="submit" className={ui.btn}>
                    Save plan
                  </button>
                </div>
              </ActionForm>

              <ActionForm action={extendTrialAction} className={`${ui.card} ${ui.form}`}>
                {hidden}
                <p className={ui.label} style={{ margin: 0 }}>
                  Extend trial
                </p>
                <p className={ui.hint} style={{ margin: 0 }}>
                  Moves the trial end to 7 days after {formatDate(shownTrialEnd(sub))} (or after today, if it already
                  ended).
                  {sub.cardAddedAt ? " PayFast's first charge date doesn't move by itself." : ""}
                </p>
                <div>
                  <button type="submit" className={ui.btn}>
                    Add 7 days
                  </button>
                </div>
              </ActionForm>

              <ActionForm action={setComplimentaryAction} className={`${ui.card} ${ui.form}`}>
                {hidden}
                <input type="hidden" name="complimentary" value={sub.complimentary ? "false" : "true"} />
                <p className={ui.label} style={{ margin: 0 }}>
                  Complimentary
                </p>
                <p className={ui.hint} style={{ margin: 0 }}>
                  {sub.complimentary
                    ? "Kgosi covers this store's plan. Taking that away means the owner needs a card on file."
                    : "Comp the store: its plan is live without a card and never charged."}
                </p>
                <div>
                  <button type="submit" className={ui.btn}>
                    {sub.complimentary ? "Stop complimentary" : "Make complimentary"}
                  </button>
                </div>
              </ActionForm>

              {sub.status !== "cancelled" ? (
                <ActionForm action={cancelPlanAction} className={`${ui.card} ${ui.form}`}>
                  {hidden}
                  <p className={ui.label} style={{ margin: 0 }}>
                    Cancel plan
                  </p>
                  <p className={ui.hint} style={{ margin: 0 }}>
                    Stops future charges (also in PayFast, if a card is on file). The store stays open until its trial
                    ends. Refunds are done separately.
                  </p>
                  <label className={ui.check}>
                    <input type="checkbox" name="confirm" required />
                    <span>Yes, cancel this store&apos;s plan</span>
                  </label>
                  <div>
                    <button type="submit" className={`${ui.btn} ${ui.btnDanger}`}>
                      Cancel plan
                    </button>
                  </div>
                </ActionForm>
              ) : null}
            </>
          ) : null}

          {/* A store still in its owner's sign-up opens only from the sign-up. */}
          {store.status === "setup" ? null : (
            <ActionForm action={setStoreStatusAction} className={`${ui.card} ${ui.form}`}>
              {hidden}
              <input type="hidden" name="status" value={store.status === "open" ? "on_hold" : "open"} />
              <p className={ui.label} style={{ margin: 0 }}>
                {store.status === "open" ? "Put on hold" : "Reopen"}
              </p>
              <p className={ui.hint} style={{ margin: 0 }}>
                {store.status === "open"
                  ? "Shoppers can still see the store but can't place orders."
                  : "The store takes orders again, as long as its plan is live."}
              </p>
              <div>
                <button type="submit" className={`${ui.btn} ${store.status === "open" ? ui.btnDanger : ""}`}>
                  {store.status === "open" ? "Put on hold" : "Reopen store"}
                </button>
              </div>
            </ActionForm>
          )}

          <div className={`${ui.card} ${ui.stack}`}>
            <p className={ui.label} style={{ margin: 0 }}>
              Storefront and dashboard
            </p>
            <a href={`/${store.slug}`} className={ui.btn} target="_blank" rel="noopener noreferrer">
              Open storefront
            </a>
            <p className={ui.hint} style={{ margin: 0 }}>
              The owner runs the store at /dashboard/{store.slug}. Owner dashboards are only for the store&apos;s
              owners and staff, so the Kgosi team can&apos;t open it from here.
            </p>
          </div>
        </div>
      </section>

      {owners.length === 0 ? (
        <section className={ui.section} aria-labelledby="claim-h">
          <h2 id="claim-h" className={ui.h2}>
            Claim link
          </h2>
          <p className={ui.lead}>This store has no owner yet. Make a new one-time link for the person who should own it.</p>
          <NewClaimLinkForm storeId={store.id} defaultEmail={store.pendingOwnerEmail ?? ""} />
        </section>
      ) : null}

      <section className={ui.section} aria-labelledby="orders-h">
        <h2 id="orders-h" className={ui.h2}>
          Recent orders
        </h2>
        {orders.length === 0 ? (
          <p className={ui.muted}>No orders yet.</p>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Total</th>
                  <th scope="col">Status</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className={ui.mono}>{o.reference}</td>
                    <td>{formatRand(o.totalCents)}</td>
                    <td>{o.status.replace(/_/g, " ")}</td>
                    <td>{formatWhen(o.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={ui.section} aria-labelledby="emails-h">
        <h2 id="emails-h" className={ui.h2}>
          Emails
        </h2>
        {emails.length === 0 ? (
          <p className={ui.muted}>No emails for this store.</p>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">To</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Send after</th>
                  <th scope="col">Sent</th>
                </tr>
              </thead>
              <tbody>
                {emails.map((e) => (
                  <tr key={e.id}>
                    <td>{e.to}</td>
                    <td>
                      <a href={`/crm/emails/${e.id}`}>{e.subject}</a>
                    </td>
                    <td className={ui.mono}>{e.kind}</td>
                    <td>{formatWhen(e.sendAfter)}</td>
                    <td>{e.sentAt ? formatWhen(e.sentAt) : "Not yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={ui.section} aria-labelledby="payments-h">
        <h2 id="payments-h" className={ui.h2}>
          Payment notifications
        </h2>
        {payments.length === 0 ? (
          <p className={ui.muted}>None yet.</p>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Kind</th>
                  <th scope="col">Valid</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Status</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td>{p.kind}</td>
                    <td>
                      <span className={`${ui.badge} ${p.valid ? ui.badgeOk : ui.badgeDanger}`}>{p.valid ? "Valid" : "Rejected"}</span>
                    </td>
                    <td>{p.reason ?? "—"}</td>
                    <td className={ui.mono}>{p.paymentStatus ?? "—"}</td>
                    <td className={ui.mono}>{p.amountGross ?? "—"}</td>
                    <td>{formatWhen(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={ui.section} aria-labelledby="history-h">
        <h2 id="history-h" className={ui.h2}>
          History
        </h2>
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">What happened</th>
              </tr>
            </thead>
            <tbody>
              {history.items.map((h) => (
                <tr key={`${h.seq}`}>
                  <td>{formatWhen(h.at)}</td>
                  <td>{h.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {profile.historyCut ? <p className={ui.small}>Showing the newest {history.items.length}.</p> : null}
      </section>
    </AppShell>
  );
}
