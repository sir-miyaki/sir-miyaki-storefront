// /dashboard/<slug>/orders/<reference>: one order of this store (second
// canvas, step 9): FI-order (paid: the invoice and receipt to view, download
// or email again), FI-emailed (?emailed=1: emailed again, with View email),
// FI-email-failed (the latest email didn't send) and FI-unpaid (waiting for
// payment: no documents yet), phone and computer.
//
// The documents open in a drawer (?doc=INV-<code>, RCT-<code>, or email for
// the email just sent). They, the PDFs and the email are the owner's only;
// staff still see the order, as before, without them.
//
// Step 10 adds tracking: Mark as sent opens FE-send's dialog (?send=1: the
// courier, the tracking number and the box to email the shopper) and lands on
// FE-sent (?sent=emailed, or ?sent=1 with the box unticked: not drawn, the note
// without its line). Mark as delivered on a sent order is not drawn: a plain
// button that emails EM-delivered. Both are the owner's only.
//
// Step 11: a paid collect order shows OC-order, Mark ready to collect lands on
// OC-ready (?ready=emailed; ?ready=1 when no email could be queued, not drawn:
// the note without its email line), and Mark collected on OC-collected
// (?collected=1). The invoice and receipt panel stays under them (FI-order).
//
// Left out until their step lands: "Print packing slip" (no page is drawn).
// "Cancel order" (OR-cancel) shows to the owner only while the cancel steps
// are open (orderCancelOpen) and the order is one they accept (paid, not sent).
// Not drawn, built plain: the "Too many tries" line after the
// email limit, and the "Payment failed" and "Not paid" tags.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead, Panel, ownerStyles as o } from "@/components/owner/OwnerPage";
import { ActionForm } from "@/components/platform/serverForm";
import { DocumentPage } from "@/components/documents/DocumentPage";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { formatRand } from "@/lib/plans";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { shortName } from "@/lib/dashboard/alerts";
import { prisma } from "@/lib/db";
import { getOrder } from "@/lib/dashboard/orders";
import { BIG_ITEM_ROW } from "@/lib/shop/big-item";
import { giftLines, giftRows } from "@/lib/shop/gift";
import { cancelUnclear, CANCELLABLE_STATUS, onCancelHold, orderCancelOpen } from "@/lib/shop/order-cancel";
import { CANCEL_SENDING_LINE, cancelUnknownLine } from "@/lib/shop/refund-words";
import { orderTag } from "@/lib/dashboard/order-list";
import {
  clock,
  dayTime,
  hasDocuments,
  itemLabel,
  loadOrderDocument,
  orderDocFiles,
  orderDocNumbers,
  orderInvoiceSpec,
  orderReceiptSpec,
  providerName,
  receiptEmails,
  shortDay,
} from "@/lib/dashboard/order-documents";
import { docDate, docDateTime } from "@/lib/plan-documents";
import { emailOrderAgainAction, markCollectedAction, markDeliveredAction, markReadyAction, markSentAction } from "../actions";
import { collectStage } from "@/lib/dashboard/collection";
import { CollectDone, CollectOrder, CollectTags } from "./CollectOrder";
import { COURIERS, TRACKING_ERRORS, MAX_TRACKING, type TrackingError } from "@/lib/dashboard/order-tracking";
import send from "./Send.module.css";
import { DocLink, PlanDrawer } from "../../settings/plan/PlanDrawer";
import { Toast } from "../../settings/plan/Toast";
import { TagChip } from "../TagChip";
import styles from "../Orders.module.css";

export const metadata: Metadata = { title: "Order · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = {
  ready?: string;
  collected?: string;
  fulfil?: string;
  emailed?: string;
  email?: string;
  doc?: string;
  send?: string;
  err?: string;
  courier?: string;
  sent?: string;
  delivered?: string;
};

const isTrackingError = (v: unknown): v is TrackingError => typeof v === "string" && Object.hasOwn(TRACKING_ERRORS, v);

