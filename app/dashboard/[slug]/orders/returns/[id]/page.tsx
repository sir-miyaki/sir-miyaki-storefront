// /dashboard/<slug>/orders/returns/<id> (owner only), by the request's state:
//  - waiting: OR-return, what the shopper says and wants back, with Approve
//    the return and Decline;
//  - refunded: OR-refunded (with its success line straight after, ?done=1);
//  - declined: OR-declined (the same, after Send and decline).
// Second canvas, phone and computer. Undrawn, a plain stand-in: an approved
// request still waiting for its item or refund (OR-return's top part with an
// Approved tag; its Refund button shows only while refunds are open).
// "Refund now" shows only while refunds are open (lib/shop/refund.ts): no
// refund call exists, so choosing it couldn't be kept.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { formatRand } from "@/lib/plans";
import { providerName, shortName } from "@/lib/shop/order-emails";
import { refundsOpen } from "@/lib/shop/refund";
import { dayTime, lineLabel, reasonLabel, theThing, thingCount, thingTitle, itemsWord } from "@/lib/shop/return-words";
import { storeReturn } from "@/lib/shop/returns";
import { firstName } from "@/lib/email/owner-emails";
import { approveReturnAction } from "../actions";
import { ownerReturnFrame, returnPath, returnsPath } from "../owner-frame";
import s from "../Returns.module.css";

