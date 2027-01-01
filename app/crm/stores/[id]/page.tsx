// /crm/stores/<id>: the Kgosi CRM client profile (Profile at 1440,
// PhoneProfile at 390). Kgosi staff only; opening it writes an audit entry.
// Over it: ?dialog=email (CI-email, CI-email-failed), ?dialog=credit or
// ?dialog=refund (CF-credit); after an action the note at the bottom
// (CI-emailed, CF-done).
//
// Not built (listed in the step 18 report): the tag beside the plan and the
// Support access button (no tags or support access in step 18's half), the
// Tasks panel's Add and its ticks (CI-task isn't in step 18: the panel shows
// a plain stand-in), and the Stage panel's Change (CI-stage isn't in step 18).
// Change plan opens today's older store page (/manage) until its screen is drawn.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { ActionForm } from "@/components/platform/serverForm";
import { crmStyles as c, Toast } from "@/components/platform/crm/CrmPage";
import { CrmTag, VerdictTag } from "@/components/platform/crm/CrmTag";
import { tagLabel, tagsByStore } from "@/lib/crm/tags";
import { MoneyChart } from "@/components/platform/crm/MoneyChart";
import { EmailOwnerForm } from "@/components/platform/crm/EmailOwnerForm";
import { CreditForm } from "@/components/platform/crm/CreditForm";
import { EmailPreview, PreviewLabel, PreviewNone } from "@/components/platform/crm/EmailPreview";
import { crmEmail } from "@/lib/crm/emails-page";
import { storeIdSchema } from "@/lib/crm/stores";
import { recordRead, requireStaff } from "@/lib/crm/staff";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { dayTime, drawBars, loadClient, longDay, NOTE_MAX, STAGES, weekStarts, type ClientData } from "@/lib/crm/client";
import { REASON_ICON } from "@/lib/crm/overview";
import { change, drawChart, MONTHS_LONG, MONTHS_SHORT, type Range, type Series } from "@/lib/dashboard/figures";
import { formatRand, getPlan, REFUND_DAYS } from "@/lib/plans";
import { MESSAGE_MAX, reminderEmail, SUBJECT_MAX } from "@/lib/crm/client-actions";
import { planDocNumbers } from "@/lib/plan-documents";
import { prisma } from "@/lib/db";
import { addNoteAction, sendReminderAction } from "./actions";
import type { HistoryItem } from "@/lib/crm/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Client profile · Kgosi CRM", robots: { index: false, follow: false } };

const DAY = 86_400_000;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const SALES_RANGES: Range[] = [];
SALES_RANGES.push("30d", "12m");
const BOX = { width: 720, height: 220, left: 52, right: 704, top: 16, base: 190, labelX: 42, font: 11, axisY: 212 };

function historyIcon(text: string): "credit_card_off" | "mail" | "shopping_bag" | "payments" | "storefront" | "history" {
  if (/failed/i.test(text)) return "credit_card_off";
  if (/^Email/.test(text)) return "mail";
  if (/^Order/.test(text)) return "shopping_bag";
  if (/charge|Card/i.test(text)) return "payments";
  if (/Store|store/.test(text)) return "storefront";
  return "history";
}

function salesNote(s: Series): { up: boolean; text: string } | null {
  if (s.range !== "12m") {
    const ch = change(s.totalCents, s.beforeCents);
    return ch ? { up: ch.up, text: `${ch.percent}% on the 30 days before` } : null;
  }
  const last = s.points.at(-1);
  const prev = s.points.at(-2);
  if (!last || !prev || last.cents === prev.cents) return null;
  const month = (label: string) => MONTHS_LONG[MONTHS_SHORT.indexOf(label)];
  return { up: last.cents > prev.cents, text: `in ${month(last.label)}, ${last.cents > prev.cents ? "up" : "down"} from ${formatRand(prev.cents)} in ${month(prev.label)}` };
}

