// /dashboard/<slug>/orders/returns/<id>/refund (owner only): OR-refund, the
// refund's choices, and OR-refund-failed (?failed=1, once a try was refused).
// Second canvas, phone and computer. The refund goes back through the
// store's own PayFast or Paystack (lib/shop/refund.ts); any answer but an
// accepted refund shows here as OR-refund-failed with nothing marked
// refunded. ORDER_CANCEL=off shuts it (refundsOpen()): the page answers 404.
// Undrawn, left out: OR-refund's "Hat received 21 Dec" tag (no step records
// when an item comes back). The failure line for answers other than "too old"
// is the drawn first sentence alone (the drawn one quotes PayFast's reason).
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import { firstName } from "@/lib/email/owner-emails";
import { formatRand } from "@/lib/plans";
import { providerName } from "@/lib/shop/order-emails";
import { refundsOpen } from "@/lib/shop/refund";
import { unknownLine, UNKNOWN_TAG, UNKNOWN_TITLE } from "@/lib/shop/refund-words";
import { failedLine, lineLabel, REFUND_NOTE_MAX, restockLine } from "@/lib/shop/return-words";
import { canMarkUnclear, openReturnAttempt, refundAmount, returnUnclear, storeReturn, TOO_LONG } from "@/lib/shop/returns";
import { refundReturnAction, refundedByOwnerAction, retryRefundAction } from "../../actions";
import { ownerReturnFrame, returnPath } from "../../owner-frame";
import s from "../../Returns.module.css";

export const metadata: Metadata = { title: "Refund · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function RefundPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!refundsOpen()) notFound();
  const { slug, id } = await params;
  const q = (await searchParams) ?? {};
  const { store, frame } = await ownerReturnFrame(slug, `${returnPath(slug, id)}/refund`);
  const r = await storeReturn(store.id, id);
  if (!r) notFound();
  const here = returnPath(store.slug, r.id);
  // refunding with an unclear answer: neither refunded nor refused (below).
  const now = new Date();
  const unclear = await returnUnclear(store.id, r, now);
  // Paystack's button only once a check came back unclear.
  const canMark = !unclear || canMarkUnclear(r.order.paymentProvider, await openReturnAttempt(store.id, r.id, now));
  if (r.status !== "approved" && !unclear) redirect(here);
  const first = firstName(r.order.name, "the shopper").slice(0, 60);
  const provider = providerName(r.order.paymentProvider);
  const back = (
    <a className={s.back} href={here}>
      <SMIcon name="arrow_back" />
      {first}’s return
    </a>
  );
  const kick = <span className={s.kick}>Return · order {r.order.reference}</span>;

  if (unclear || (q.failed === "1" && r.refundFailedAt)) {
    return (
      <AppFrame {...frame}>
        {back}
        <div className={`${s.status} ${s.statusBad}`} role="status">
          <SMIcon name="error" color="#8C2F23" />
          <span>{unclear ? unknownLine(provider) : failedLine(provider, r.refundError)}</span>
        </div>
        <div className={s.head}>
          {kick}
          <h1 className={s.title}>{unclear ? UNKNOWN_TITLE : "Refund not sent"}</h1>
          <div className={s.tags}>
            <span className={`${s.tag} ${s.tagBad}`}>
              <SMIcon name="error" size={14} />
              {unclear ? UNKNOWN_TAG : "Not refunded"}
            </span>
          </div>
        </div>
        <section className={s.panel} aria-labelledby="can-h">
          <div className={s.panelHead}>
            <h2 id="can-h" className={s.h2}>
              What you can do
            </h2>
          </div>
          <div className={s.body}>
            <p className={s.note}>
              Try again in a few minutes. If it fails again, refund {first} from your own {provider} account, then mark it here so your records and {first}’s email match.
            </p>
            <div className={s.buttons}>
              <ActionForm action={retryRefundAction.bind(null, store.slug, r.id)}>
                <button type="submit" className={`${s.btn} ${s.solid}`}>
                  <SMIcon name="refresh" />
                  Try again
                </button>
              </ActionForm>
              {canMark ? (
                <ActionForm action={refundedByOwnerAction.bind(null, store.slug, r.id)}>
                  <button type="submit" className={`${s.btn} ${s.quiet}`}>
                    I refunded in {provider}
                  </button>
                </ActionForm>
              ) : null}
            </div>
          </div>
        </section>
      </AppFrame>
    );
  }

  const without = refundAmount(r.askedCents, r.order.deliveryCents, false, r.order.totalCents);
  const withDel = refundAmount(r.askedCents, r.order.deliveryCents, true, r.order.totalCents);
  const amount = (cents: number) => formatRand(cents);
  const both = (fn: (c: number) => string) => (
    <>
      <span className={s.noDel}>{fn(without)}</span>
      <span className={s.withDel}>{fn(withDel)}</span>
    </>
  );
  const longNote = q.e === "long";
  return (
    <AppFrame {...frame}>
      {back}
      <div className={s.head}>
        {kick}
        <h1 className={s.title}>Refund {amount(without)}</h1>
      </div>
      <section className={s.panel} aria-labelledby="refund-h">
        <div className={s.panelHead}>
          <h2 id="refund-h" className={s.h2}>
            Refund {first}
          </h2>
        </div>
        <ActionForm action={refundReturnAction.bind(null, store.slug, r.id)} className={`${s.body} ${s.refundForm}`}>
          <ul className={s.items}>
            {r.lines.map((l) => (
              <li key={l.id} className={s.item}>
                <span>{lineLabel(l)}</span>
                <span className={s.money}>{formatRand(l.unitCents * l.qty)}</span>
              </li>
            ))}
          </ul>
          {r.order.deliveryCents > 0 ? (
            <label className={s.tick}>
              <input type="checkbox" name="delivery" />
              <span className={s.box} aria-hidden="true">
                <SMIcon name="check" size={16} />
              </span>
              <span>Also refund delivery ({formatRand(r.order.deliveryCents)})</span>
            </label>
          ) : null}
          <label className={s.tick}>
            <input type="checkbox" name="restock" defaultChecked />
            <span className={s.box} aria-hidden="true">
              <SMIcon name="check" size={16} />
            </span>
            <span>{restockLine(r.lines)}</span>
          </label>
          <label className={s.field}>
            <span className={s.fieldKick}>Message to {first} (optional)</span>
            <input
              type="text"
              name="note"
              className={s.input}
              maxLength={REFUND_NOTE_MAX}
              aria-invalid={longNote ? true : undefined}
              aria-describedby={longNote ? "note-err" : undefined}
            />
            {longNote ? (
              <span id="note-err" role="alert" className={s.err}>
                {TOO_LONG}
              </span>
            ) : null}
          </label>
          <div className={s.totalRow}>
            <span>Refund total</span>
            <span className={s.money}>{both(amount)}</span>
          </div>
          <p className={s.note}>
            Kgosi asks {provider} to send {both(amount)} back to the card or account {first} paid with. {provider}’s own refund times apply. {first} gets an email with the amount.
          </p>
          <div className={s.buttons}>
            <button type="submit" className={`${s.btn} ${s.solid}`}>
              <SMIcon name="currency_exchange" />
              Refund {both(amount)} through {provider}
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
