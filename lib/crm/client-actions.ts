// What the Kgosi team can do from a client profile (Profile, CI-billing,
// CI-email, CF-credit): add a note, record a credit or a refund, email the
// owner and send a receipt again. Each one checks its input, writes its
// audit entry in the same transaction as the change, and sends email only
// through the outbox, to the store's own owners. Nothing here moves money: a
// credit or a refund is recorded, and the money is sent on PayFast's own
// site. Callers must have passed requireAdmin().
import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/crm/audit";
import type { CrmWho } from "@/lib/crm/staff";
import { formatRand, getPlan, REFUND_DAYS } from "@/lib/plans";
import { publicUrl } from "@/lib/secret";
import { hit, rateLimitEnabled, type Limit } from "@/lib/rate-limit";
import { loadPlanDocument, planDocNumbers, planReceiptRows } from "@/lib/plan-documents";
import { planFailedEmail, storeOwners } from "@/lib/email/owner-emails";
import { ownerMessageEmail, planRefundedEmail, refundDeclinedEmail } from "@/lib/email/crm-emails";
import { NOTE_MAX } from "@/lib/crm/client";

const DAY = 86_400_000;
/** Emails and receipts a staff member may send: plenty for a person. */
export const SEND_LIMIT: Limit = { limit: 10, windowMs: 10 * 60_000 };
export const SUBJECT_MAX = 120;
export const MESSAGE_MAX = 2000;
export const REASON_MAX = 500;

type Fail = { ok: false; error: string };

const storeName = (s: { name: string | null; slug: string }) => s.name?.trim() || `kgosi.shop/${s.slug}`;
const limited = (who: CrmWho, kind: string) => rateLimitEnabled() && !hit(`crm-${kind}:${who.actor.id}`, SEND_LIMIT).ok;

/** Control characters out (but line breaks kept), trimmed. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  return t.length > max ? null : t;
}

export async function addNote(storeId: string, body: unknown, who: CrmWho): Promise<{ ok: true } | Fail> {
  const text = cleanText(body, NOTE_MAX);
  if (text === null) return { ok: false, error: "Make this shorter." };
  if (!text) return { ok: false, error: "Write the note first." };
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { name: true, slug: true } });
  if (!store) return { ok: false, error: "Unknown store." };
  await prisma.$transaction(async (tx) => {
    await tx.crmNote.create({ data: { storeId, authorId: who.actor.id, authorName: who.actor.name, body: text } });
    await recordAudit(tx, { ...who, action: "store.note_added", storeId, item: storeName(store), after: text });
  });
  return { ok: true };
}

/** "R575", "575", "575.50": rand in cents, or null. */
export function randToCents(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^\s*R?\s*(\d{1,6}(?:,\d{3})*)(?:\.(\d{1,2}))?\s*$/i.exec(v);
  if (!m) return null;
  return Number(m[1].replace(/,/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

export const creditSchema = z.object({
  kind: z.enum(["credit", "refund"]),
  amount: z.string().max(20),
  reason: z.string().max(4000),
  email: z.boolean(),
  payment: z.string().max(12).optional(),
});

const OVER_REFUND = "No more than the charge itself.";

type CreditReader = Pick<typeof prisma, "crmCredit">;
/** Refunds already recorded against one plan payment, in cents. */
async function refundedCents(db: CreditReader, storeId: string, paymentNumber: number): Promise<number> {
  const r = await db.crmCredit.aggregate({ where: { storeId, kind: "refund", paymentNumber }, _sum: { amountCents: true } });
  return r._sum.amountCents ?? 0;
}

export type CreditResult = { ok: true; kind: "credit" | "refund"; amountCents: number; emailed: boolean } | Fail;

/** Records a credit off the next plan charge, or a refund of one plan charge
 *  of the last REFUND_DAYS days. No payment service is called. */
export async function giveCredit(storeId: string, input: unknown, who: CrmWho, now = new Date()): Promise<CreditResult> {
  const parsed = creditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the form and try again." };
  if (limited(who, "credit")) return { ok: false, error: "Too many tries. Wait a minute, then try again." };
  const d = parsed.data;
  const reason = cleanText(d.reason, REASON_MAX);
  if (reason === null) return { ok: false, error: "Make this shorter." };
  if (!reason) return { ok: false, error: "Give the reason. It is kept in the audit log." };
  const cents = randToCents(d.amount);
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true, slug: true } } } });
  if (!sub) return { ok: false, error: "This store has no plan." };
  const month = getPlan(sub.plan).priceCents;
  if (cents === null || cents < 100) return { ok: false, error: "Enter an amount in rand, like R575." };
  if (cents > month) return { ok: false, error: "No more than one month's plan." };
  let payment: { number: number; plan: string; amountCents: number; paidAt: Date } | null = null;
  if (d.kind === "refund") {
    const number = Number(d.payment);
    payment = Number.isSafeInteger(number) && number > 0 ? await prisma.planPayment.findFirst({ where: { storeId, number }, select: { number: true, plan: true, amountCents: true, paidAt: true } }) : null;
    if (!payment || now.getTime() - payment.paidAt.getTime() > REFUND_DAYS * DAY) return { ok: false, error: "Only for charges in the last 30 days." };
    if (cents + (await refundedCents(prisma, storeId, payment.number)) > payment.amountCents) return { ok: false, error: OVER_REFUND };
  }
  const owners = d.email && d.kind === "refund" ? await storeOwners(storeId) : [];
  const site = publicUrl();
  const over = await prisma.$transaction(async (tx) => {
    // Checked again inside the transaction, so two refunds sent at once can't
    // together go over the charge. The charge's row is locked first: under
    // READ COMMITTED a plain re-read would not wait for the other refund.
    if (payment) await tx.$queryRaw`SELECT "id" FROM "PlanPayment" WHERE "storeId" = ${storeId} AND "number" = ${payment.number} FOR UPDATE`;
    if (payment && cents + (await refundedCents(tx, storeId, payment.number)) > payment.amountCents) return true;
    await tx.crmCredit.create({
      data: { storeId, kind: d.kind, amountCents: cents, paymentNumber: payment?.number ?? null, reason, emailed: owners.length > 0, byId: who.actor.id, byName: who.actor.name },
    });
    if (payment) {
      await tx.planRefundRequest.updateMany({
        where: { storeId, payment: { number: payment.number }, decision: null },
        data: { decision: "refunded", decidedAt: now, decidedBy: who.actor.id },
      });
    }
    await recordAudit(tx, {
      ...who,
      action: d.kind === "credit" ? "credit.given" : "plan.refunded",
      storeId,
      item: storeName(sub.store),
      before: d.kind === "credit" ? "Credit R0" : payment ? `${planDocNumbers(payment.number).invoice}, ${formatRand(payment.amountCents)}` : "",
      after: d.kind === "credit" ? `Credit ${formatRand(cents)}` : `Refunded ${formatRand(cents)}`,
      note: reason,
    });
    if (payment && owners.length > 0) {
      const p = payment;
      await tx.emailOutbox.createMany({
        data: owners.map((o) => {
          const e = planRefundedEmail({ name: o.name, storeName: storeName(sub.store), slug: sub.store.slug, plan: p.plan, amountCents: cents, paidAt: p.paidAt }, site);
          return { to: o.email, storeId, kind: "plan_refunded", subject: e.subject, body: e.text, html: e.html };
        }),
      });
    }
    return false;
  });
  if (over) return { ok: false, error: OVER_REFUND };
  return { ok: true, kind: d.kind, amountCents: cents, emailed: owners.length > 0 };
}

