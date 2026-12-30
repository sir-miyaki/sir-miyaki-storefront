// The Kgosi CRM's Support page (CP-inbox and its states): store owners'
// questions, read and answered by Kgosi staff. Every reply is written with its
// audit entry and its email (EM-support-reply, to the owner who asked and
// nobody else) in one transaction. Server only.
import { prisma } from "@/lib/db";
import { recordAudit, type AuditActor } from "@/lib/crm/audit";
import { staffRoleLabel } from "@/lib/crm/frame";
import { firstName } from "@/lib/email/owner-emails";
import { supportAccessEmail, supportReplyEmail } from "@/lib/email/support-emails";
import type { Prisma } from "@prisma/client";
import { publicUrl } from "@/lib/secret";
import {
  MAX_REPLY,
  SUPPORT_PAGE_SIZE,
  askerLabel,
  cleanReply,
  questionIdSchema,
  type QuestionThread,
  type SupportList,
  type SupportParams,
} from "@/lib/crm/support-words";

export * from "@/lib/crm/support-words";

function searchWhere(q: string) {
  if (!q) return {};
  const has = { contains: q, mode: "insensitive" as const };
  return {
    OR: [{ subject: has }, { body: has }, { store: { name: has } }, { store: { members: { some: { role: "owner", user: { OR: [{ name: has }, { email: has }] } } } } }],
  };
}

export async function listQuestions(p: SupportParams): Promise<SupportList> {
  const base = searchWhere(p.q);
  const [rows, open, answered] = await Promise.all([
    prisma.supportQuestion.findMany({
      where: { ...base, ...(p.show === "all" ? {} : { status: p.show }) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: SUPPORT_PAGE_SIZE,
      select: { id: true, subject: true, status: true, createdAt: true, storeId: true, store: { select: { name: true } }, _count: { select: { replies: true } } },
    }),
    prisma.supportQuestion.count({ where: { ...base, status: "open" } }),
    prisma.supportQuestion.count({ where: { ...base, status: "answered" } }),
  ]);
  return {
    rows: rows.map((r) => ({
      id: r.id,
      subject: r.subject,
      storeId: r.storeId,
      storeName: r.store.name,
      status: r.status === "answered" ? "answered" : "open",
      createdAt: r.createdAt,
      replies: r._count.replies,
    })),
    counts: { all: open + answered, open, answered },
  };
}

export async function getQuestion(id: string): Promise<QuestionThread | null> {
  if (!questionIdSchema.safeParse(id).success) return null;
  const q = await prisma.supportQuestion.findUnique({
    where: { id },
    include: { store: { select: { name: true } }, replies: { orderBy: { createdAt: "asc" } } },
  });
  if (!q) return null;
  const asker = await prisma.user.findUnique({ where: { id: q.askedById }, select: { name: true } });
  const askerName = askerLabel(asker?.name, q.store.name);
  return {
    id: q.id,
    subject: q.subject,
    storeId: q.storeId,
    storeName: q.store.name,
    status: q.status === "answered" ? "answered" : "open",
    createdAt: q.createdAt,
    askerName,
    messages: [
      { id: q.id, from: "asker", name: askerName, where: q.store.name, body: q.body, at: q.createdAt },
      ...q.replies.map((r) => ({ id: r.id, from: "staff" as const, name: r.authorName, where: staffRoleLabel(r.authorRole), body: r.body, at: r.createdAt })),
    ],
  };
}

export type ReplyResult = { ok: true; askerName: string } | { ok: false; error: "empty" | "long" | "missing" };

/** "Send reply": the reply, the question marked answered, the email to the
 *  owner who asked, and the audit entry, all or nothing. */
export async function replyToQuestion(actor: AuditActor, id: string, raw: unknown, headers: Headers | null, now: Date = new Date()): Promise<ReplyResult> {
  const body = cleanReply(raw);
  if (!body) return { ok: false, error: "empty" };
  if (body.length > MAX_REPLY) return { ok: false, error: "long" };
  if (!questionIdSchema.safeParse(id).success) return { ok: false, error: "missing" };
  const q = await prisma.supportQuestion.findUnique({ where: { id }, include: { store: { select: { name: true, slug: true } } } });
  if (!q) return { ok: false, error: "missing" };
  const asker = await prisma.user.findUnique({ where: { id: q.askedById }, select: { name: true, email: true } });
  if (!asker) return { ok: false, error: "missing" };
  const askerName = askerLabel(asker.name, q.store.name);
  const email = supportReplyEmail(
    { ownerName: askerName, staffName: firstName(actor.name, "Kgosi"), subject: q.subject, askedAt: q.createdAt, question: q.body, reply: body, slug: q.store.slug },
    publicUrl(),
  );
  await prisma.$transaction(async (tx) => {
    await tx.supportReply.create({ data: { questionId: q.id, authorId: actor.id, authorName: firstName(actor.name, "Kgosi"), authorRole: actor.role, body, createdAt: now } });
    await tx.supportQuestion.update({ where: { id: q.id }, data: { status: "answered", answeredAt: now } });
    await tx.emailOutbox.create({ data: { to: asker.email, storeId: q.storeId, kind: "support_reply", subject: email.subject, body: email.text, html: email.html } });
    await recordAudit(tx, {
      actor,
      action: "support.replied",
      storeId: q.storeId,
      item: q.store.name,
      before: q.status === "answered" ? "Answered" : "Open",
      after: "Answered",
      note: q.subject,
      headers,
    });
  });
  return { ok: true, askerName };
}

/** EM-support-access: queued with `tx`, the transaction that starts support
 *  access (and writes its "support.access_opened" audit entry), one email
 *  per owner of the store. */
export async function queueSupportAccess(
  tx: Prisma.TransactionClient,
  p: { storeId: string; staffName: string; startedAt: Date; endsAt: Date },
): Promise<number> {
  const store = await tx.store.findUnique({
    where: { id: p.storeId },
    select: { name: true, members: { where: { role: "owner" }, select: { user: { select: { email: true } } } } },
  });
  if (!store) return 0;
  const email = supportAccessEmail({ staffName: firstName(p.staffName, "Kgosi"), storeName: store.name, startedAt: p.startedAt, endsAt: p.endsAt }, publicUrl());
  const data = store.members.map((m) => ({ to: m.user.email, storeId: p.storeId, kind: "support_access", subject: email.subject, body: email.text, html: email.html }));
  if (data.length) await tx.emailOutbox.createMany({ data });
  return data.length;
}
