// /<store>/account/returns/new?order=<ref>: GR-return-new (canvas 2, 1440 and
// 390), opened from GN-order-detail's "Return or report a problem". Only the
// signed-in shopper's own paid order in this store; anyone else's is a 404.
// An order that already has a request opens GR-return-sent instead.
// Undrawn, plain stand-ins: "placed <day>" when the order isn't delivered
// yet, the error lines, and the reasons past the two drawn ones.
import type { Metadata } from "next";
import Link from "next/link";
import { refundsOpen } from "@/lib/shop/refunds-open";
import { notFound, redirect } from "next/navigation";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { ActionForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/account/Account.module.css";
import r from "@/components/storefront/account/Returns.module.css";
import { formatRand } from "@/lib/plans";
import { isGroceryKind } from "@/lib/shop/grocery";
import { providerName } from "@/lib/shop/order-emails";
import { orderDetailPath } from "@/lib/shop/order-history-words";
import { formLineLabel, RETURN_MESSAGE_MAX, RETURN_REASONS, shortDay } from "@/lib/shop/return-words";
import { RETURN_ERRORS, returnableOrder, TOO_LONG } from "@/lib/shop/returns";
import { returnNewPath, returnSentPath } from "@/lib/shop/shopper-paths";
import { accountPage } from "../../account-page";
import { sendReturnAction } from "../actions";

export const metadata: Metadata = { title: "Return or report a problem", robots: { index: false } };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 40) : "");

export default async function ReturnNewPage({ params, searchParams }: { params: Promise<{ store: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Shut with refunds (refundsOpen()): an approved return promises a refund.
  if (!refundsOpen()) notFound();
  const { store: slug } = await params;
  const q = await searchParams;
  const reference = one(q.order);
  const page = await accountPage(slug, (s) => returnNewPath(s, reference));
  if (!page) return null;
  const { store, shopper, shell } = page;
  if (!isGroceryKind(store.kind)) notFound();
  const order = await returnableOrder(store.id, shopper.id, reference);
  if (!order) notFound();
  if (order.returnRequest) redirect(returnSentPath(store.slug, order.reference));
  const e = new Set(one(q.e).split(","));
  const first = order.lines[0];
  const when = order.deliveredAt ? `delivered ${shortDay(order.deliveredAt)}` : `placed ${shortDay(order.createdAt)}`;
  return (
    <AccountShell {...shell} current="returns" mast={{ kick: `Order ${order.reference}`, title: "Return or report a problem" }}>
      <div className={styles.head}>
        <h2 className={styles.h2}>Return or report a problem</h2>
        <p className={styles.lede}>
          Order {order.reference} · {when}
        </p>
      </div>
      <div className={styles.w640}>
        <ActionForm action={sendReturnAction.bind(null, store.slug, order.reference)} className={styles.stack}>
          {e.has("busy") ? (
            <p role="alert" className={styles.err}>
              Too many tries. Wait a few minutes, then send it again.
            </p>
          ) : null}
          <fieldset className={r.items} aria-describedby={e.has("lines") ? "lines-err" : undefined}>
            <legend className={`${styles.k} ${r.legend}`}>Which items?</legend>
            {order.lines.map((l) => (
              <label key={l.id} className={styles.check}>
                <input type="checkbox" name="line" value={l.id} className={styles.box} defaultChecked={l.id === first?.id} />
                <span>{formLineLabel(l)}</span>
              </label>
            ))}
            {e.has("lines") ? (
              <span id="lines-err" role="alert" className={styles.err}>
                {RETURN_ERRORS.lines}
              </span>
            ) : null}
          </fieldset>
          <label className={styles.fld}>
            <span className={`${styles.k} ${r.k10}`}>What happened?</span>
            <span className={styles.selWrap}>
              <select name="reason" className={styles.select} defaultValue="damaged" aria-invalid={e.has("reason") ? true : undefined}>
                {RETURN_REASONS.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
              <span className={styles.selIcon}>
                <SMIcon name="expand_more" />
              </span>
            </span>
            {e.has("reason") ? (
              <span role="alert" className={styles.err}>
                {RETURN_ERRORS.reason}
              </span>
            ) : null}
          </label>
          <label className={styles.fld}>
            <span className={`${styles.k} ${r.k10}`}>Tell the store more (optional)</span>
            <input type="text" name="message" className={styles.inp} maxLength={RETURN_MESSAGE_MAX} aria-invalid={e.has("long") ? true : undefined} />
            {e.has("long") ? (
              <span role="alert" className={styles.err}>
                {TOO_LONG}
              </span>
            ) : null}
          </label>
          <div className={r.after}>You can add a photo after you send this, by replying to the store’s email.</div>
          <div className={r.agree}>
            <div className={r.agreeIn}>
              <span className={`${styles.k} ${r.k10}`}>If the store agrees</span>
              <span className={r.agreeLine}>
                {first ? formatRand(first.unitCents * first.qty) : formatRand(0)} goes back to the card or account you paid with through {providerName(order.paymentProvider)}.
              </span>
            </div>
          </div>
          <div className={styles.btns}>
            <button type="submit" className={`${styles.b} ${styles.solid}`}>
              Send to the store
            </button>
            <Link href={orderDetailPath(store.slug, order.reference)} prefetch={false} className={`${styles.b} ${styles.ghost}`}>
              Cancel
            </Link>
          </div>
        </ActionForm>
      </div>
    </AccountShell>
  );
}
