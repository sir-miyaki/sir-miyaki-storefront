// /<store>/order/<ref>/receipt: ST-receipt, ST-receipt-sent (?sent=1) and
// ST-receipt-error (second canvas, 1440 and 390), in every store. Only a paid
// order has these documents; anything else is the same plain 404 as a missing
// order. An order placed while signed in opens only for that shopper (signed
// out, GR-signin brings them back here); an order placed signed out keeps the
// order page's rule, its unguessable reference (lib/shop/receipts.ts).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DocumentPage } from "@/components/documents/DocumentPage";
import { docDate } from "@/lib/plan-documents";
import { orderDocFiles, providerName } from "@/lib/dashboard/order-documents";
import { isAccountKind } from "@/lib/shop/account-kinds";
import { accountPath, signinPath } from "@/lib/shop/shopper-paths";
import { copyRecentlyQueued, receiptErrorFacts, receiptPath, shopDocPath, shopInvoiceSpec, shopReceiptSpec, shopperOrderAccess, type ShopperDocAccess } from "@/lib/shop/receipts";
import { decodeParam, loadStore } from "@/lib/shop/store";
import styles from "@/components/storefront/receipt/Receipt.module.css";
import { emailCopyAction } from "./actions";

export const metadata: Metadata = { title: "Receipt and invoice", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Query = Record<string, string | string[] | undefined>;

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ store: string; ref: string }>; searchParams?: Promise<Query> }) {
  const { store: slug, ref: rawRef } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const reference = decodeParam(rawRef) ?? "";
  const query = (await searchParams) ?? {};
  let access: ShopperDocAccess | "error";
  try {
    access = await shopperOrderAccess(store, reference);
  } catch (err) {
    // ST-receipt-error: the order and payment are untouched; the page says so.
    console.error("shopper receipt not loaded", err instanceof Error ? err.message : "unknown");
    access = "error";
  }
  if (access !== "error" && !access.ok) {
    if (access.reason === "sign_in") redirect(signinPath(store.slug, receiptPath(store.slug, reference)));
    notFound();
  }
  const ctx = access === "error" ? null : access.ctx;
  const files = orderDocFiles(reference);
  // "Back to your orders": the account's orders where shoppers have accounts;
  // elsewhere (no account page) the order's own page. Not drawn for those stores.
  const backHref = isAccountKind(store.kind) ? accountPath(store.slug) : `/${store.slug}/order/${reference}`;
  const limited = query.email === "limit";
  const sent = ctx !== null && query.sent === "1" && (await copyRecentlyQueued(ctx.order.id).catch(() => false));
  // ST-receipt-error: the paid date and provider from a light query; left out when unknown.
  const facts = ctx ? { paidAt: ctx.order.paidAt, paymentProvider: ctx.order.paymentProvider } : await receiptErrorFacts(store, reference);
  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.kick}>{facts ? `Order ${ctx?.order.reference ?? reference} · ${docDate(facts.paidAt)}` : `Order ${reference}`}</span>
        <h1 className={styles.disp}>Receipt and invoice</h1>
        <p className={styles.intro}>{facts ? `From ${store.name}, for the order you paid on ${providerName(facts.paymentProvider)}.` : `From ${store.name}, for the order you paid.`}</p>
      </section>
      <section className={styles.body}>
        <div className={styles.docs}>
          {ctx ? (
            <>
              {sent ? (
                <p role="status" className={styles.sent}>
                  We emailed both PDFs to the email on your account.
                </p>
              ) : null}
              {limited ? (
                // Not drawn: "Email me a copy" pressed too often. A plain line.
                <p role="status" className={styles.sent}>
                  Too many emails for this order. Try again in a few minutes.
                </p>
              ) : null}
              <input type="radio" name="sd" id="sd-rec" className={`${styles.radio} ${styles.recRadio}`} defaultChecked />
              <input type="radio" name="sd" id="sd-inv" className={`${styles.radio} ${styles.invRadio}`} />
              <div className={styles.switch} role="group" aria-label="Show">
                <label htmlFor="sd-rec" className={`${styles.tab} ${styles.recTab}`}>
                  Receipt
                </label>
                <label htmlFor="sd-inv" className={`${styles.tab} ${styles.tabNext} ${styles.invTab}`}>
                  Invoice
                </label>
              </div>
              <div className={styles.panes}>
                <div className={`${styles.pane} ${styles.recPane}`}>
                  <DocumentPage doc={shopReceiptSpec(ctx)} />
                </div>
                <div className={`${styles.pane} ${styles.invPane}`}>
                  <DocumentPage doc={shopInvoiceSpec(ctx)} />
                </div>
              </div>
            </>
          ) : (
            <div role="alert" className={styles.alert}>
              <span className={styles.alertTitle}>Your receipt didn&apos;t load</span>
              <span className={styles.alertText}>Your order and payment are safe. Try again in a minute.</span>
              <a className={styles.tryAgain} href={receiptPath(store.slug, reference)}>
                Try again
              </a>
            </div>
          )}
        </div>
        <div className={styles.copies}>
          <span className={styles.copiesKick}>Your copies</span>
          <span className={styles.copiesText}>Download them as PDFs or have them emailed to you.</span>
          <a className={`${styles.b} ${styles.solid} ${styles.full}`} href={shopDocPath(store.slug, reference, files.receipt)} download>
            Download receipt PDF
          </a>
          <a className={`${styles.b} ${styles.out} ${styles.full}`} href={shopDocPath(store.slug, reference, files.invoice)} download>
            Download invoice PDF
          </a>
          <form action={emailCopyAction.bind(null, store.slug, reference)} className={styles.form}>
            <button type="submit" className={`${styles.b} ${styles.out} ${styles.full}`}>
              Email me a copy
            </button>
          </form>
          <Link href={backHref} prefetch={false} className={styles.back}>
            Back to your orders
          </Link>
        </div>
      </section>
    </main>
  );
}