export const metadata: Metadata = { title: "Return · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Shut with refunds (refundsOpen()): an approved return promises a refund.
  if (!refundsOpen()) notFound();
  const { slug, id } = await params;
  const done = (await searchParams)?.done === "1";
  const { store, frame } = await ownerReturnFrame(slug, returnPath(slug, id));
  const r = await storeReturn(store.id, id);
  if (!r) notFound();
  const list = returnsPath(store.slug);
  const here = returnPath(store.slug, r.id);
  const first = firstName(r.order.name, "The shopper").slice(0, 60);
  const who = shortName(r.order.name);
  const kick = `Return · order ${r.order.reference}`;
  const provider = providerName(r.order.paymentProvider);

  if (r.status === "declined") {
    return (
      <AppFrame {...frame}>
        <a className={s.back} href={list}>
          <SMIcon name="arrow_back" />
          Returns
        </a>
        {done ? (
          <div className={s.status} role="status">
            <SMIcon name="check_circle" color="var(--frame-primary)" />
            <span>Return declined. We emailed {first} your message.</span>
          </div>
        ) : null}
        <div className={s.head}>
          <span className={s.kick}>{kick}</span>
          <h1 className={s.title}>Declined</h1>
          <div className={s.tags}>
            <span className={s.tag}>
              <SMIcon name="block" size={14} />
              Declined
            </span>
          </div>
        </div>
        <section className={s.panel} aria-labelledby="said-h">
          <div className={s.panelHead}>
            <h2 id="said-h" className={s.h2}>
              Your message
            </h2>
          </div>
          <p className={s.said}>{r.declineMessage}</p>
        </section>
        <div className={s.buttons}>
          <a className={`${s.btn} ${s.quiet}`} href={list}>
            Back to returns
          </a>
        </div>
      </AppFrame>
    );
  }

  if (r.status === "refunded") {
    const refund = formatRand(r.refundCents ?? 0);
    const steps: Array<{ title: string; when: Date | null }> = [
      { title: `${first} asked`, when: r.createdAt },
      { title: "You approved the return", when: r.approvedAt },
      ...(r.restockedAt ? [{ title: `${thingTitle(r.lines)} back in stock`, when: r.restockedAt }] : []),
      { title: `${refund} refunded through ${provider}`, when: r.refundedAt },
    ];
    return (
      <AppFrame {...frame}>
        <a className={s.back} href={list}>
          <SMIcon name="arrow_back" />
          Returns
        </a>
        {done ? (
          <div className={s.status} role="status">
            <SMIcon name="check_circle" color="var(--frame-primary)" />
            <span>
              Refund of {refund} sent to {provider}. We emailed {first} to say it’s on its way.
            </span>
          </div>
        ) : null}
        <div className={s.head}>
          <span className={s.kick}>{kick}</span>
          <h1 className={s.title}>Refunded</h1>
          <div className={s.tags}>
            <span className={`${s.tag} ${s.tagSolid}`}>
              <SMIcon name="check" size={14} />
              Refunded
            </span>
          </div>
        </div>
        <section className={s.panel} aria-labelledby="happened-h">
          <div className={s.panelHead}>
            <h2 id="happened-h" className={s.h2}>
              What happened
            </h2>
          </div>
          <ol className={s.timeline}>
            {steps.map((st) => (
              <li key={st.title}>
                <SMIcon name="check_circle" color="var(--frame-primary)" />
                <span className={s.stepText}>
                  <span className={s.stepTitle}>{st.title}</span>
                  {st.when ? <span className={s.stepWhen}>{dayTime(st.when)}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </section>
        <div className={s.buttons}>
          <a className={`${s.btn} ${s.quiet}`} href={list}>
            Back to returns
          </a>
          <a className={`${s.btn} ${s.quiet}`} href={`/dashboard/${store.slug}/orders/${encodeURIComponent(r.order.reference)}`}>
            Open the order
          </a>
        </div>
      </AppFrame>
    );
  }

  const waiting = r.status === "waiting";
  const thing = theThing(r.lines);
  const open = refundsOpen();
  return (
    <AppFrame {...frame}>
      <a className={s.back} href={list}>
        <SMIcon name="arrow_back" />
        Returns
      </a>
      <div className={s.head}>
        <span className={s.kick}>{kick}</span>
        <h1 className={s.title}>
          {who} wants to return {itemsWord(thingCount(r.lines))}
        </h1>
        <div className={s.tags}>
          {waiting ? (
            <span className={`${s.tag} ${s.tagWait}`}>
              <SMIcon name="schedule" size={14} />
              Waiting for you
            </span>
          ) : (
            <span className={s.tag}>
              <SMIcon name="check" size={14} />
              Approved
            </span>
          )}
        </div>
      </div>
      <div className={s.grid}>
        <section className={s.panel} aria-labelledby="says-h">
          <div className={s.panelHead}>
            <h2 id="says-h" className={s.h2}>
              What {first} says
            </h2>
          </div>
          <div className={s.body}>
            {r.message ? <blockquote className={s.quote}>{r.message}</blockquote> : null}
            <p className={s.note}>
              Asked {dayTime(r.createdAt)} · Reason picked: {reasonLabel(r.reason)}
            </p>
          </div>
        </section>
        <section className={s.panel} aria-labelledby="back-h">
          <div className={s.panelHead}>
            {/* Drawn "What she wants to send back": the shopper's name, since a name never tells us how someone is addressed. */}
            <h2 id="back-h" className={s.h2}>
              What {first} wants to send back
            </h2>
          </div>
          <ul className={s.items}>
            {r.lines.map((l) => (
              <li key={l.id} className={s.item}>
                <span>{lineLabel(l)}</span>
                <span className={s.money}>{formatRand(l.unitCents * l.qty)}</span>
              </li>
            ))}
            <li className={s.itemTotal}>
              <span>Asked back</span>
              <span className={s.money}>{formatRand(r.askedCents)}</span>
            </li>
          </ul>
          {r.order.deliveryCents > 0 ? <p className={s.note}>Delivery ({formatRand(r.order.deliveryCents)}) isn’t part of the request.</p> : null}
        </section>
      </div>
      {waiting ? (
        <section className={s.panel} aria-labelledby="do-h">
          <div className={s.panelHead}>
            <h2 id="do-h" className={s.h2}>
              What would you like to do?
            </h2>
          </div>
          <ActionForm action={approveReturnAction.bind(null, store.slug, r.id)} className={s.choiceList}>
            <label className={s.choice}>
              <input type="radio" name="when" value="back" defaultChecked />
              <span className={s.ring} aria-hidden="true" />
              <span className={s.choiceText}>
                Refund when {thing} comes back
                <span className={s.choiceSub}>{first} gets your returns address by email. You refund once it arrives.</span>
              </span>
            </label>
            {open ? (
              <label className={s.choice}>
                <input type="radio" name="when" value="now" />
                <span className={s.ring} aria-hidden="true" />
                <span className={s.choiceText}>
                  Refund now
                  <span className={s.choiceSub}>{first} keeps {thing} or sends it back later. Good for low-cost items.</span>
                </span>
              </label>
            ) : null}
            <div className={s.buttons}>
              <button type="submit" className={`${s.btn} ${s.solid}`}>
                <SMIcon name="check" />
                Approve the return
              </button>
              <a className={`${s.btn} ${s.quiet}`} href={`${here}/decline`}>
                Decline
              </a>
            </div>
          </ActionForm>
        </section>
      ) : open ? (
        <div className={s.buttons}>
          <a className={`${s.btn} ${s.solid}`} href={`${here}/refund${r.refundFailedAt ? "?failed=1" : ""}`}>
            <SMIcon name="currency_exchange" />
            Refund {formatRand(r.askedCents)}
          </a>
        </div>
      ) : null}
    </AppFrame>
  );
}
