// Returns and refunds (step 12), server only.
//
// The shopper (GR-return-new): createReturn, for one of their own paid orders
// in this store (StoreOrder.shopperId from that store's session, never the
// form). One request per order (a unique key), made in one transaction with
// the order's row locked, together with EM-owner-return to each owner and
// EM-return-copy to the shopper.
//
// The owner (OR-return, OR-decline, OR-refund): every change is a
// conditional update that moves one step only (waiting -> approved |
// declined; approved -> refunding -> sent -> refunded, or back to approved
// when the refund is refused; once sent it never goes back), scoped to the store, and queues its email in the same
// transaction (a dedupeKey keeps each to once).
//
// Money: refundReturn goes through lib/shop/refund.ts refundOrder, which
// locks the order's row, checks the amount against what was paid less what
// was already refunded, moves the request approved -> refunding and writes a
// "sending" history line in the same transaction, then asks the store's own
// PayFast or Paystack (Tshepo, 1 Jan 2027: "Send it back"). Only an accepted
// refund goes on to sent -> refunded (EM-refunded). A refused or unclear
// answer goes back to approved with the failure noted (OR-refund-failed):
// nothing is marked refunded, no stock goes back, no refund email is queued.
// ORDER_CANCEL=off shuts the steps (refundsOpen()).
import { prisma } from "@/lib/db";
import { storeOwners } from "@/lib/email/owner-emails";
import { publicUrl } from "@/lib/secret";
import { CHECKED_UNCLEAR, isOpenAttempt, refundOrder, STALE_SENDING_MS, type RefundFetcher } from "./refund";
import {
  ownerReturnEmail,
  refundedEmail,
  returnApprovedEmail,
  returnCopyEmail,
  returnDeclinedEmail,
  RETURN_KINDS,
  type ReturnMailFacts,
} from "./return-emails";
import {
  cleanDeclineReason,
  cleanReturnReason,
  DECLINE_MESSAGE_MAX,
  isDone,
  linesCents,
  REFUND_NOTE_MAX,
  RETURN_LINES_MAX,
  RETURN_MESSAGE_MAX,
  type DeclineReason,
} from "./return-words";
import { isReference } from "./reference";
import { safeEmail } from "./theme";

/** Approved 28 Dec: "Make this shorter." under a field that is too long. */
export const TOO_LONG = "Make this shorter.";
/** The return steps' other error lines (undrawn on GR screens; plain stand-ins). */
export const RETURN_ERRORS = {
  lines: "Choose at least one item.",
  reason: "Choose what happened.",
  declineMessage: "Write a message.",
} as const;

const cleanId = (v: unknown) => (typeof v === "string" && /^[a-z0-9]{10,40}$/.test(v) ? v : null);
/** Text as typed, trimmed, with control characters (but line breaks) taken out. */
export function cleanText(v: unknown): string {
  return typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, "").trim() : "";
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

const RETURN_MAIL_SELECT = {
  id: true,
  storeId: true,
  reason: true,
  message: true,
  declineMessage: true,
  refundCents: true,
  refundDelivery: true,
  refundNote: true,
  refundedAt: true,
  lines: { select: { name: true, size: true, qty: true, unitCents: true }, orderBy: { id: "asc" as const } },
  order: { select: { reference: true, name: true, email: true, deliveryCents: true, paymentProvider: true } },
  store: { select: { name: true, slug: true, contactEmail: true, returnsAddress: true } },
} as const;

async function mailFacts(db: Tx, id: string) {
  const r = await db.storeReturn.findUnique({ where: { id }, select: RETURN_MAIL_SELECT });
  if (!r) return null;
  const facts: ReturnMailFacts = {
    id: r.id,
    storeName: r.store.name,
    slug: r.store.slug,
    reference: r.order.reference,
    shopper: r.order.name,
    reason: r.reason,
    message: r.message,
    lines: r.lines,
  };
  return { r, facts };
}