/** Declines an owner's refund request (EM-refund-declined), with an optional note. */
export async function declineRefund(storeId: string, requestId: unknown, note: unknown, who: CrmWho, now = new Date()): Promise<{ ok: true } | Fail> {
  const text = cleanText(note, REASON_MAX);
  if (text === null) return { ok: false, error: "Make this shorter." };
  if (typeof requestId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(requestId)) return { ok: false, error: "Unknown request." };
  const req = await prisma.planRefundRequest.findFirst({
    where: { id: requestId, storeId, decision: null },
    include: { payment: { select: { number: true, plan: true, amountCents: true, paidAt: true } }, store: { select: { name: true, slug: true } } },
  });
  if (!req) return { ok: false, error: "Unknown request." };
  const owner = await prisma.user.findUnique({ where: { id: req.requestedBy }, select: { email: true, name: true } });
  const site = publicUrl();
  await prisma.$transaction(async (tx) => {
    const r = await tx.planRefundRequest.updateMany({ where: { id: req.id, decision: null }, data: { decision: "declined", decidedAt: now, decidedBy: who.actor.id, decisionNote: text } });
    if (r.count !== 1) return;
    await recordAudit(tx, { ...who, action: "plan.refund_declined", storeId, item: storeName(req.store), before: `${planDocNumbers(req.payment.number).invoice}, ${formatRand(req.payment.amountCents)}`, after: "Declined", note: text });
    // Only to the owner who asked, and only while they still own the store.
    const stillOwner = owner ? await tx.storeMember.count({ where: { storeId, role: "owner", userId: req.requestedBy } }) : 0;
    if (owner && stillOwner > 0) {
      const e = refundDeclinedEmail({ name: owner.name, storeName: storeName(req.store), plan: req.payment.plan, amountCents: req.payment.amountCents, paidAt: req.payment.paidAt, askedAt: req.createdAt, note: text }, site);
      await tx.emailOutbox.create({ data: { to: owner.email, storeId, kind: "refund_declined", subject: e.subject, body: e.text, html: e.html } });
    }
  });
  return { ok: true };
}

export type EmailOwnerResult = { ok: true; to: string; emailId: string } | (Fail & { field?: "subject" | "message" | "send" });

