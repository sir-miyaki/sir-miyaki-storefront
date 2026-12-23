// Kgosi — the invoice, the receipt and the receipt email for each plan
// payment a store owner makes to Kgosi.
//
// Wording, dates and amounts are the approved designs' (19 and 20 Dec):
//   - DOC-plan-invoice: "Invoice KGB-0042", covers "1 to 31 Dec 2026",
//     "Paid in full on 01 Dec 2026";
//   - DOC-plan-receipt: "Receipt KGR-0042", "Paid on PayFast", "Card: Kept by
//     PayFast", "Payment received", "Thank you. The next payment, R1,035, is
//     on 1 January 2027.";
//   - EM-plan-receipt: "Your Kgosi receipt for December", with both PDFs
//     attached and a button to the Plan tab.
// Dates are South African (Africa/Johannesburg). A payment's month runs from
// its periodStart up to, not including, its periodEnd (lib/billing.ts).
//
// Emails aren't sent from here: they are queued in EmailOutbox, with the PDFs
// as references (which document, which payment) rather than files, so the
// sender makes them fresh when it sends.
import type { DocumentSpec } from "@/components/documents/spec";
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { prisma } from "@/lib/db";
import { formatRand, getPlan } from "@/lib/plans";
import { hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SAST_MS = 2 * 3_600_000;
const DAY_MS = 86_400_000;

/** A date's day, month (0-11), year, hour and minute in South Africa. */
function sast(d: Date) {
  const t = new Date(d.getTime() + SAST_MS);
  return { day: t.getUTCDate(), month: t.getUTCMonth(), year: t.getUTCFullYear(), hour: t.getUTCHours(), minute: t.getUTCMinutes() };
}
const short = (m: number) => MONTHS[m].slice(0, 3);
const two = (n: number) => String(n).padStart(2, "0");

/** "01 Dec 2026" (the documents' dates). */
export function docDate(d: Date): string {
  const s = sast(d);
  return `${two(s.day)} ${short(s.month)} ${s.year}`;
}

/** "01 Dec 2026, 06:00" (when the receipt says it was paid). */
export function docDateTime(d: Date): string {
  const s = sast(d);
  return `${docDate(d)}, ${two(s.hour)}:${two(s.minute)}`;
}

/** "1 January 2027" (the receipt's next payment). */
export function longDate(d: Date): string {
  const s = sast(d);
  return `${s.day} ${MONTHS[s.month]} ${s.year}`;
}

/** The last day a month covers: the day before its end. */
const lastDay = (end: Date) => new Date(end.getTime() - DAY_MS);

/** "1 to 31 Dec 2026", or "15 Dec 2026 to 14 Jan 2027" for a month that
 *  starts mid-month (a trial that ended on the 15th). */
export function docCovers(start: Date, end: Date): string {
  const a = sast(start);
  const b = sast(lastDay(end));
  if (a.year !== b.year) return `${a.day} ${short(a.month)} ${a.year} to ${b.day} ${short(b.month)} ${b.year}`;
  if (a.month !== b.month) return `${a.day} ${short(a.month)} to ${b.day} ${short(b.month)} ${b.year}`;
  return `${a.day} to ${b.day} ${short(a.month)} ${a.year}`;
}

/** The email's "1 to 31 December", with no year. */
export function emailCovers(start: Date, end: Date): string {
  const a = sast(start);
  const b = sast(lastDay(end));
  if (a.month !== b.month || a.year !== b.year) return `${a.day} ${MONTHS[a.month]} to ${b.day} ${MONTHS[b.month]}`;
  return `${a.day} to ${b.day} ${MONTHS[a.month]}`;
}

/** "1 December": a day in the email, with no year. */
export function emailDay(d: Date): string {
  const s = sast(d);
  return `${s.day} ${MONTHS[s.month]}`;
}

/** The month a payment is for, by its start: "December". */
export function paymentMonth(start: Date): string {
  return MONTHS[sast(start).month];
}

/** Everything the documents and the email say about one payment. */
export interface PlanDocContext {
  payment: {
    number: number;
    plan: string;
    amountCents: number;
    periodStart: Date;
    periodEnd: Date;
    paidAt: Date;
    refundDue: boolean;
  };
  store: { name: string; slug: string };
  /** The owner the documents are made out to. */
  ownerName: string;
  /** The payment after this one, or null when the plan is cancelled. */
  next: { amountCents: number; at: Date } | null;
}

function planLine(ctx: PlanDocContext): string {
  const s = sast(ctx.payment.periodStart);
  return `${getPlan(ctx.payment.plan).name} plan, ${MONTHS[s.month]} ${s.year}`;
}

function parties(ctx: PlanDocContext, to: string): DocumentSpec["parties"] {
  return [
    { label: "From", name: "Kgosi", detail: "kgosi.shop" },
    { label: to, name: ctx.ownerName, detail: `${ctx.store.name} · kgosi.shop/${ctx.store.slug}` },
  ];
}

/** The invoice (DOC-plan-invoice). */
export function planInvoiceSpec(ctx: PlanDocContext): DocumentSpec {
  const { invoice } = planDocNumbers(ctx.payment.number);
  const amount = formatRand(ctx.payment.amountCents);
  return {
    brand: { kind: "kgosi" },
    title: "Invoice",
    number: invoice,
    parties: parties(ctx, "To"),
    facts: [
      { label: "Invoice", value: invoice },
      { label: "Date", value: docDate(ctx.payment.paidAt) },
      { label: "Covers", value: docCovers(ctx.payment.periodStart, ctx.payment.periodEnd) },
    ],
    lines: [{ label: planLine(ctx), amount }],
    total: { label: "Total", amount },
    stamp: `Paid in full on ${docDate(ctx.payment.paidAt)}`,
    note: "Your Kgosi plan. You keep 100% of your sales: Kgosi only charges for the plan. Cancel any time in Settings, Plan.",
  };
}

/** The receipt's closing line. The design shows the plan carrying on; a
 *  cancelled plan has no next payment, and money taken after a cancel is
 *  refunded by the Kgosi team (PlanPayment.refundDue). */
function receiptNote(ctx: PlanDocContext): string {
  if (ctx.payment.refundDue) return "Thank you. Your plan was already cancelled, so the Kgosi team will refund this payment.";
  if (!ctx.next) return "Thank you. Your plan is cancelled, so there are no more payments.";
  return `Thank you. The next payment, ${formatRand(ctx.next.amountCents)}, is on ${longDate(ctx.next.at)}.`;
}

/** The receipt (DOC-plan-receipt). */
export function planReceiptSpec(ctx: PlanDocContext): DocumentSpec {
  const { invoice, receipt } = planDocNumbers(ctx.payment.number);
  const amount = formatRand(ctx.payment.amountCents);
  return {
    brand: { kind: "kgosi" },
    title: "Receipt",
    number: receipt,
    parties: parties(ctx, "Received from"),
    facts: [
      { label: "Receipt", value: receipt },
      { label: "For invoice", value: invoice },
      { label: "Paid", value: docDateTime(ctx.payment.paidAt) },
    ],
    lines: [
      { label: "Paid on PayFast", amount },
      { label: "Card", amount: "Kept by PayFast" },
    ],
    total: { label: "Amount received", amount },
    stamp: "Payment received",
    note: receiptNote(ctx),
  };
}

/** The invoice and receipt numbers for a plan payment's number. */
export function planDocNumbers(number: number): { invoice: string; receipt: string } {
  const n = String(number).padStart(4, "0");
  return { invoice: `KGB-${n}`, receipt: `KGR-${n}` };
}

/** The file names: "KGB-0042.pdf" and "KGR-0042.pdf". */
export function planDocFiles(number: number): { invoice: string; receipt: string } {
  const n = planDocNumbers(number);
  return { invoice: `${n.invoice}.pdf`, receipt: `${n.receipt}.pdf` };
}

/** The Plan tab, where the email's button goes. */
export function planTabPath(slug: string): string {
  return `/dashboard/${slug}/settings/plan`;
}

/** The receipt email (EM-plan-receipt). */
export function planReceiptEmail(ctx: PlanDocContext, siteUrl: string): RenderedEmail {
  const { receipt } = planDocNumbers(ctx.payment.number);
  const files = planDocFiles(ctx.payment.number);
  const month = paymentMonth(ctx.payment.periodStart);
  const amount = formatRand(ctx.payment.amountCents);
  const firstName = ctx.ownerName.trim().split(/\s+/)[0] || ctx.store.name;
  const nextLine = ctx.payment.refundDue
    ? "Your plan was already cancelled, so the Kgosi team will refund this payment."
    : ctx.next
      ? `The next payment, ${formatRand(ctx.next.amountCents)}, is on ${emailDay(ctx.next.at)}.`
      : "Your plan is cancelled, so there are no more payments.";
  return renderEmail({
    subject: `Your Kgosi receipt for ${month}`,
    brand: { kind: "kgosi" },
    kicker: `Kgosi · Receipt ${receipt}`,
    heading: `Your ${month} payment went through, ${firstName}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `PayFast took ${amount} for your ${getPlan(ctx.payment.plan).name} plan on ${emailDay(ctx.payment.paidAt)}. It covers ${emailCovers(ctx.payment.periodStart, ctx.payment.periodEnd)}. Your invoice and receipt are attached as PDFs.`,
      },
      { type: "paragraph", size: 15, text: nextLine },
      { type: "button", label: "See your plan and payments", href: `${siteUrl.replace(/\/+$/, "")}${planTabPath(ctx.store.slug)}` },
      { type: "attachments", files: [files.invoice, files.receipt] },
    ],
    footer: "You keep 100% of your sales. Kgosi only charges for your plan. You're getting this because you have a store on Kgosi.",
    siteUrl,
  });
}

/** One plan payment of one store, ready for its documents; null when that
 *  store has no payment with that number (another store's is never found). */
export async function loadPlanDocument(storeId: string, number: number): Promise<PlanDocContext | null> {
  if (!Number.isSafeInteger(number) || number < 1) return null;
  const payment = await prisma.planPayment.findFirst({
    where: { storeId, number },
    select: { number: true, plan: true, amountCents: true, periodStart: true, periodEnd: true, paidAt: true, refundDue: true },
  });
  if (!payment) return null;
  const store = await prisma.store.findUnique({
    where: { id: storeId },
    select: { name: true, slug: true, subscription: { select: { status: true, amountCents: true } } },
  });
  if (!store) return null;
  const owner = await prisma.storeMember.findFirst({
    where: { storeId, role: "owner" },
    orderBy: { createdAt: "asc" },
    select: { user: { select: { name: true } } },
  });
  const later = await prisma.planPayment.findFirst({
    where: { storeId, number: { gt: number }, paidAt: { gte: payment.paidAt } },
    orderBy: [{ paidAt: "asc" }, { number: "asc" }],
    select: { amountCents: true },
  });
  const cancelled = !store.subscription || store.subscription.status === "cancelled";
  const next = later
    ? { amountCents: later.amountCents, at: payment.periodEnd }
    : cancelled
      ? null
      : { amountCents: store.subscription!.amountCents, at: payment.periodEnd };
  return {
    payment,
    store: { name: store.name, slug: store.slug },
    ownerName: owner?.user.name.trim() || store.name,
    next,
  };
}

/** The documents an email carries, by reference: rendered when it is sent. */
export type DocumentRef = { kind: "plan-invoice" | "plan-receipt"; storeId: string; number: number };

async function queueReceipt(storeId: string, ctx: PlanDocContext, to: string[], kind: string): Promise<void> {
  const email = planReceiptEmail(ctx, publicUrl());
  const attachments: DocumentRef[] = [
    { kind: "plan-invoice", storeId, number: ctx.payment.number },
    { kind: "plan-receipt", storeId, number: ctx.payment.number },
  ];
  if (to.length === 0) return;
  await prisma.emailOutbox.createMany({
    data: to.map((address) => ({
      to: address,
      storeId,
      kind,
      subject: email.subject,
      body: email.text,
      html: email.html,
      attachments,
    })),
  });
}

/** A new plan payment was kept: its receipt goes to every owner of the store. */
export async function queuePlanReceipt(storeId: string, number: number): Promise<void> {
  const ctx = await loadPlanDocument(storeId, number);
  if (!ctx) return;
  const owners = await prisma.storeMember.findMany({ where: { storeId, role: "owner" }, select: { user: { select: { email: true } } } });
  await queueReceipt(storeId, ctx, owners.map((o) => o.user.email), "plan_receipt");
}

/** "Email it to me" on the Plan tab: at most 5 an hour per owner. */
export const EMAIL_ME_LIMIT: Limit = { limit: 5, windowMs: 60 * 60_000 };

export type EmailMeResult = { ok: true } | { ok: false; reason: "not_found" | "too_many" };

/** Sends the receipt of one of the store's payments to the owner who asked,
 *  at their own address only. The caller has checked they own the store. */
export async function emailPlanReceipt(storeId: string, number: number, viewer: { id: string; email: string }): Promise<EmailMeResult> {
  const ctx = await loadPlanDocument(storeId, number);
  if (!ctx) return { ok: false, reason: "not_found" };
  if (rateLimitEnabled() && !hit(`plan-receipt:${viewer.id}`, EMAIL_ME_LIMIT).ok) return { ok: false, reason: "too_many" };
  await queueReceipt(storeId, ctx, [viewer.email], "plan_receipt_requested");
  return { ok: true };
}
