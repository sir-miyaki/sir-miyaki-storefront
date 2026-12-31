// Kgosi's own emails to a store owner about signing up, the free trial and
// the plan (designs EM-owner-confirm, EM-owner-welcome, EM-trial-start,
// EM-trial-reminder, EM-plan-failed, EM-plan-cancelled(-trial, -payfast) and EM-refund-asked,
// approved 28 Dec 2026). Every one uses the approved frame (lib/email/frame.ts)
// with only its own words.
//
// Nothing is sent from here: each email is queued in EmailOutbox with its
// HTML and its plain-text copy. An email that must go once only carries a
// dedupeKey, so a repeated notice or a second tab can't queue it twice.
import { renderEmail, type RenderedEmail } from "@/lib/email/frame";
import { prisma } from "@/lib/db";
import { formatRand, getPlan, PLAN_RETRY_DAYS, REFUND_DAYS, TRIAL_DAYS } from "@/lib/plans";
import { publicUrl } from "@/lib/secret";
import { dayMonthSast } from "@/lib/email/shopper-emails";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SAST_MS = 2 * 3_600_000;
export const DAY_MS = 86_400_000;

/** EM-plan-failed: the next try is PLAN_RETRY_DAYS later (Kgosi's own retry
 *  timing, not PayFast's), and the
 *  store goes on hold if it still fails 10 days after the first try (the
 *  design's 30 January, 2 February and 9 February). */
export const FAILED_HOLD_DAYS = 10;

/** The shared footer of the plan emails (EM-plan-receipt and these). */
export const PLAN_FOOTER = "You keep 100% of your sales. Kgosi only charges for your plan. You're getting this because you have a store on Kgosi.";

function sast(d: Date) {
  const t = new Date(d.getTime() + SAST_MS);
  return { day: t.getUTCDate(), month: t.getUTCMonth(), year: t.getUTCFullYear() };
}

/** "30 December 2026". */
export function fullDay(d: Date): string {
  const s = sast(d);
  return `${s.day} ${MONTHS[s.month]} ${s.year}`;
}

/** "30 December", with no year. */
export function dayMonth(d: Date): string {
  const s = sast(d);
  return `${s.day} ${MONTHS[s.month]}`;
}

/** The first word of a name, else the fallback ("Amahle"). */
export function firstName(name: string | null | undefined, fallback: string): string {
  return (name ?? "").trim().split(/\s+/)[0] || fallback;
}

const base = (site: string) => site.replace(/\/+$/, "");
const planTab = (site: string, slug: string) => `${base(site)}/dashboard/${slug}/settings/plan`;

// ------------------------------------------------------------- the emails --

/** EM-owner-confirm. `url` is Better Auth's signed, expiring link. */
export function ownerConfirmEmail(p: { name: string; email: string; url: string }, site: string): RenderedEmail {
  return renderEmail({
    subject: "Confirm your email for Kgosi",
    brand: { kind: "kgosi" },
    kicker: "Your Kgosi account",
    heading: `Confirm your email, ${firstName(p.name, "there")}.`,
    parts: [
      { type: "paragraph", size: 15, text: `You’re signing up for Kgosi with ${p.email}. Confirm that it’s yours, so your receipts and sign-in links reach you.` },
      { type: "button", label: "Confirm my email", href: p.url },
      { type: "paragraph", size: 14, text: "The link works for 24 hours. Didn’t sign up? Ignore this email and nothing happens." },
    ],
    footer: "You get this email because someone signed up for Kgosi with this address.",
    siteUrl: site,
  });
}