/** CI-email: the staff member's own subject and message, to the store's owners. */
export async function emailOwner(storeId: string, subjectIn: unknown, messageIn: unknown, who: CrmWho): Promise<EmailOwnerResult> {
  const subject = cleanText(subjectIn, SUBJECT_MAX);
  const message = cleanText(messageIn, MESSAGE_MAX);
  if (subject === null) return { ok: false, field: "subject", error: "Make this shorter." };
  if (message === null) return { ok: false, field: "message", error: "Make this shorter." };
  if (!subject) return { ok: false, field: "subject", error: "Write a subject." };
  if (!message) return { ok: false, field: "message", error: "Write the message." };
  if (subject.includes("\n")) return { ok: false, field: "subject", error: "Keep the subject on one line." };
  if (limited(who, "email")) return { ok: false, field: "send", error: "Too many tries. Wait a minute, then try again." };
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { name: true, slug: true } });
  if (!store) return { ok: false, error: "Unknown store." };
  const owners = await storeOwners(storeId);
  if (owners.length === 0) return { ok: false, field: "send", error: "This store has no owner yet." };
  const e = ownerMessageEmail({ subject, message, staffName: who.actor.name }, publicUrl());
  const firstId = await prisma.$transaction(async (tx) => {
    let id = "";
    for (const o of owners) {
      const row = await tx.emailOutbox.create({ data: { to: o.email, storeId, kind: "owner_message", subject: e.subject, body: e.text, html: e.html }, select: { id: true } });
      id ||= row.id;
    }
    await recordAudit(tx, { ...who, action: "owner.emailed", storeId, item: storeName(store), after: subject });
    return id;
  });
  return { ok: true, to: owners[0].name.trim().split(/\s+/)[0] || owners[0].email, emailId: firstId };
}

export type ResendResult = { ok: true; receipt: string; to: string } | Fail;

/** CI-billing-resent: one payment's receipt (with its invoice) to the owners again. */
export async function resendReceipt(storeId: string, number: unknown, who: CrmWho): Promise<ResendResult> {
  const n = typeof number === "number" ? number : Number(number);
  if (!Number.isSafeInteger(n) || n < 1) return { ok: false, error: "Unknown payment." };
  if (limited(who, "receipt")) return { ok: false, error: "Too many tries. Wait a minute, then try again." };
  const ctx = await loadPlanDocument(storeId, n);
  if (!ctx) return { ok: false, error: "Unknown payment." };
  const owners = await storeOwners(storeId);
  if (owners.length === 0) return { ok: false, error: "This store has no owner yet." };
  const { receipt } = planDocNumbers(n);
  await prisma.$transaction(async (tx) => {
    await tx.emailOutbox.createMany({ data: planReceiptRows(storeId, ctx, owners, "plan_receipt_resent", false) });
    await recordAudit(tx, { ...who, action: "receipt.resent", storeId, item: ctx.store.name || `kgosi.shop/${ctx.store.slug}`, after: receipt });
  });
  return { ok: true, receipt, to: owners[0].name.trim().split(/\s+/)[0] || owners[0].email };
}

export type ReminderResult = { ok: true } | Fail;

/** The plan-failed email again for a store whose plan charge failed (CF-remind,
 *  "Send payment reminder"): the same words as EM-plan-failed, to the store's
 *  own owners, through the outbox. */
export function reminderEmail(sub: { plan: string; amountCents: number; chargeFailedAt: Date }, store: { name: string | null; slug: string }, ownerName: string, site = publicUrl()) {
  return planFailedEmail({ name: ownerName, storeName: store.name?.trim() || "your store", slug: store.slug, plan: sub.plan, amountCents: sub.amountCents, failedAt: sub.chargeFailedAt }, site);
}

export async function sendPaymentReminder(storeId: string, who: CrmWho): Promise<ReminderResult> {
  if (limited(who, "reminder")) return { ok: false, error: "Too many tries. Wait a minute, then try again." };
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true, slug: true } } } });
  if (!sub || !sub.chargeFailedAt || !sub.cardAddedAt || sub.status === "cancelled" || sub.complimentary) return { ok: false, error: "No failed plan charge to remind about." };
  const failedAt = sub.chargeFailedAt;
  const owners = await storeOwners(storeId);
  if (owners.length === 0) return { ok: false, error: "This store has no owner yet." };
  const site = publicUrl();
  await prisma.$transaction(async (tx) => {
    for (const o of owners) {
      const e = reminderEmail({ ...sub, chargeFailedAt: failedAt }, sub.store, o.name, site);
      await tx.emailOutbox.create({ data: { to: o.email, storeId, kind: "plan_failed_reminder", subject: e.subject, body: e.text, html: e.html } });
    }
    await recordAudit(tx, { ...who, action: "payment.reminder_sent", storeId, item: storeName(sub.store), after: `${formatRand(sub.amountCents)} charge of ${failedAt.toISOString().slice(0, 10)}` });
  });
  return { ok: true };
}