function Sales({ d, base, range }: { d: ClientData; base: string; range: Range }) {
  const s = d.sales;
  const note = salesNote(s);
  const year = new Intl.DateTimeFormat("en-ZA", { year: "numeric", timeZone: "Africa/Johannesburg" }).format(d.inputs.now);
  const head = s.range === "12m" ? (s.points.at(-1)?.cents ?? 0) : s.totalCents;
  return (
    <section className={`${c.chartCard} ${c.salesCard}`}>
      <div className={c.chartTop}>
        <div className={c.chartText}>
          <span className={c.chartKick}>Store sales · {s.range === "12m" ? year : "30 days"}</span>
          <div className={c.salesRow}>
            <span className={c.salesValue}>{formatRand(head)}</span>
            {note ? (
              <span className={`${c.tag} ${c.tagQuiet}`}>
                <span className={note.up ? c.arrowUp : c.arrowDown}>
                  <SMIcon name={note.up ? "arrow_upward" : "arrow_downward"} size={14} />
                </span>
                {note.text}
              </span>
            ) : null}
          </div>
        </div>
        <div className={c.chips}>
          <div role="group" aria-label="Time range" className={c.ranges}>
            {SALES_RANGES.map((r) => (
              <a key={r} href={r === "12m" ? base : `${base}?range=30d`} aria-current={r === range ? "true" : undefined} className={r === range ? `${c.range} ${c.rangeOn}` : c.range}>
                {r === "12m" ? "12 months" : "30 days"}
              </a>
            ))}
          </div>
        </div>
      </div>
      <MoneyChart s={s} d={drawChart(s, BOX)} id="cp-sales" label={`Store sales, ${formatRand(s.totalCents)} in total`} empty="No sales yet. Paid orders show here." />
    </section>
  );
}