/** Queues one shopper email about this request, once (by kind and request). */
async function queueShopper(db: Tx, id: string, kind: (typeof RETURN_KINDS)[keyof typeof RETURN_KINDS]): Promise<number> {
  const got = await mailFacts(db, id);
  if (!got) return 0;
  const { r, facts } = got;
  const to = safeEmail(r.order.email);
  if (!to) return 0;
  const site = publicUrl();
  const mail =
    kind === RETURN_KINDS.copy
      ? returnCopyEmail(facts, site)
      : kind === RETURN_KINDS.approved
        ? returnApprovedEmail(facts, r.store.returnsAddress, site)
        : kind === RETURN_KINDS.declined
          ? returnDeclinedEmail(facts, r.declineMessage ?? "", site)
          : refundedEmail(
              facts,
              {
                cents: r.refundCents ?? 0,
                deliveryCents: r.refundDelivery ? r.order.deliveryCents : 0,
                provider: r.order.paymentProvider,
                at: r.refundedAt ?? new Date(),
                note: r.refundNote,
              },
              site,
            );
  const res = await db.emailOutbox.createMany({
    data: [{ to, storeId: r.storeId, kind, subject: mail.subject, body: mail.text, html: mail.html, dedupeKey: `${kind}:${id}`, replyTo: safeEmail(r.store.contactEmail) }],
    skipDuplicates: true,
  });
  return res.count;
}

/** EM-owner-return to each of the store's owners, once each. */
async function queueOwners(db: Tx, id: string, owners: Array<{ email: string; name: string | null }>): Promise<number> {
  const got = await mailFacts(db, id);
  if (!got || owners.length === 0) return 0;
  const site = publicUrl();
  const data = owners.map((o) => {
    const mail = ownerReturnEmail(got.facts, o.name ?? "", site);
    return {
      to: o.email,
      storeId: got.r.storeId,
      kind: RETURN_KINDS.owner,
      subject: mail.subject,
      body: mail.text,
      html: mail.html,
      dedupeKey: `${RETURN_KINDS.owner}:${id}:${o.email.toLowerCase()}`,
    };
  });
  return (await db.emailOutbox.createMany({ data, skipDuplicates: true })).count;
}

// ------------------------------------------------------------ shopper --

/** A shopper's order they may ask to return: their own, paid (or sent), in this store. */
export async function returnableOrder(storeId: string, shopperId: string, reference: string) {
  if (!isReference(reference)) return null;
  return prisma.storeOrder.findFirst({
    where: { storeId, shopperId, reference, status: { in: ["paid", "fulfilled"] }, paidAt: { not: null } },
    select: {
      id: true,
      reference: true,
      createdAt: true,
      paidAt: true,
      deliveredAt: true,
      paymentProvider: true,
      lines: { select: { id: true, name: true, size: true, qty: true, unitCents: true }, orderBy: { id: "asc" } },
      returnRequest: { select: { id: true } },
    },
  });
}

export type ReturnFormErrors = Partial<Record<"lines" | "reason" | "message" | "form", string>>;
export type CreateResult = { ok: true; id: string } | { ok: false; errors: ReturnFormErrors; exists?: boolean };

export interface ReturnInput {
  lineIds: unknown[];
  reason: unknown;
  message: unknown;
}

