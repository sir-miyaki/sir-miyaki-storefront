// The body of a store's track your order page (GR-track, ST-track, BT-track,
// BK-track): the heading, the order's four steps, and a card with what's in
// the order and where it goes. Server component; the words come from
// lib/shop/track-view.ts.
import type { TrackView } from "@/lib/shop/track-view";
import s from "./TrackOrder.module.css";

const SR_STATE = { done: " (done)", next: " (next)", later: " (to come)" } as const;

export function TrackOrderPage({ view, backHref, contactHref }: { view: TrackView; backHref: string; contactHref: string | null }) {
  return (
    <>
      <section className={s.mast}>
        <span className={s.kick}>{view.kicker}</span>
        <h1 className={s.disp}>{view.heading}</h1>
        <p className={s.body}>{view.body}</p>
      </section>
      <section className={s.grid}>
        <ol aria-label="Order progress" className={s.steps}>
          {view.steps.map((step, i) => (
            <li key={step.label} className={s.step}>
              {i < view.steps.length - 1 ? <span aria-hidden="true" className={s.rail} /> : null}
              <span aria-hidden="true" className={`${s.dot}${step.state === "done" ? ` ${s.dotDone}` : ""}`} />
              <div className={s.stepText}>
                <span className={s.stepName}>
                  {step.label}
                  <span className={s.sr}>{SR_STATE[step.state]}</span>
                </span>
                {step.when || step.tracking ? (
                  <span className={s.when}>
                    {step.when}
                    {step.tracking ? <span className={s.pr}>{step.tracking}</span> : null}
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
        <div className={s.card}>
          <span className={s.label}>In this order</span>
          {view.items.map((item, i) => (
            <div key={i} className={s.item}>
              <span className={s.nm}>{item.label}</span>
              <span className={s.pr}>{item.amount}</span>
            </div>
          ))}
          <div className={s.where}>
            <span className={s.label}>{view.where.label}</span>
            <span className={s.whereLine}>{view.where.text}</span>
          </div>
          <a href={backHref} className={s.back}>
            Back to your orders
          </a>
          {contactHref ? (
            <a href={contactHref} className={s.contact}>
              Something wrong? Contact the store
            </a>
          ) : null}
        </div>
      </section>
    </>
  );
}
