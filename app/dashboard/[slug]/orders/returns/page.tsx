// /dashboard/<slug>/orders/returns (owner only): OR-returns, the requests
// waiting for the owner (?tab=done: the done ones), and OR-none before any
// shopper has asked. Second canvas, phone (cards) and computer (table).
// Undrawn, plain stand-ins: an empty Waiting tab once something is done, and
// the Done tab's rows (the same row, with the amount refunded).
import { notFound } from "next/navigation";
import { refundsOpen } from "@/lib/shop/refunds-open";
import type { Metadata } from "next";
import Link from "next/link";
import { AppFrame } from "@/components/platform/AppFrame";
import { formatRand } from "@/lib/plans";
import { shortName } from "@/lib/shop/order-emails";
import { lineLabel, reasonTag, shortDay } from "@/lib/shop/return-words";
import { storeReturns } from "@/lib/shop/returns";
import { ownerReturnFrame, returnPath, returnsPath } from "./owner-frame";
import s from "./Returns.module.css";

export const metadata: Metadata = { title: "Returns and refunds · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ReturnsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Shut with refunds (refundsOpen()): an approved return promises a refund.
  if (!refundsOpen()) notFound();
  const { slug } = await params;
  const tab = (await searchParams)?.tab === "done" ? "done" : "waiting";
  const { store, frame } = await ownerReturnFrame(slug, returnsPath(slug));
  const { rows, waiting, done } = await storeReturns(store.id, tab);
  const list = returnsPath(store.slug);
  const none = waiting + done === 0;

  return (
    <AppFrame {...frame}>
      <div className={s.head}>
        <span className={s.kick}>Orders</span>
        <h1 className={s.title}>Returns and refunds</h1>
        {none ? null : <p className={s.lede}>Shoppers ask from their account. Reply within 2 working days, as your returns page promises.</p>}
      </div>
      <nav className={s.tabs} aria-label="Returns">
        <Link href={list} prefetch={false} className={tab === "waiting" ? s.tabOn : s.tab} aria-current={tab === "waiting" ? "page" : undefined}>
          {waiting > 0 ? `Waiting for you · ${waiting}` : "Waiting for you"}
        </Link>
        <Link href={`${list}?tab=done`} prefetch={false} className={tab === "done" ? s.tabOn : s.tab} aria-current={tab === "done" ? "page" : undefined}>
          Done
        </Link>
      </nav>
      {none || rows.length === 0 ? (
        <section className={s.panel} aria-labelledby="none-h">
          <div className={s.panelHead}>
            <h2 id="none-h" className={s.h2}>
              {none ? "No returns yet" : tab === "done" ? "Nothing done yet" : "Nothing waiting for you"}
            </h2>
          </div>
          <div className={s.body}>
            {none ? (
              <p className={s.note}>
                When a shopper asks to return something or reports a problem with an order, it shows here, and you get an email. Your returns rules are on your Delivery and returns page.
              </p>
            ) : null}
            <div className={s.buttons}>
              <a className={`${s.btn} ${s.quiet}`} href={`/dashboard/${store.slug}/orders`}>
                See your orders
              </a>
            </div>
          </div>
        </section>
      ) : (
        <>
          <div className={s.cards}>
            {rows.map((r) => (
              <Link key={r.id} href={returnPath(store.slug, r.id)} prefetch={false} className={s.card}>
                <span className={s.cardTop}>
                  <span className={s.mono}>{r.order.reference}</span>
                  <span className={s.mono}>{formatRand(r.status === "refunded" && r.refundCents !== null ? r.refundCents : r.askedCents)}</span>
                </span>
                <span className={s.cardLine}>
                  {shortName(r.order.name)} · {r.lines.map(lineLabel).join(", ")}
                </span>
                <span className={s.cardFoot}>
                  <span className={`${s.tag} ${s.tagWait}`}>{reasonTag(r.reason)}</span>
                  <span className={s.asked}>Asked {shortDay(r.createdAt)}</span>
                </span>
              </Link>
            ))}
          </div>
          <div className={s.tableBox}>
            <table className={s.t}>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Shopper</th>
                  <th>Item</th>
                  <th>Reason</th>
                  <th>Asked back</th>
                  <th>Asked</th>
                  <th>
                    <span className={s.hide}>Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className={s.mono}>{r.order.reference}</td>
                    <td>{shortName(r.order.name)}</td>
                    <td>{r.lines.map(lineLabel).join(", ")}</td>
                    <td>
                      <span className={`${s.tag} ${s.tagWait}`}>{reasonTag(r.reason)}</span>
                    </td>
                    <td className={s.mono}>{formatRand(r.askedCents)}</td>
                    <td>{shortDay(r.createdAt)}</td>
                    <td>
                      <Link href={returnPath(store.slug, r.id)} prefetch={false} className={s.open}>
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AppFrame>
  );
}