/** GR-return-new's "Send to the store". */
export async function createReturn(storeId: string, shopperId: string, reference: string, input: ReturnInput, now = new Date()): Promise<CreateResult> {
  const errors: ReturnFormErrors = {};
  const ids = [...new Set(input.lineIds.slice(0, RETURN_LINES_MAX).map(cleanId).filter((x): x is string => x !== null))];
  if (ids.length === 0) errors.lines = RETURN_ERRORS.lines;
  const reason = cleanReturnReason(input.reason);
  if (!reason) errors.reason = RETURN_ERRORS.reason;
  const message = cleanText(input.message);
  if (message.length > RETURN_MESSAGE_MAX) errors.message = TOO_LONG;
  if (Object.keys(errors).length > 0 || !reason) return { ok: false, errors };
  if (!isReference(reference)) return { ok: false, errors: { form: "not_found" } };
  const owners = await storeOwners(storeId);
  return prisma.$transaction(async (tx): Promise<CreateResult> => {
    // The order's row is locked: two presses at once make one request.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "StoreOrder"
      WHERE "reference" = ${reference} AND "storeId" = ${storeId} AND "shopperId" = ${shopperId}
        AND "status" IN ('paid', 'fulfilled') AND "paidAt" IS NOT NULL
      FOR UPDATE`;
    const orderId = locked[0]?.id;
    if (!orderId) return { ok: false, errors: { form: "not_found" } };
    const existing = await tx.storeReturn.findUnique({ where: { orderId }, select: { id: true } });
    if (existing) return { ok: false, errors: {}, exists: true };
    const lines = await tx.storeOrderLine.findMany({ where: { orderId, id: { in: ids } }, orderBy: { id: "asc" } });
    if (lines.length !== ids.length || lines.length === 0) return { ok: false, errors: { lines: RETURN_ERRORS.lines } };
    const created = await tx.storeReturn.create({
      data: {
        storeId,
        orderId,
        shopperId,
        reason,
        message,
        askedCents: linesCents(lines),
        createdAt: now,
        lines: { create: lines.map((l) => ({ orderLineId: l.id, productId: l.productId, name: l.name, size: l.size, unitCents: l.unitCents, qty: l.qty })) },
      },
      select: { id: true },
    });
    await queueOwners(tx, created.id, owners);
    await queueShopper(tx, created.id, RETURN_KINDS.copy);
    return { ok: true, id: created.id };
  });
}

/** GR-returns: the shopper's requests in this store, newest first. */
export async function shopperReturns(storeId: string, shopperId: string) {
  return prisma.storeReturn.findMany({
    where: { storeId, shopperId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
    select: { id: true, status: true, createdAt: true, askedCents: true, refundCents: true, order: { select: { reference: true } }, lines: { select: { qty: true } } },
  });
}

/** GR-return-sent: the shopper's request for this order. */
export async function shopperReturnFor(storeId: string, shopperId: string, reference: string) {
  if (!isReference(reference)) return null;
  return prisma.storeReturn.findFirst({
    where: { storeId, shopperId, order: { reference, storeId, shopperId } },
    select: { id: true, status: true, reason: true, lines: { select: { name: true, size: true, qty: true, unitCents: true }, orderBy: { id: "asc" } }, order: { select: { reference: true } } },
  });
}

// -------------------------------------------------------------- owner --

/** OR-returns: the store's requests on one tab, newest asked first while
 *  waiting, newest changed first when done; with both counts. */
export async function storeReturns(storeId: string, tab: "waiting" | "done") {
  const doneStatuses = ["refunded", "declined"];
  const [rows, waiting, done] = await Promise.all([
    prisma.storeReturn.findMany({
      where: { storeId, status: tab === "done" ? { in: doneStatuses } : { notIn: doneStatuses } },
      orderBy: tab === "done" ? [{ updatedAt: "desc" }, { id: "desc" }] : [{ createdAt: "desc" }, { id: "desc" }],
      take: 200,
      select: {
        id: true,
        status: true,
        reason: true,
        createdAt: true,
        askedCents: true,
        refundCents: true,
        order: { select: { reference: true, name: true } },
        lines: { select: { name: true, size: true, qty: true, unitCents: true }, orderBy: { id: "asc" } },
      },
    }),
    prisma.storeReturn.count({ where: { storeId, status: { notIn: doneStatuses } } }),
    prisma.storeReturn.count({ where: { storeId, status: { in: doneStatuses } } }),
  ]);
  return { rows, waiting, done };
}

/** One of this store's requests, with its order and each line's stock now. */
export async function storeReturn(storeId: string, id: string) {
  const clean = cleanId(id);
  if (!clean) return null;
  const r = await prisma.storeReturn.findFirst({
    where: { id: clean, storeId },
    include: {
      lines: { orderBy: { id: "asc" } },
      order: { select: { id: true, reference: true, name: true, deliveryCents: true, totalCents: true, paymentProvider: true, createdAt: true } },
    },
  });
  if (!r) return null;
  const productIds = [...new Set(r.lines.map((l) => l.productId).filter((x): x is string => Boolean(x)))];
  const products = productIds.length
    ? await prisma.storeProduct.findMany({ where: { storeId, id: { in: productIds } }, select: { id: true, stock: true, sizes: { select: { label: true, stock: true } } } })
    : [];
  const lines = r.lines.map((l) => {
    const p = products.find((x) => x.id === l.productId);
    const left = !p ? null : l.size ? (p.sizes.find((z) => z.label === l.size)?.stock ?? null) : p.stock;
    return { ...l, left };
  });
  return { ...r, lines };
}

export type StepResult = { ok: true } | { ok: false };

/** OR-return's "Approve the return". "back": EM-return-approved goes with it.
 *  "now" (refunds open only; the caller checks): no email, the refund follows. */
export async function approveReturn(storeId: string, id: string, when: "back" | "now", now = new Date()): Promise<StepResult> {
  const clean = cleanId(id);
  if (!clean) return { ok: false };
  return prisma.$transaction(async (tx): Promise<StepResult> => {
    const res = await tx.storeReturn.updateMany({ where: { id: clean, storeId, status: "waiting" }, data: { status: "approved", refundWhen: when, approvedAt: now } });
    if (res.count === 0) return { ok: false };
    if (when === "back") await queueShopper(tx, clean, RETURN_KINDS.approved);
    return { ok: true };
  });
}

export type DeclineResult = { ok: true } | { ok: false; errors?: Partial<Record<"reason" | "message", string>> };

/** OR-decline's "Send and decline": EM-return-declined goes with it. */
export async function declineReturn(storeId: string, id: string, input: { reason: unknown; message: unknown }, now = new Date()): Promise<DeclineResult> {
  const clean = cleanId(id);
  if (!clean) return { ok: false };
  const reason: DeclineReason | null = cleanDeclineReason(input.reason);
  const message = cleanText(input.message);
  const errors: Partial<Record<"reason" | "message", string>> = {};
  if (!reason) errors.reason = RETURN_ERRORS.reason;
  if (!message) errors.message = RETURN_ERRORS.declineMessage;
  else if (message.length > DECLINE_MESSAGE_MAX) errors.message = TOO_LONG;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return prisma.$transaction(async (tx): Promise<DeclineResult> => {
    const res = await tx.storeReturn.updateMany({
      where: { id: clean, storeId, status: "waiting" },
      data: { status: "declined", declineReason: reason, declineMessage: message, declinedAt: now },
    });
    if (res.count === 0) return { ok: false };
    await queueShopper(tx, clean, RETURN_KINDS.declined);
    return { ok: true };
  });
}

export interface RefundChoices {
  delivery: boolean;
  restock: boolean;
  note: unknown;
}

export type RefundResult = { ok: true } | { ok: false; reason: "not_found" | "note" | "failed" | "unknown" };

/** refundError while the company's answer is unclear (the request stays refunding). */
export const UNKNOWN_CODE = "unknown";

/** A return's own open try: "unknown", or "sending" past the safe time
 *  (STALE_SENDING_MS), which a crash can leave. */
export async function openReturnAttempt(storeId: string, returnId: string, now: Date = new Date()) {
  const a = await prisma.refundAttempt.findFirst({
    where: { storeId, returnId, kind: "return", OR: [{ state: "unknown" }, { state: "sending", createdAt: { lt: new Date(now.getTime() - STALE_SENDING_MS) } }] },
    orderBy: { createdAt: "desc" },
    select: { id: true, state: true, code: true, provider: true, createdAt: true },
  });
  return a && isOpenAttempt(a, now) ? a : null;
}

/** Refunding with no clear answer: the answer was unclear, or the try was
 *  left "sending" past the safe time. Both are worded and handled the same. */
export async function returnUnclear(storeId: string, r: { id: string; status: string; refundError: string | null }, now: Date = new Date()): Promise<boolean> {
  if (r.status !== "refunding") return false;
  if (r.refundError === UNKNOWN_CODE) return true;
  return (await openReturnAttempt(storeId, r.id, now)) !== null;
}

/** OR-refund-failed's "I refunded in {provider}" while the answer is
 *  unclear: PayFast at once (it can't be checked); Paystack only once a check
 *  of its refund list came back unclear. A clear refusal always shows it. */
export function canMarkUnclear(provider: string, attempt: { state: string; code: string | null } | null): boolean {
  if (provider !== "paystack") return true;
  return attempt !== null && attempt.state === "unknown" && attempt.code === CHECKED_UNCLEAR;
}

/** The amount: the items asked back, with the order's delivery when ticked,
 *  never more than the order's total. */
export function refundAmount(askedCents: number, deliveryCents: number, delivery: boolean, totalCents: number): number {
  return Math.max(0, Math.min(totalCents, askedCents + (delivery ? deliveryCents : 0)));
}

/** Marks a request refunded (stock back when chosen, EM-refunded queued), in
 *  one transaction, only from the step given. */
async function finishRefund(storeId: string, id: string, from: "sent" | "owner", byOwner: boolean, now: Date): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // "owner": a failed try (approved with the failure noted), or one stuck
    // in refunding or sent, which only the owner's word (or a later check)
    // resolves.
    const where =
      from === "sent"
        ? { id, storeId, status: "sent" }
        : {
            id,
            storeId,
            refundCents: { not: null },
            OR: [{ status: "approved", refundFailedAt: { not: null } }, { status: { in: ["refunding", "sent"] } }],
          };
    const row = await tx.storeReturn.findFirst({ where, select: { restock: true, lines: { select: { productId: true, size: true, qty: true } } } });
    if (!row) return false;
    const res = await tx.storeReturn.updateMany({
      where,
      data: { status: "refunded", refundedAt: now, refundedByOwner: byOwner, refundError: null, restockedAt: row.restock ? now : null },
    });
    if (res.count === 0) return false;
    if (row.restock) {
      for (const line of row.lines) {
        if (!line.productId || line.qty <= 0) continue;
        if (line.size) {
          await tx.storeProductSize.updateMany({ where: { productId: line.productId, label: line.size, product: { storeId } }, data: { stock: { increment: line.qty } } });
        }
        await tx.storeProduct.updateMany({ where: { id: line.productId, storeId }, data: { stock: { increment: line.qty } } });
      }
    }
    await queueShopper(tx, id, RETURN_KINDS.refunded);
    return true;
  });
}

/** OR-refund's "Refund R240 through PayFast" (and OR-refund-failed's Try
 *  again, with saved = true: the choices kept from the first try). `byUserId`
 *  is the owner who pressed it (the refund's history line). */
export async function refundReturn(
  storeId: string,
  id: string,
  choices: RefundChoices | "saved",
  byUserId: string,
  now = new Date(),
  fetcher?: RefundFetcher,
): Promise<RefundResult> {
  const clean = cleanId(id);
  if (!clean) return { ok: false, reason: "not_found" };
  // refunding with an unclear answer (or left sending past the safe time):
  // only Try again, which asks the company first.
  const stale = choices === "saved" && (await openReturnAttempt(storeId, clean, now)) !== null;
  const r = await prisma.storeReturn.findFirst({
    where: { id: clean, storeId, OR: [{ status: "approved" }, ...(choices === "saved" ? [{ status: "refunding", refundError: UNKNOWN_CODE }] : []), ...(stale ? [{ status: "refunding" }] : [])] },
    select: { status: true, orderId: true, askedCents: true, refundCents: true, refundDelivery: true, restock: true, refundNote: true, order: { select: { deliveryCents: true, totalCents: true } } },
  });
  if (!r) return { ok: false, reason: "not_found" };
  let data: { refundCents: number; refundDelivery: boolean; restock: boolean; refundNote: string | null };
  if (choices === "saved") {
    if (r.refundCents === null) return { ok: false, reason: "not_found" };
    data = { refundCents: r.refundCents, refundDelivery: r.refundDelivery, restock: r.restock, refundNote: r.refundNote };
  } else {
    const note = cleanText(choices.note);
    if (note.length > REFUND_NOTE_MAX) return { ok: false, reason: "note" };
    const delivery = choices.delivery && r.order.deliveryCents > 0;
    data = { refundCents: refundAmount(r.askedCents, r.order.deliveryCents, delivery, r.order.totalCents), refundDelivery: delivery, restock: choices.restock, refundNote: note || null };
  }
  const sent = await refundOrder({
    storeId,
    orderId: r.orderId,
    kind: "return",
    returnId: clean,
    byUserId,
    cents: () => data.refundCents,
    // One step, under the order's lock: approved -> refunding. A second press
    // at once finds the try in flight (or nothing to claim).
    claim: async (tx) =>
      (await tx.storeReturn.updateMany({ where: { id: clean, storeId, status: r.status === "refunding" ? "refunding" : "approved" }, data: { ...data, status: "refunding", refundError: null } })).count === 1,
    fetcher,
    now,
  });
  if (sent.ok) {
    // The money went: record that first (refunding -> sent). From here the
    // request never goes back to approved and Try again never shows, so a
    // refund can't be sent twice. If finishing fails (or the server stops),
    // it stays sent (or refunding) until the owner's "I refunded in PayFast"
    // or a later check finishes it.
    await prisma.storeReturn.updateMany({ where: { id: clean, storeId, status: "refunding" }, data: { status: "sent" } });
    await finishRefund(storeId, clean, "sent", false, now).catch(() => false);
    return { ok: true };
  }
  if (sent.reason === "unknown" || (sent.reason === "busy" && r.status === "refunding")) {
    // Neither refunded nor refused: it stays refunding (nothing refunded, no
    // stock back, no email) and blocks new tries until the company answers.
    await prisma.storeReturn.updateMany({
      where: { id: clean, storeId, status: { in: ["approved", "refunding"] } },
      data: { status: "refunding", refundFailedAt: now, refundError: UNKNOWN_CODE },
    });
    return { ok: false, reason: "unknown" };
  }
  if (sent.reason !== "failed") return { ok: false, reason: sent.reason === "over" ? "failed" : "not_found" };
  // Refused or unclear: back to approved, the failure noted, nothing refunded.
  await prisma.storeReturn.updateMany({
    where: { id: clean, storeId, status: "refunding" },
    data: { status: "approved", refundFailedAt: now, refundError: sent.code.slice(0, 40) },
  });
  return { ok: false, reason: "failed" };
}

/** OR-refund-failed's "I refunded in PayFast": the owner sent it from their
 *  own payment account; Kgosi records it (no money moves here). */
export async function markRefundedByOwner(storeId: string, id: string, now = new Date()): Promise<StepResult> {
  const clean = cleanId(id);
  if (!clean) return { ok: false };
  // While the answer is unclear, an unclear Paystack try needs a check that
  // came back unclear first (Paystack can be asked; PayFast can't).
  const r = await prisma.storeReturn.findFirst({ where: { id: clean, storeId }, select: { id: true, status: true, refundError: true, order: { select: { paymentProvider: true } } } });
  if (!r) return { ok: false };
  if (await returnUnclear(storeId, r, now)) {
    if (!canMarkUnclear(r.order.paymentProvider, await openReturnAttempt(storeId, clean, now))) return { ok: false };
  } else if (r.status === "refunding" && (await prisma.refundAttempt.count({ where: { storeId, returnId: clean, state: "sending" } })) > 0) {
    // A try still in flight (inside the safe time): wait for its answer.
    return { ok: false };
  }
  if (!(await finishRefund(storeId, clean, "owner", true, now))) return { ok: false };
  // The owner's word settles any unclear try: it no longer blocks or counts
  // twice (the request itself now counts as refunded by the owner).
  await prisma.refundAttempt.updateMany({ where: { storeId, returnId: clean, state: { in: ["unknown", "sending"] } }, data: { state: "owner", doneAt: now } });
  return { ok: true };
}

export { isDone };
