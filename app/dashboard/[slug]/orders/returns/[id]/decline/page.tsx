// /dashboard/<slug>/orders/returns/<id>/decline (owner only): OR-decline,
// a reason and the message the shopper gets (second canvas, phone and
// computer). Only a request still waiting; any other goes back to its page.
// Undrawn stand-ins: the error lines under the message ("Write a message.",
// and the approved "Make this shorter.").
import { refundsOpen } from "@/lib/shop/refunds-open";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { firstName } from "@/lib/email/owner-emails";
import { DECLINE_MESSAGE_MAX, declineReasons } from "@/lib/shop/return-words";
import { RETURN_ERRORS, storeReturn, TOO_LONG } from "@/lib/shop/returns";
import { declineReturnAction } from "../../actions";
import { ownerReturnFrame, returnPath } from "../../owner-frame";
import s from "../../Returns.module.css";

export const metadata: Metadata = { title: "Decline the return · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DeclinePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Shut with refunds (refundsOpen()): an approved return promises a refund.
  if (!refundsOpen()) notFound();
  const { slug, id } = await params;
  const e = (await searchParams)?.e;
  const { store, frame } = await ownerReturnFrame(slug, `${returnPath(slug, id)}/decline`);
  const r = await storeReturn(store.id, id);
  if (!r) notFound();
  const here = returnPath(store.slug, r.id);
  if (r.status !== "waiting") redirect(here);
  const first = firstName(r.order.name, "the shopper").slice(0, 60);
  const reasons = declineReasons(Math.max(1, r.storeId === store.id ? store.returnsDays : 14));
  const error = e === "long" ? TOO_LONG : e === "message" ? RETURN_ERRORS.declineMessage : null;
  return (
    <AppFrame {...frame}>
      <a className={s.back} href={here}>
        <SMIcon name="arrow_back" />
        {first}’s return
      </a>
      <div className={s.head}>
        <span className={s.kick}>Return · order {r.order.reference}</span>
        <h1 className={s.title}>Decline the return</h1>
      </div>
      <section className={s.panel} aria-labelledby="why-h">
        <div className={s.panelHead}>
          <h2 id="why-h" className={s.h2}>
            Tell {first} why
          </h2>
        </div>
        <ActionForm action={declineReturnAction.bind(null, store.slug, r.id)} className={s.choiceList}>
          <div role="radiogroup" aria-labelledby="why-h" className={s.choiceList}>
            {reasons.map(([code, label]) => (
              <label key={code} className={s.choice}>
                <input type="radio" name="reason" value={code} defaultChecked={code === "other"} />
                <span className={s.ring} aria-hidden="true" />
                <span className={s.choiceText}>{label}</span>
              </label>
            ))}
          </div>
          <label className={s.field}>
            <span className={s.fieldKick}>Message to {first}</span>
            <textarea
              name="message"
              className={s.input}
              rows={2}
              maxLength={DECLINE_MESSAGE_MAX}
              required
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "decline-err" : undefined}
            />
            {/* Drawn "in her email and her account": "their", since a name never tells us how someone is addressed. */}
            <span className={s.fieldNote}>{first} sees this in their email and their account.</span>
            {error ? (
              <span id="decline-err" role="alert" className={s.err}>
                {error}
              </span>
            ) : null}
          </label>
          <div className={s.buttons}>
            <button type="submit" className={`${s.btn} ${s.danger}`}>
              Send and decline
            </button>
            <a className={`${s.btn} ${s.quiet}`} href={here}>
              Cancel
            </a>
          </div>
        </ActionForm>
      </section>
    </AppFrame>
  );
}