/** EM-owner-welcome. */
export function ownerWelcomeEmail(p: { name: string; storeName: string; slug: string }, site: string): RenderedEmail {
  const host = new URL(site).host;
  return renderEmail({
    subject: "Welcome to Kgosi, your store is ready",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Welcome",
    heading: `Welcome to Kgosi, ${firstName(p.name, p.storeName)}. Your store is ready.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `${p.storeName} is set up at ${host}/${p.slug}. Shoppers can’t buy yet: add your first product and link PayFast or Paystack, then share your store.`,
      },
      { type: "button", label: "Open your dashboard", href: `${base(site)}/dashboard/${p.slug}` },
      { type: "paragraph", size: 14, text: "Kgosi takes no cut of your sales. You keep 100% of what shoppers pay you." },
    ],
    footer: "You get this email because you made a store on Kgosi.",
    siteUrl: site,
  });
}

export interface TrialFacts {
  name: string;
  /** The store's name, or "your store" while it is still in sign-up. */
  storeName: string;
  /** The plan tab's address, or the owner's store list in sign-up. */
  planHref: string;
  plan: string;
  amountCents: number;
  /** When the trial ends: the first charge is that day. */
  end: Date;
}

/** EM-trial-start: the trial's terms. */
export function trialStartEmail(t: TrialFacts, site: string, reminderDaysBefore: number): RenderedEmail {
  const end = fullDay(t.end);
  const reminder = fullDay(new Date(t.end.getTime() - reminderDaysBefore * DAY_MS));
  return renderEmail({
    subject: `Your Kgosi free trial for ${t.storeName}`,
    brand: { kind: "kgosi" },
    kicker: "Your Kgosi trial",
    heading: `Your free trial has started, ${firstName(t.name, t.storeName)}.`,
    parts: [
      { type: "paragraph", size: 15, text: `Your ${TRIAL_DAYS}-day free trial ends on ${end}. Kgosi takes no cut of your sales, during the trial or after it.` },
      {
        type: "paragraph",
        size: 15,
        text: `Unless you cancel before then, your card is charged ${formatRand(t.amountCents)} for the ${getPlan(t.plan).name} plan on ${end}, and then every month on that day.`,
      },
      { type: "paragraph", size: 15, text: `We’ll email you a reminder with a cancel link on ${reminder}.` },
      { type: "button", label: "See your plan", href: t.planHref },
      { type: "paragraph", size: 14, text: `You can cancel any time from your dashboard. If you’re charged and change your mind, ask for a refund within ${REFUND_DAYS} days.` },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-trial-reminder, 7 days before the trial ends. */
export function trialReminderEmail(t: TrialFacts, site: string, daysLeft: number): RenderedEmail {
  return renderEmail({
    subject: `Your Kgosi trial ends on ${fullDay(t.end)}`,
    brand: { kind: "kgosi" },
    kicker: "Your Kgosi trial",
    heading: `Your free trial ends in ${daysLeft} days, ${firstName(t.name, t.storeName)}.`,
    parts: [
      { type: "paragraph", size: 15, text: `Your free trial for ${t.storeName} ends on ${fullDay(t.end)}.` },
      {
        type: "paragraph",
        size: 15,
        text: `On that day your card is charged ${formatRand(t.amountCents)} for the ${getPlan(t.plan).name} plan, then monthly. You don’t need to do anything to keep your store open.`,
      },
      { type: "button", label: "See your plan", href: t.planHref },
      { type: "paragraph", size: 14, text: `Want a different plan, or to stop? Change it before ${dayMonth(t.end)} and nothing is charged.` },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-plan-failed. */
export function planFailedEmail(
  p: { name: string; storeName: string; slug: string; plan: string; amountCents: number; failedAt: Date },
  site: string,
): RenderedEmail {
  const amount = formatRand(p.amountCents);
  const retry = new Date(p.failedAt.getTime() + PLAN_RETRY_DAYS * DAY_MS);
  const hold = new Date(p.failedAt.getTime() + FAILED_HOLD_DAYS * DAY_MS);
  return renderEmail({
    subject: `Your ${amount} plan payment didn’t go through`,
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Plan payment",
    heading: `Your plan payment didn’t go through, ${firstName(p.name, p.storeName)}.`,
    parts: [
      { type: "paragraph", size: 15, text: `PayFast couldn’t take ${amount} for your ${getPlan(p.plan).name} plan on ${dayMonth(p.failedAt)}.` },
      {
        type: "paragraph",
        size: 15,
        text: `Your store is still open. PayFast tries again on ${dayMonth(retry)}. If your card has changed, update it on PayFast before then.`,
      },
      { type: "button", label: "Update your card", href: planTab(site, p.slug) },
      { type: "paragraph", size: 14, text: `If it still fails on ${dayMonth(hold)}, your store goes on hold. Nothing is deleted, and it opens again as soon as you pay.` },
    ],
    footer: `${PLAN_FOOTER} We never ask for your card number by email. Enter card details only on PayFast’s own page.`,
    siteUrl: site,
  });
}

/** EM-plan-cancelled: drawn for a plan with a paid month still running. */
export function planCancelledEmail(
  p: { name: string; storeName: string; slug: string; plan: string; cancelledAt: Date; openUntil: Date },
  site: string,
): RenderedEmail {
  return renderEmail({
    subject: "Your Kgosi plan is cancelled",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Plan cancelled",
    heading: `Your plan is cancelled, ${firstName(p.name, p.storeName)}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `You cancelled the ${getPlan(p.plan).name} plan for ${p.storeName} on ${dayMonth(p.cancelledAt)}. Your store stays open until ${dayMonth(p.openUntil)}, the end of the month you paid for, then goes on hold. No more money is taken.`,
      },
      { type: "paragraph", size: 15, text: "Changed your mind? You can reopen your store with the same products and orders at any time." },
      { type: "button", label: "See your plan", href: planTab(site, p.slug) },
      { type: "paragraph", size: 14, text: `Paid in the last ${REFUND_DAYS} days? You can ask for a refund of a plan charge within ${REFUND_DAYS} days of paying it.` },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** Who cancelled a free-trial plan, for EM-plan-cancelled-trial's first
 *  line: "owner" during the trial (drawn), "payfast" during the trial, and
 *  "unpaid" (the owner, after the trial with no payment through), both
 *  approved 29 Dec. */
export type TrialCancelBy = "owner" | "payfast" | "unpaid";

/** EM-plan-cancelled-trial: nothing was charged. During the trial the store
 *  goes on hold when the trial ends; after it ("unpaid"), straight away. */
export function planCancelledTrialEmail(
  p: { name: string; storeName: string; slug: string; plan: string; cancelledAt: Date; trialEnd: Date; by?: TrialCancelBy },
  site: string,
): RenderedEmail {
  const plan = getPlan(p.plan).name;
  const by = p.by ?? "owner";
  const first =
    by === "payfast"
      ? `Your ${plan} plan was cancelled on PayFast on ${dayMonth(p.cancelledAt)}, during your free trial. Nothing was charged.`
      : by === "unpaid"
        ? `You cancelled the ${plan} plan on ${dayMonth(p.cancelledAt)}. No payment went through, so nothing was charged.`
        : `You cancelled the ${plan} plan for ${p.storeName} on ${dayMonth(p.cancelledAt)}, during your free trial. Nothing was charged, and nothing will be.`;
  // The store is already on hold after the trial: no hold-day line.
  const hold = by === "unpaid" ? [] : [{ type: "paragraph" as const, size: 15 as const, text: `Your store goes on hold on ${dayMonth(p.trialEnd)}, when the trial ends. Nothing is deleted.` }];
  return renderEmail({
    subject: "Your Kgosi plan is cancelled",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Plan cancelled",
    heading: `Your plan is cancelled, ${firstName(p.name, p.storeName)}.`,
    parts: [
      { type: "paragraph", size: 15, text: first },
      ...hold,
      { type: "paragraph", size: 15, text: "Changed your mind? You can reopen your store with the same products and orders at any time." },
      { type: "button", label: "See your plan", href: planTab(site, p.slug) },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-plan-cancelled-payfast: a verified PayFast notice said the
 *  subscription was cancelled at PayFast while a paid month is running. */
export function planCancelledPayfastEmail(
  p: { name: string; storeName: string; slug: string; plan: string; cancelledAt: Date; openUntil: Date },
  site: string,
): RenderedEmail {
  return renderEmail({
    subject: "Your Kgosi plan is cancelled",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Plan cancelled",
    heading: `Your plan is cancelled, ${firstName(p.name, p.storeName)}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `Your ${getPlan(p.plan).name} plan for ${p.storeName} was cancelled on PayFast on ${dayMonth(p.cancelledAt)}, so no more money is taken.`,
      },
      { type: "paragraph", size: 15, text: `Your store stays open until ${dayMonth(p.openUntil)}, the end of the month you paid for, then goes on hold. Nothing is deleted.` },
      { type: "paragraph", size: 15, text: `Didn’t mean to cancel? Start your plan again before ${dayMonth(p.openUntil)} and your store stays open.` },
      { type: "button", label: "See your plan", href: planTab(site, p.slug) },
      { type: "paragraph", size: 14, text: `Paid in the last ${REFUND_DAYS} days? You can ask for a refund of a plan charge within ${REFUND_DAYS} days of paying it.` },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-refund-asked. */
export function refundAskedEmail(p: { name: string; storeName: string; plan: string; amountCents: number; paidAt: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: "We’ve got your refund request",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Refund request",
    heading: `We’ve got your refund request, ${firstName(p.name, p.storeName)}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `You asked for a refund of ${formatRand(p.amountCents)}, your ${getPlan(p.plan).name} plan payment on ${dayMonth(p.paidAt)}. Kgosi replies by email within 2 working days.`,
      },
      { type: "paragraph", size: 15, text: "Approved refunds go back to your card through PayFast." },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-store-onhold (design file 3, approved 28 Dec): a failed plan charge
 *  went unpaid, so the store went on hold. */
export function storeOnHoldEmail(p: { name: string; storeName: string; slug: string; plan: string; amountCents: number; heldAt: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: `${p.storeName} is on hold`,
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Store on hold",
    heading: `Your store is on hold, ${firstName(p.name, p.storeName)}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `PayFast still couldn’t take ${formatRand(p.amountCents)} for your ${getPlan(p.plan).name} plan, so ${p.storeName} stopped taking orders on ${dayMonth(p.heldAt)}. Shoppers see a page that says the store is closed for now.`,
      },
      { type: "paragraph", size: 15, text: "Nothing is lost. Your products, orders, customers and look are all kept. Pay and your store opens again straight away." },
      { type: "button", label: "Pay now on PayFast", href: planTab(site, p.slug) },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-store-ended (approved 28 Dec): a cancelled plan ran out, so the store
 *  went on hold (never deleted). */
export function storeEndedEmail(p: { name: string; storeName: string; slug: string; plan: string; endedAt: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: "Your Kgosi plan has ended",
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Store on hold",
    heading: "Your plan has ended, so your store is on hold.",
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `You cancelled your ${getPlan(p.plan).name} plan, so ${p.storeName} stopped taking orders on ${dayMonth(p.endedAt)}, at the end of the month you paid for. No more money is taken.`,
      },
      { type: "paragraph", size: 15, text: "Nothing is lost. Your products, orders, customers and look are all kept. Pick a plan and your store opens again straight away." },
      { type: "button", label: "Pick a plan and reopen", href: planTab(site, p.slug) },
      { type: "paragraph", size: 14, text: "Want your data removed instead? Ask Kgosi to delete it from your dashboard." },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-store-reopened (approved 28 Dec): the unpaid charge was paid, so the
 *  store takes orders again. */
export function storeReopenedEmail(p: { name: string; storeName: string; slug: string; plan: string; amountCents: number; paidAt: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: `${p.storeName} is open again`,
    brand: { kind: "kgosi" },
    kicker: "Kgosi · Store open",
    heading: `Your store is open again, ${firstName(p.name, p.storeName)}.`,
    parts: [
      {
        type: "paragraph",
        size: 15,
        text: `PayFast took ${formatRand(p.amountCents)} for your ${getPlan(p.plan).name} plan on ${dayMonth(p.paidAt)}, so ${p.storeName} takes orders again. Your invoice and receipt come in their own email.`,
      },
      { type: "button", label: "Open your dashboard", href: `${base(site)}/dashboard/${p.slug}` },
    ],
    footer: PLAN_FOOTER,
    siteUrl: site,
  });
}

/** EM-owner-data (approved 28 Dec): a shopper's POPIA request (GR-data). The
 *  owner answers by replying: its Reply-To is the shopper's checked address.
 *  The shopper's own words, when they wrote any, follow the request
 *  (undrawn: the drawing has none). */
export function ownerDataEmail(p: { storeName: string; reference: string; email: string; asked: string; line: string; note: string; at: Date }, site: string): RenderedEmail {
  return renderEmail({
    subject: `POPIA request ${p.reference} from a shopper`,
    brand: { kind: "kgosi" },
    kicker: `${p.storeName} · POPIA request`,
    heading: "A shopper asked about their data.",
    parts: [
      { type: "paragraph", size: 15, text: `${p.email} asked ${p.storeName} ${p.asked} them, on ${dayMonthSast(p.at)}.` },
      { type: "detail", label: "Request", value: `${p.reference}, ${p.line}` },
      ...(p.note ? [{ type: "quote" as const, text: p.note }] : []),
      { type: "paragraph", size: 15, text: "Check that the request is theirs before you share or delete anything. Reply to this email and your answer goes to the shopper." },
    ],
    footer: "You keep 100% of your sales. You get this email because you have a store on Kgosi.",
    siteUrl: site,
  });
}

// --------------------------------------------------------------- queueing --

interface Owner {
  email: string;
  name: string;
}

/** Everyone who owns the store: these emails go to owners only. */
export async function storeOwners(storeId: string): Promise<Owner[]> {
  const rows = await prisma.storeMember.findMany({
    where: { storeId, role: "owner" },
    orderBy: { createdAt: "asc" },
    select: { user: { select: { email: true, name: true } } },
  });
  return rows.map((r) => r.user);
}

/** Queues one email per owner. With `once`, a key per owner keeps it to one. */
async function queueForOwners(
  storeId: string,
  kind: string,
  owners: Owner[],
  render: (o: Owner) => RenderedEmail,
  once: string | null,
  sendAfter?: Date,
): Promise<void> {
  const data = owners.map((o) => {
    const email = render(o);
    return {
      to: o.email,
      storeId,
      kind,
      subject: email.subject,
      body: email.text,
      html: email.html,
      dedupeKey: once ? `${kind}:${storeId}:${once}:${o.email.toLowerCase()}` : null,
      ...(sendAfter ? { sendAfter } : {}),
    };
  });
  if (data.length > 0) await prisma.emailOutbox.createMany({ data, skipDuplicates: true });
}

/** Sign-up (Better Auth's sendVerificationEmail): the confirm link, to the
 *  address that signed up only. It doesn't block sign-up. */
export async function queueOwnerConfirm(user: { email: string; name: string }, url: string): Promise<void> {
  const email = ownerConfirmEmail({ name: user.name, email: user.email, url }, publicUrl());
  await prisma.emailOutbox.create({ data: { to: user.email, kind: "owner_confirm", subject: email.subject, body: email.text, html: email.html } });
}

/** The store step opened the store: the welcome, once per owner. */
export async function queueOwnerWelcome(storeId: string): Promise<void> {
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { name: true, slug: true, status: true } });
  if (!store || store.status !== "open") return;
  const site = publicUrl();
  await queueForOwners(storeId, "owner_welcome", await storeOwners(storeId), (o) => ownerWelcomeEmail({ name: o.name, storeName: store.name, slug: store.slug }, site), "1");
}

/** A verified PayFast notice said a plan charge failed for the first time
 *  (chargeFailed returned true): once per charge. The retry and hold dates
 *  count from the charge's first failed try (chargeFailedAt), as the hold does. */
export async function queuePlanFailed(storeId: string): Promise<void> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true, slug: true } } } });
  if (!sub || !sub.cardAddedAt || !sub.chargeFailedAt || sub.status === "cancelled" || sub.complimentary) return;
  const site = publicUrl();
  const failedAt = sub.chargeFailedAt;
  const facts = { storeName: sub.store.name || "your store", slug: sub.store.slug, plan: sub.plan, amountCents: sub.amountCents, failedAt };
  await queueForOwners(storeId, "plan_failed", await storeOwners(storeId), (o) => planFailedEmail({ ...facts, name: o.name }, site), failedAt.toISOString());
}

export type CancelEmailKind = "paid" | "trial" | "payfast" | "trial_payfast" | "trial_unpaid";

/** A plan was cancelled: "paid" (the owner, paid month running), "trial"
 *  (the owner, in the free trial) or "payfast" (a verified PayFast notice).
 *  `until` is the day the store goes on hold. Once per cancel. */
export async function queuePlanCancelled(storeId: string, cancelledAt: Date, until: Date, kind: CancelEmailKind = "paid"): Promise<void> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true, slug: true } } } });
  if (!sub) return;
  const site = publicUrl();
  const facts = { storeName: sub.store.name || "your store", slug: sub.store.slug, plan: sub.plan, cancelledAt };
  const trialBy: Record<string, TrialCancelBy> = { trial: "owner", trial_payfast: "payfast", trial_unpaid: "unpaid" };
  const render = (o: Owner): RenderedEmail =>
    kind in trialBy
      ? planCancelledTrialEmail({ ...facts, trialEnd: until, name: o.name, by: trialBy[kind] }, site)
      : kind === "payfast"
        ? planCancelledPayfastEmail({ ...facts, openUntil: until, name: o.name }, site)
        : planCancelledEmail({ ...facts, openUntil: until, name: o.name }, site);
  const outboxKind = kind === "paid" ? "plan_cancelled" : kind === "payfast" ? "plan_cancelled_payfast" : "plan_cancelled_trial";
  await queueForOwners(storeId, outboxKind, await storeOwners(storeId), render, cancelledAt.toISOString());
}

/** An owner asked for a refund of one of the store's plan payments: the
 *  receipt of their request, to that owner only, once per payment. */
export async function queueRefundAsked(storeId: string, number: number, owner: Owner): Promise<boolean> {
  if (!Number.isSafeInteger(number) || number < 1) return false;
  const payment = await prisma.planPayment.findFirst({ where: { storeId, number }, select: { plan: true, amountCents: true, paidAt: true } });
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { name: true } });
  if (!payment || !store) return false;
  const site = publicUrl();
  await queueForOwners(storeId, "refund_asked", [owner], (o) => refundAskedEmail({ ...payment, name: o.name, storeName: store.name }, site), String(number));
  return true;
}

/** A store went on hold (holdUnpaidPlans or holdEndedPlans changed it):
 *  EM-store-onhold or EM-store-ended, once per hold. */
export async function queueStoreHeld(storeId: string, reason: "unpaid" | "ended", at: Date): Promise<void> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true, slug: true } } } });
  if (!sub) return;
  const site = publicUrl();
  const facts = { storeName: sub.store.name || "your store", slug: sub.store.slug, plan: sub.plan };
  // Once per charge (its first failed try) or per cancel.
  const key = reason === "unpaid" ? (sub.chargeFailedAt ?? at).toISOString() : (sub.cancelledAt ?? at).toISOString();
  const render = (o: Owner): RenderedEmail =>
    reason === "unpaid"
      ? storeOnHoldEmail({ ...facts, name: o.name, amountCents: sub.amountCents, heldAt: at }, site)
      : storeEndedEmail({ ...facts, name: o.name, endedAt: at }, site);
  await queueForOwners(storeId, reason === "unpaid" ? "store_onhold" : "store_ended", await storeOwners(storeId), render, key);
}

/** A store held for an unpaid charge opened again on its payment:
 *  EM-store-reopened, once per reopening. */
export async function queueStoreReopened(storeId: string, paidAt: Date): Promise<void> {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true, slug: true } } } });
  if (!sub) return;
  const site = publicUrl();
  const facts = { storeName: sub.store.name || "your store", slug: sub.store.slug, plan: sub.plan, amountCents: sub.amountCents, paidAt };
  await queueForOwners(storeId, "store_reopened", await storeOwners(storeId), (o) => storeReopenedEmail({ ...facts, name: o.name }, site), paidAt.toISOString());
}

/** A shopper's POPIA request reaches every owner of the store, with Reply-To
 *  set to the shopper's address (already checked as a real email). */
export async function queueOwnerData(storeId: string, requestId: string, p: Parameters<typeof ownerDataEmail>[0]): Promise<void> {
  const site = publicUrl();
  const owners = await storeOwners(storeId);
  const data = owners.map((o) => {
    const email = ownerDataEmail(p, site);
    return { to: o.email, storeId, kind: "owner_data", subject: email.subject, body: email.text, html: email.html, replyTo: p.email, dedupeKey: `owner_data:${requestId}:${o.email.toLowerCase()}` };
  });
  if (data.length > 0) await prisma.emailOutbox.createMany({ data, skipDuplicates: true });
}