function Alert({ title, line, children }: { title?: string; line: string; children?: React.ReactNode }) {
  return (
    <div role="alert" className={styles.alert}>
      <SMIcon name="error" />
      <div className={styles.alertText}>
        {title ? <span className={styles.alertTitle}>{title}</span> : null}
        <span className={styles.alertLine}>{line}</span>
      </div>
      {children}
    </div>
  );
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ slug: string; ref: string }>; searchParams: Promise<Search> }) {
  const { slug, ref } = await params;
  const sp = await searchParams;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner", "staff"], `/dashboard/${slug}/orders/${encodeURIComponent(ref)}`);
  const order = await getOrder(store.id, ref);
  if (!order) notFound();
  const owner = role === "owner";
  const person = { name: viewer.name || viewer.email, role: owner ? ownerRole(store.subscription?.plan) : "Staff" };
  const frame = storeFrame(store, person, `/dashboard/${store.slug}/orders`, "Orders", { role, newAlerts: owner ? await newAlertCount(store) : 0 });

  const page = `/dashboard/${store.slug}/orders/${order.reference}`;
  const provider = providerName(order.paymentProvider);
  const first = order.name.trim().split(/\s+/)[0] || order.name;
  const short = shortName(order.name);
  const paid = hasDocuments(order);
  const docs = owner && paid ? await loadOrderDocument(store.id, order.id) : null;
  const mail = docs ? await receiptEmails(store.id, order.id) : null;
  const failed = Boolean(mail?.latest?.failed);
  const justEmailed = sp.emailed === "1" && Boolean(mail?.latest) && !failed;
  const mailHtml = mail?.latest && !failed ? mail.latest.html : null;
  const numbers = orderDocNumbers(order.reference);
  const files = orderDocFiles(order.reference);
  const emailAgain = emailOrderAgainAction.bind(null, store.slug, order.reference);
  const stage = collectStage(order);
  const markReady = markReadyAction.bind(null, store.slug, order.reference);
  const markCollected = markCollectedAction.bind(null, store.slug, order.reference);
  const markSent = markSentAction.bind(null, store.slug, order.reference);
  const markDelivered = markDeliveredAction.bind(null, store.slug, order.reference);
  // Held by a cancel's refund (lib/shop/order-cancel.ts): nothing can send or collect it.
  const held = onCancelHold(order.refundState);
  // A "sending" hold past the safe time (a crash) is worded as unclear too.
  const heldUnclear = held && (await cancelUnclear(prisma, store.id, order));
  const canSend = owner && order.status === "paid" && !order.collect && !held;
  const canDeliver = owner && order.status === "fulfilled" && !order.collect && order.sentAt !== null && order.deliveredAt === null;
  const sendErr = isTrackingError(sp.err) ? sp.err : null;
  const pickedCourier = (COURIERS as readonly string[]).includes(sp.courier ?? "") ? (sp.courier as string) : COURIERS[0];
  const canCancel = owner && orderCancelOpen() && order.status === CANCELLABLE_STATUS;
  const addressLines = order.address
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const againForm = (label: string, wide: boolean) => (
    <ActionForm action={emailAgain} className={styles.form}>
      <button type="submit" className={`${o.btn} ${o.btnMain}${wide ? ` ${styles.wide}` : ""}`}>
        <SMIcon name="forward_to_inbox" />
        {label}
      </button>
    </ActionForm>
  );
  const pdfLink = (href: string) => (
    <a className={`${o.btn} ${o.btnQuiet}`} href={href} download>
      <SMIcon name="download" />
      Download PDF
    </a>
  );
  const target = (kind: "invoice" | "receipt") => {
    const number = numbers[kind];
    const pdfHref = `${page}/${files[kind]}`;
    return {
      href: `${page}?doc=${number}`,
      kind,
      title: `${number} for order ${order.reference}`,
      subtitle: docs ? (kind === "invoice" ? `From ${store.name} to ${short} · ${docDate(docs.order.paidAt)}` : `Paid on ${provider} · ${docDateTime(docs.order.paidAt)}`) : "",
      pdfHref,
      foot: (
        <>
          {againForm(`Email to ${first} again`, false)}
          {pdfLink(pdfHref)}
        </>
      ),
    };
  };

  return (
    <AppFrame {...frame}>
      <a href={`/dashboard/${store.slug}/orders`} className={styles.back}>
        <SMIcon name="arrow_back" />
        Orders
      </a>
      <PageHead
        kick={`Order · ${dayTime(order.createdAt)}`}
        title={order.reference}
        actions={
          stage ? (
            <CollectTags stage={stage} />
          ) : (
            <div className={styles.tags}>
              <TagChip tag={orderTag(order.status, order.createdAt)} />
            </div>
          )
        }
      />
      {failed ? (
        <Alert title={`The email to ${short} didn’t send`} line="Kgosi couldn’t reach the mail service. Nothing was lost. Try again in a minute, or download the PDFs and send them yourself.">
          <ActionForm action={emailAgain} className={styles.form}>
            <button type="submit" className={`${o.btn} ${styles.alertBtn}`}>
              Try again
            </button>
          </ActionForm>
        </Alert>
      ) : null}
      {held ? <Alert line={heldUnclear ? cancelUnknownLine(provider) : CANCEL_SENDING_LINE} /> : null}
      {sp.email === "limit" ? <Alert line="Too many tries. Wait a minute, then try again." /> : null}
      {sp.fulfil === "refused" ? <Alert line="Only a paid order can be marked fulfilled." /> : null}
      {sp.ready && stage === "ready" ? (
        <CollectDone>{sp.ready === "emailed" ? `Marked ready. We emailed ${first} to come and collect order ${order.reference}.` : "Marked ready."}</CollectDone>
      ) : null}
      {sp.collected && stage === "collected" ? <CollectDone>{`Order ${order.reference} collected. It’s done.`}</CollectDone> : null}
      {sp.sent && order.status === "fulfilled" ? (
        <div role="status" className={send.done}>
          <SMIcon name="check_circle" />
          <div className={send.doneText}>
            <span className={send.doneTitle}>Marked as sent</span>
            {sp.sent === "emailed" ? <span className={send.doneLine}>{short} was emailed with the tracking number.</span> : null}
          </div>
        </div>
      ) : null}

      {stage ? (
        <CollectOrder
          stage={stage}
          order={order}
          first={first}
          short={short}
          provider={provider}
          where={store.collectionWhere}
          ordersHref={`/dashboard/${store.slug}/orders`}
          mark={owner && !held && stage === "order" ? markReady : owner && !held && stage === "ready" ? markCollected : null}
          cancel={
            canCancel && stage !== "collected" ? (
              <a href={`${page}/cancel`} className={`${o.btn} ${o.btnQuiet} ${styles.cancelBtn}`}>
                <SMIcon name="cancel" />
                Cancel order
              </a>
            ) : null
          }
        />
      ) : (
        <div className={styles.grid}>
          <Panel title="Items" labelledBy="items-h">
            <ul className={styles.items}>
              {order.lines.map((l) => (
                <li key={l.id} className={styles.item}>
                  <span className={styles.itemName}>{itemLabel(l)}</span>
                  <span className={styles.amount}>{formatRand(l.unitCents * l.qty)}</span>
                </li>
              ))}
              {order.discountCode && order.discountCents > 0 ? (
                <li className={styles.item}>
                  <span className={styles.itemName}>Discount · {order.discountCode}</span>
                  <span className={styles.amount}>−{formatRand(order.discountCents)}</span>
                </li>
              ) : null}
              <li className={styles.item}>
                <span className={styles.itemName}>Delivery</span>
                <span className={styles.amount}>{formatRand(order.deliveryCents)}</span>
              </li>
              {order.bigItemCents > 0 ? (
                <li className={styles.item}>
                  <span className={styles.itemName}>{BIG_ITEM_ROW}</span>
                  <span className={styles.amount}>{formatRand(order.bigItemCents)}</span>
                </li>
              ) : null}
              {giftRows(order).map((r) => (
                <li key={r.label} className={styles.item}>
                  <span className={styles.itemName}>{r.label}</span>
                  <span className={styles.amount}>{formatRand(r.cents)}</span>
                </li>
              ))}
              <li className={styles.total}>
                <span>{order.paidAt ? `Total paid on ${provider}` : `Total to pay on ${provider}`}</span>
                <span className={styles.amount}>{formatRand(order.totalCents)}</span>
              </li>
            </ul>
          </Panel>
          <Panel title="Send to" labelledBy="send-h">
            <p className={styles.address}>
              {[order.name, ...addressLines].map((l, i) => (
                <span key={i}>
                  {i > 0 ? <br /> : null}
                  {l}
                </span>
              ))}
            </p>
            {/* A gift store's gift (step 16): no owner drawing shows it, so a
                plain stand-in under the address. The message is text only. */}
            {giftLines(order).length > 0 ? (
              <p className={styles.address} data-testid="order-gift">
                {giftLines(order).map((l, i) => (
                  <span key={i}>
                    {i > 0 ? <br /> : null}
                    {l}
                  </span>
                ))}
              </p>
            ) : null}
            {canSend ? (
              <div className={styles.row}>
                <a href={`${page}?send=1`} className={`${o.btn} ${o.btnMain} ${styles.wide}`}>
                  <SMIcon name="local_shipping" />
                  Mark as sent
                </a>
                {canCancel ? (
                  <a href={`${page}/cancel`} className={`${o.btn} ${o.btnQuiet} ${styles.cancelBtn}`}>
                    <SMIcon name="cancel" />
                    Cancel order
                  </a>
                ) : null}
              </div>
            ) : null}
            {canDeliver ? (
              <div className={styles.row}>
                <ActionForm action={markDelivered} className={styles.form}>
                  <button type="submit" className={`${o.btn} ${o.btnMain} ${styles.wide}`}>
                    <SMIcon name="check_circle" />
                    Mark as delivered
                  </button>
                </ActionForm>
              </div>
            ) : null}
          </Panel>
        </div>
      )}

      {docs ? (
        <Panel title="Invoice and receipt" labelledBy="docs-h" lead={`Kgosi made these when ${provider} confirmed the payment. They’re from your store, in your store’s name.`}>
          <div>
            {(["invoice", "receipt"] as const).map((kind) => (
              <div key={kind} className={styles.doc}>
                <div className={styles.docName}>
                  <SMIcon name={kind === "invoice" ? "description" : "receipt_long"} color="var(--frame-primary)" />
                  <div className={styles.docText}>
                    <span className={styles.docTitle}>{kind === "invoice" ? `Invoice ${numbers.invoice}` : `Receipt ${numbers.receipt}`}</span>
                    <span className={styles.docSub}>
                      {kind === "invoice" ? `${docDate(docs.order.paidAt)} · ${formatRand(order.totalCents)}` : `Paid on ${provider} · ${dayTime(docs.order.paidAt)}`}
                    </span>
                  </div>
                </div>
                <div className={styles.row}>
                  <DocLink {...target(kind)}>
                    <SMIcon name="visibility" size={18} />
                    View
                  </DocLink>
                  {pdfLink(`${page}/${files[kind]}`)}
                </div>
              </div>
            ))}
          </div>
          {mail?.firstAt ? (
            <p className={styles.line}>
              Emailed to {short} on {shortDay(mail.firstAt)} at {clock(mail.firstAt)}
              {justEmailed ? ", and again just now." : "."}
            </p>
          ) : null}
          <div className={styles.row}>{againForm(`Email them to ${first} again`, true)}</div>
        </Panel>
      ) : null}

      {owner && !paid && (order.status === "pending_payment" || order.status === "failed") ? (
        <Panel title="Invoice and receipt" labelledBy="docs-h">
          <section className={styles.waiting} aria-labelledby="wait-h">
            <SMIcon name="hourglass_top" size={48} color="#A8874A" />
            <h2 id="wait-h" className={styles.h2}>
              Not made yet
            </h2>
            <p className={styles.waitLine}>
              Kgosi makes the invoice and receipt as soon as {provider} confirms {first}’s payment. They’re emailed to {first} then, and show here.
            </p>
          </section>
        </Panel>
      ) : null}

      {justEmailed ? (
        <Toast>
          <>
            Invoice and receipt emailed to {short}.
            {mailHtml ? (
              <a href={`${page}?emailed=1&doc=email`} className={styles.toastLink}>
                View email
              </a>
            ) : null}
          </>
        </Toast>
      ) : null}
      {sp.sent && order.status === "fulfilled" ? <Toast>{order.reference} marked as sent</Toast> : null}
      {sp.delivered && order.deliveredAt ? <Toast>{order.reference} marked as delivered</Toast> : null}

      {canSend && sp.send === "1" ? (
        <div className={send.scrim}>
          <form action={markSent} role="dialog" aria-modal="true" aria-labelledby="send-h" className={send.dialog}>
            <div className={send.head}>
              <h2 id="send-h" className={send.h2}>
                Mark {order.reference} as sent?
              </h2>
              <a href={page} aria-label="Close" className={send.close}>
                <SMIcon name="close" />
              </a>
            </div>
            <label className={send.field}>
              Courier
              <span className={send.selectWrap}>
                <select name="courier" defaultValue={pickedCourier} className={`${send.input} ${send.select}`}>
                  {COURIERS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <span className={send.selectIcon}>
                  <SMIcon name="expand_more" />
                </span>
              </span>
            </label>
            <label className={send.field}>
              Tracking number
              <input
                type="text"
                name="tracking"
                maxLength={MAX_TRACKING * 2}
                autoComplete="off"
                aria-invalid={sendErr ? true : undefined}
                aria-describedby={sendErr ? "tracking-err" : undefined}
                className={`${send.input} ${send.mono}${sendErr ? ` ${send.bad}` : ""}`}
              />
              {sendErr ? (
                <span id="tracking-err" className={send.error}>
                  <SMIcon name="error" size={16} />
                  {TRACKING_ERRORS[sendErr]}
                </span>
              ) : null}
            </label>
            <label className={send.check}>
              <input type="checkbox" name="email" defaultChecked className={send.checkInput} />
              <span className={send.checkOn}>
                <SMIcon name="check_box" fill />
              </span>
              <span className={send.checkOff}>
                <SMIcon name="check_box_outline_blank" />
              </span>
              <span>Email {short} the tracking number</span>
            </label>
            <div className={send.row}>
              <button type="submit" className={`${o.btn} ${o.btnMain}`}>
                Mark as sent
              </button>
              <a href={page} className={`${o.btn} ${o.btnQuiet}`}>
                Cancel
              </a>
            </div>
          </form>
        </div>
      ) : null}

      {docs && (sp.doc === numbers.invoice || sp.doc === numbers.receipt) ? (
        <PlanDrawer {...target(sp.doc === numbers.invoice ? "invoice" : "receipt")} closeHref={page}>
          <DocumentPage doc={sp.doc === numbers.invoice ? orderInvoiceSpec(docs) : orderReceiptSpec(docs)} labels="kick" />
        </PlanDrawer>
      ) : null}
      {docs && mailHtml && sp.doc === "email" ? (
        <PlanDrawer kind="email" title={`Your receipt for order ${order.reference}`} subtitle={`From ${store.name} to ${short} · Delivered just now`} closeHref={`${page}?emailed=1`} pdfHref="" foot={null}>
          {/* The email as it was queued; the empty sandbox lets nothing in it run. */}
          <iframe srcDoc={mailHtml} sandbox="" title="The email as it was sent" className={styles.mail} />
        </PlanDrawer>
      ) : null}
    </AppFrame>
  );
}
