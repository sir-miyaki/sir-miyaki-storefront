// The owner's Overview on a first visit, its parts drawn as the designs do:
// the welcome note (OB-welcome), the to-do list and the store so far
// (OO-first, OO-first-3), and the quick tour's card (OB-tour1 to OB-tour3).
// The tour is plain links (?tour=1 to 3), so it works before the page's
// scripts run; each stop rings the part it points at.
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles as o } from "@/components/owner/OwnerPage";
import { TOTAL_STEPS, TOUR, currentStep, type TodoStep } from "@/lib/dashboard/overview";
import styles from "./Overview.module.css";

export function WelcomeNote({ address, tourHref, closeHref, metal, centre }: { address: string; tourHref: string; closeHref: string; metal: string; centre: string }) {
  return (
    <section aria-label="Your store is ready" className={styles.welcome}>
      <KgosiSeal className={styles.welcomeSeal} metal={metal} centre={centre} uniqueIds />
      <span className={styles.welcomeText}>
        <b>Your store is ready.</b> Shoppers can see it at <span className={styles.mono}>{address}</span>.
      </span>
      <span className={styles.welcomeActions}>
        <a className={`${o.btn} ${o.btnMain}`} href={tourHref}>
          Show me around
        </a>
        <a className={`${o.btn} ${o.btnQuiet}`} href={closeHref}>
          Not now
        </a>
      </span>
    </section>
  );
}

export function TourButton({ href }: { href: string }) {
  return (
    <a className={`${o.btn} ${o.btnQuiet}`} href={href}>
      <SMIcon name="tour" />
      Take the quick tour
    </a>
  );
}

export function TodoList({ steps, ring }: { steps: TodoStep[]; ring: boolean }) {
  const done = steps.filter((s) => s.done).length;
  const now = currentStep(steps);
  return (
    <section className={ring ? `${o.panel} ${styles.ring}` : o.panel} aria-labelledby="todo-h">
      <div className={styles.todoHead}>
        <h2 id="todo-h" className={o.h2}>
          Get your store ready
        </h2>
        <span className={styles.count}>
          {done} of {TOTAL_STEPS} done
        </span>
      </div>
      <div role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={TOTAL_STEPS} aria-label={`${done} of ${TOTAL_STEPS} steps done`} className={styles.bar}>
        <div className={styles.barFill} style={{ width: `${(done / TOTAL_STEPS) * 100}%` }} />
      </div>
      <ul className={styles.steps}>
        {steps.map((s, i) => {
          const isNow = i === now;
          const icon = s.done ? "check_circle" : isNow ? "radio_button_checked" : "radio_button_unchecked";
          const label = s.done ? `${styles.stepLabel} ${styles.stepDone}` : isNow ? `${styles.stepLabel} ${styles.stepNow}` : styles.stepLabel;
          return (
            <li key={s.label} className={styles.step}>
              <SMIcon name={icon} fill={s.done} color={s.done || isNow ? "var(--frame-primary)" : "#3A4740"} />
              <span className={label}>{s.label}</span>
              {!s.done && s.href ? (
                <a className={`${o.btn} ${isNow ? o.btnMain : o.btnQuiet}`} href={s.href}>
                  {isNow ? "Start" : "Open"}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export interface SoFarRow {
  label: string;
  icon: "receipt_long" | "group" | "visibility";
  /** The list's page, or none while it has no page yet. */
  href: string | null;
}

export function StoreSoFar({ rows, ring }: { rows: SoFarRow[]; ring: boolean }) {
  return (
    <section className={ring ? `${o.panel} ${styles.ring}` : o.panel} aria-labelledby="sofar-h">
      <div className={o.panelHead}>
        <h2 id="sofar-h" className={o.h2}>
          Your store so far
        </h2>
        <p className={o.panelLead}>Sales, orders and visits show here after your first order.</p>
      </div>
      <ul className={styles.rows}>
        {rows.map((r) => (
          <li key={r.label} className={styles.row}>
            <SMIcon name={r.icon} color="var(--frame-primary)" />
            <span className={styles.rowLabel}>{r.label}</span>
            <span className={styles.rowValue}>None yet</span>
            {r.href ? (
              <a className={styles.rowLink} href={r.href} aria-label={`Open ${r.label}`}>
                <SMIcon name="chevron_right" />
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TourCard({ stop, hrefFor, closeHref }: { stop: number; hrefFor: (n: number) => string; closeHref: string }) {
  const here = TOUR[stop - 1];
  const last = stop === TOUR.length;
  return (
    // Each stop's link ends in #tour, so the card takes focus when the stop opens.
    <div id="tour" tabIndex={-1} role="dialog" aria-label={`Quick tour, stop ${stop} of ${TOUR.length}`} className={styles.tour}>
      <div className={styles.tourHead}>
        <span className={o.kick}>
          Quick tour · {stop} of {TOUR.length}
        </span>
        <a className={styles.tourSkip} href={closeHref}>
          Skip tour
        </a>
      </div>
      <span className={styles.tourTitle}>{here.title}</span>
      <span className={styles.tourBody}>{here.body}</span>
      <ol className={styles.tourStops}>
        {TOUR.map((t, i) => {
          const n = i + 1;
          const icon = n < stop ? "check_circle" : n === stop ? "radio_button_checked" : "radio_button_unchecked";
          return (
            <li key={t.title} className={n === stop ? `${styles.tourStop} ${styles.tourStopNow}` : styles.tourStop}>
              <SMIcon name={icon} size={18} color="var(--frame-primary)" />
              {t.title}
            </li>
          );
        })}
      </ol>
      <div className={styles.tourFoot}>
        {stop > 1 ? (
          <a className={`${o.btn} ${o.btnQuiet}`} href={hrefFor(stop - 1)}>
            Back
          </a>
        ) : null}
        <a className={`${o.btn} ${o.btnMain}`} href={last ? closeHref : hrefFor(stop + 1)}>
          {last ? "Done" : "Next"}
        </a>
      </div>
    </div>
  );
}