function Weeks({ values, now }: { values: number[]; now: Date }) {
  const b = drawBars(values);
  const starts = weekStarts(now);
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(d);
  const first = values[0];
  const last = values.at(-1) ?? 0;
  const label = `Paid orders each week for 8 weeks, ${last > first ? "rising" : last < first ? "falling" : "from"} ${first} ${last === first ? "to" : "to"} ${last}`;
  return (
    <section className={`${c.chartCard} ${c.weeksCard}`}>
      <div className={c.chartText}>
        <span className={c.chartKick}>Paid orders per week</span>
        <span className={c.chartSub}>Last 8 weeks</span>
      </div>
      <svg viewBox="0 0 400 240" width="100%" role="img" aria-label={label} className={c.barSvg}>
        {b.ticks.map((t, i) => (
          <g key={t.y}>
            <line x1={b.left} x2={b.right} y1={t.y.toFixed(1)} y2={t.y.toFixed(1)} className={i === 4 ? c.barBase : c.barGrid} />
            <text x="32" y={(t.y + 4).toFixed(1)} textAnchor="end" className={c.barAxis}>
              {Math.round(t.value)}
            </text>
          </g>
        ))}
        {b.bars.map((bar, i) => (
          <g key={i}>
            <g className={c.barG}>
              <title>{`${fmt(starts[i])} · ${bar.value}`}</title>
              {bar.d ? <path d={bar.d} className={c.bar} /> : null}
              <rect x={bar.hitX.toFixed(1)} y="16" width={bar.slot.toFixed(1)} height="194" className={c.barHit} />
            </g>
            {i % 2 === 0 ? (
              <text x={bar.mid.toFixed(1)} y="232" textAnchor="middle" className={c.barAxis}>
                {fmt(starts[i])}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
    </section>
  );
}

function HistoryPanel({ items }: { items: HistoryItem[] }) {
  return (
    <section className={c.history}>
      <div className={c.historyHead}>
        <h2 className={c.cardH2}>History</h2>
        <span className={c.historyKick}>Newest first</span>
      </div>
      <ul className={c.hList}>
        {items.map((h, i) => (
          <li key={`${h.seq}-${i}`} className={i >= 3 ? `${c.hItem} ${c.hDeskOnly}` : c.hItem}>
            <span className={c.hIcon}>
              <SMIcon name={historyIcon(h.text)} />
            </span>
            <div className={c.hText}>
              <span className={c.hWhat}>{h.text.endsWith(".") ? h.text : `${h.text}.`}</span>
              <span className={c.hWhen}>{dayTime(h.at)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function ClientProfile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id: rawId } = await params;
  const parsed = storeIdSchema.safeParse(rawId);
  if (!parsed.success) notFound();
  const { viewer, who } = await requireStaff(`/crm/stores/${parsed.data}`);
  const sp = await searchParams;
  const range: Range = pick(sp.range) === "30d" ? "30d" : "12m";
  const now = new Date();
  const d = await loadClient(parsed.data, range, now);
  if (!d) notFound();
  const { store, sub, profile } = d;
  const storeTags = (await tagsByStore([store.id])).get(store.id) ?? [];
  await recordRead(who, { action: "profile.opened", storeId: store.id, item: store.name || `kgosi.shop/${store.slug}` });

  const base = `/crm/stores/${encodeURIComponent(store.id)}`;
  const name = store.name || `kgosi.shop/${store.slug}`;
  const initial = (Array.from(name.replace(/^Kgosi demo: /, ""))[0] ?? "").toUpperCase();
  const verdict = profile.health.verdict;
  const problems = profile.health.reasons.filter((r) => r.severity === "risk" || r.severity === "attention");
  const reasons = problems.length > 0 ? problems : profile.health.reasons.filter((r) => r.severity === "ok").slice(0, 3);
  const dialog = pick(sp.dialog);
  const ownerName = d.owner?.name?.trim() || d.owner?.email || "";
  const refundable =
    dialog === "credit" || dialog === "refund"
      ? await prisma.planPayment.findMany({ where: { storeId: store.id, paidAt: { gte: new Date(now.getTime() - REFUND_DAYS * DAY) } }, orderBy: { paidAt: "desc" }, take: 10, select: { number: true, plan: true, amountCents: true, paidAt: true } })
      : [];
  const done = pick(sp.done);
  const amount = Number(pick(sp.amount));
  const toast =
    pick(sp.sent) && pick(sp.to)
      ? { text: `Email sent to ${pick(sp.to).slice(0, 60)}`, link: true }
      : done === "credit" && Number.isSafeInteger(amount)
        ? { text: `${formatRand(amount)} credit given.`, link: false }
        : done === "refund" && Number.isSafeInteger(amount)
          ? { text: `${formatRand(amount)} refund recorded.${pick(sp.emailed) ? " The owner was emailed." : ""}`, link: false }
          : done === "note"
            ? { text: "Note saved.", link: false }
            : done === "reminder"
              ? { text: "Reminder sent to the owner", link: false }
            : null;

  // CI-emailed: "View email" opens the sent email in place, only if it is
  // this store's own.
  const sentId = pick(sp.sent).slice(0, 64);
  const sentEmail = toast?.link && storeIdSchema.safeParse(sentId).success ? await crmEmail(sentId, store.id) : null;

  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.stores, "Stores / Client profile")}>
      <span className={c.deskOnly}>
        <nav aria-label="Breadcrumb" className={c.crumb}>
          <a href={CRM_LINKS.stores}>Stores</a> <span aria-hidden="true">/</span> {name}
        </nav>
      </span>
      <span className={c.phoneOnly}>
        <a href={CRM_LINKS.stores} className={c.back}>
          <SMIcon name="chevron_left" />
          Stores
        </a>
      </span>
      <div className={c.pHead}>
        <div aria-hidden="true" className={c.pMark}>
          {initial}
        </div>
        <div className={c.pHeadText}>
          <div className={c.pTitleRow}>
            <h1 className={c.pTitle}>{name}</h1>
            <span className={c.deskOnly}>
              <VerdictTag verdict={verdict} />
            </span>
          </div>
          <div className={c.pFacts}>
            <VerdictTag verdict={verdict} />
            <span className={c.pAddress}>kgosi.shop/{store.slug}</span>
          </div>
          <div className={c.pFactsDesk}>
            <span className={c.pAddressDesk}>kgosi.shop/{store.slug}</span>
            <span>{sub ? `${getPlan(sub.plan).name} plan` : "No plan"}</span>
            <span>Joined {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(store.createdAt)}</span>
            {storeTags.map((t) => (
              <CrmTag key={t} tone="quiet" icon="sell">
                {tagLabel(t)}
              </CrmTag>
            ))}
          </div>
        </div>
        <div className={c.pActions}>
          <span className={c.deskOnly}>
            <a className={c.btn} href={`/${store.slug}`}>
              <SMIcon name="open_in_new" />
              Open store
            </a>
          </span>
          {d.owner ? (
            <a className={`${c.btn} ${c.btnMain}`} href={`${base}?dialog=email`}>
              <SMIcon name="mail" />
              Email owner
            </a>
          ) : null}
          <span className={c.phoneOnly}>
            <a className={c.btn} href={CRM_LINKS.support}>
              <SMIcon name="support_agent" />
              Support
            </a>
          </span>
        </div>
      </div>

      <section aria-label="Health" className={c.health}>
        <div className={c.healthSide}>
          <span className={`${c.healthKick} ${c.healthKickP}`}>Health: {verdict.toLowerCase()}</span>
          <span className={c.deskOnly}>
            <span className={c.healthKick}>Health</span>
          </span>
          <span className={c.healthWord}>{verdict}</span>
          <span className={c.healthLead}>{problems.length > 0 ? "Work through these in order. Each one clears by itself once it is fixed." : "Nothing needs you for this store right now."}</span>
        </div>
        <ol className={c.healthList}>
          {reasons.map((r, i) => (
            <li key={r.check} className={i >= 2 ? `${c.healthItem} ${c.healthMore}` : c.healthItem}>
              <span className={c.healthIcon}>
                <SMIcon name={REASON_ICON[r.check] ?? "error"} />
              </span>
              <span>{r.finding}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Totals" className={c.totals}>
        <div className={c.total}>
          <span className={c.totalKick}>Sales, all time</span>
          <span className={c.totalValue}>{formatRand(d.totals.sales)}</span>
        </div>
        <div className={c.total}>
          <span className={c.totalKick}>Paid orders</span>
          <span className={c.totalValue}>{d.totals.paidOrders}</span>
        </div>
        <div className={`${c.total} ${c.totalMore}`}>
          <span className={c.totalKick}>Products</span>
          <span className={c.totalValue}>{d.totals.products}</span>
        </div>
        <div className={`${c.total} ${c.totalMore}`}>
          <span className={c.totalKick}>Plan paid to Kgosi</span>
          <span className={c.totalValue}>{formatRand(d.totals.planPaid)}</span>
        </div>
      </section>

      <span className={c.deskOnly}>
        <div className={c.charts}>
          <Sales d={d} base={base} range={range} />
          <Weeks values={d.weeks} now={now} />
        </div>
      </span>

      <div className={c.cols}>
        <div className={`${c.col} ${c.colWide}`}>
          {sub ? (
            <section className={d.planCovered ? `${c.card} ${c.cardPlan} ${c.cardPlanCf}` : `${c.card} ${c.cardPlan}`}>
              <div className={c.cardHead}>
                <h2 className={c.cardH2}>Plan</h2>
                {d.planCovered ? null : (
                  <span className={c.deskOnly}>
                    <a href={`${base}/billing`} className={c.allLink}>
                      All payments
                    </a>
                  </span>
                )}
              </div>
              <dl className={c.dl}>
                {d.planRows.map((r) => (
                  <div key={r.label} className={r.phone ? c.dlItem : `${c.dlItem} ${c.dlHideP}`}>
                    <dt className={c.dt}>{r.label}</dt>
                    <dd className={c.dd}>
                      {r.label === "Plan" && !d.planCovered ? (
                        <>
                          <span className={c.deskOnly}>{r.value}</span>
                          <span className={c.phoneOnly}>{r.value.replace(/ a month$/, "")}</span>
                        </>
                      ) : (
                        r.value
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className={d.planCovered ? `${c.planBtns} ${c.planBtnsAll}` : c.planBtns}>
                {d.planCovered ? (
                  <a className={`${c.btn} ${c.btnMain}`} href={`${base}?dialog=remind`}>
                    <SMIcon name="mail" />
                    Send payment reminder
                  </a>
                ) : null}
                <a className={c.btn} href={`${base}?dialog=credit`}>
                  <SMIcon name="redeem" />
                  Give credit
                </a>
                <a className={c.btn} href={`${base}?dialog=refund`}>
                  <SMIcon name="undo" />
                  Refund a charge
                </a>
                {d.planCovered ? null : (
                  <a className={c.btn} href={`${base}/manage`}>
                    <SMIcon name="swap_horiz" />
                    Change plan
                  </a>
                )}
              </div>
              {pick(sp.error) === "reminder" ? <p className={c.fieldError}>The reminder wasn&apos;t sent. Try again in a minute.</p> : null}
            </section>
          ) : null}
          <HistoryPanel items={profile.history.items} />
        </div>
        <div className={`${c.col} ${c.colNarrow}`}>
          <section className={`${c.card} ${c.cardStage} ${c.deskPanel}`}>
            <h2 className={c.cardH2}>Stage</h2>
            <div className={c.stageRow}>
              {STAGES.map((s, i) => {
                const at = STAGES.indexOf(d.stage);
                return (
                  <div key={s} className={c.stage}>
                    <div className={i <= at ? `${c.stageBar} ${c.stageBarOn}` : c.stageBar} />
                    <span className={i === at ? `${c.stageWord} ${c.stageWordOn}` : c.stageWord}>{s}</span>
                  </div>
                );
              })}
            </div>
          </section>
          <section className={`${c.card} ${c.deskPanel}`}>
            <h2 className={c.cardH2}>Owner</h2>
            <dl className={c.dl}>
              <div className={c.dlItem}>
                <dt className={c.dt}>Name</dt>
                <dd className={c.dd}>{ownerName || "No owner yet"}</dd>
              </div>
              <div className={c.dlItem}>
                <dt className={c.dt}>Signed in</dt>
                <dd className={c.dd}>{profile.ownerLastActiveAt ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(profile.ownerLastActiveAt) : "Not on record"}</dd>
              </div>
              <div className={c.dlItem}>
                <dt className={c.dt}>Email</dt>
                <dd className={c.dd}>{d.owner?.email ?? store.pendingOwnerEmail ?? "Not given"}</dd>
              </div>
              <div className={c.dlItem}>
                <dt className={c.dt}>Phone</dt>
                <dd className={c.dd}>{store.contactPhone || "Not given"}</dd>
              </div>
            </dl>
          </section>
          <section className={`${c.card} ${c.cardTasks} ${c.deskPanel}`}>
            <div className={c.cardHead}>
              <h2 className={c.cardH2}>Tasks</h2>
            </div>
            <p className={c.empty}>No tasks yet.</p>
          </section>
          <section className={`${c.card} ${c.deskPanel}`}>
            <h2 className={c.cardH2}>Notes</h2>
            <ActionForm action={addNoteAction} className={c.dialogForm}>
              <input type="hidden" name="storeId" value={store.id} />
              <label className={c.noteLabel}>
                Add a note
                <textarea name="note" rows={3} placeholder="Only Kgosi staff see notes." maxLength={NOTE_MAX} required className={c.noteBox} />
              </label>
              {pick(sp.error) === "note" ? <p className={c.fieldError}>Make this shorter.</p> : null}
              <button type="submit" className={`${c.btn} ${c.btnSelf}`}>
                Save note
              </button>
            </ActionForm>
            {d.notes.map((n) => (
              <div key={n.id} className={c.note}>
                {n.body}
                <div className={c.noteBy}>
                  {n.authorName} · {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(n.createdAt)}
                </div>
              </div>
            ))}
          </section>
        </div>
      </div>

      {dialog === "email" && d.owner ? (
        <EmailOwnerForm storeId={store.id} to={`${ownerName.split(/\s+/)[0]} · owner of ${name}`} closeHref={base} subjectMax={SUBJECT_MAX} messageMax={MESSAGE_MAX} />
      ) : null}
      {(dialog === "credit" || dialog === "refund") && sub ? (
        <CreditForm
          storeId={store.id}
          closeHref={base}
          start={dialog === "refund" && refundable.length > 0 ? "refund" : "credit"}
          monthAmount={formatRand(getPlan(sub.plan).priceCents)}
          payments={refundable.map((p) => ({ number: String(p.number), label: `${planDocNumbers(p.number).invoice} · ${formatRand(p.amountCents)} · ${longDay(p.paidAt)}`, amount: formatRand(p.amountCents) }))}
        />
      ) : null}
      {dialog === "remind" && d.canRemind && sub?.chargeFailedAt ? (
        <RemindDialog
          storeId={store.id}
          closeHref={base}
          email={reminderEmail({ plan: sub.plan, amountCents: sub.amountCents, chargeFailedAt: sub.chargeFailedAt }, store, ownerName)}
        />
      ) : null}
      {toast ? (
        <Toast>
          {toast.text}
          {sentEmail ? (
            <PreviewLabel emailId={sentEmail.id} className={c.toastLink}>
              View email
            </PreviewLabel>
          ) : null}
        </Toast>
      ) : null}
      {sentEmail ? (
        <>
          <PreviewNone />
          <EmailPreview email={{ ...sentEmail.preview, fullHref: null }} />
        </>
      ) : null}
    </AppFrame>
  );
}

/** CF-remind: the plan-failed email, shown before it goes to the owner again.
 *  The box shows the email's own words (EM-plan-failed). */
function RemindDialog({ storeId, closeHref, email }: { storeId: string; closeHref: string; email: { subject: string; text: string } }) {
  const parts = email.text.split(/\n\n+/);
  const body = parts.slice(2, -1).map((p) => p.replace(/: https?:\/\/\S+$/, ""));
  return (
    <div className={c.scrim}>
      <div role="dialog" aria-modal="true" aria-label="Send this reminder?" className={c.dialog}>
        <div className={c.dialogHead}>
          <h2 className={c.dialogH2}>Send this reminder?</h2>
          <a href={closeHref} aria-label="Close" className={c.close}>
            <SMIcon name="close" />
          </a>
        </div>
        <div className={c.remindBox}>
          <div className={c.remindMeta}>To: the store owner · Subject: {email.subject}</div>
          {body.map((p, i) => (
            <p key={i} className={c.remindPara}>
              {p}
            </p>
          ))}
        </div>
        <ActionForm action={sendReminderAction} className={c.dialogBtns}>
          <input type="hidden" name="storeId" value={storeId} />
          <button type="submit" className={`${c.btn} ${c.btnMain}`}>
            <SMIcon name="send" />
            Send to owner
          </button>
          <a href={closeHref} className={c.btn}>
            Cancel
          </a>
        </ActionForm>
      </div>
    </div>
  );
}
