// Store tags in the Kgosi CRM (Stores' Tag picker and bulk bar, the Profile
// tag), and the bulk steps on selected rows: Add tag and Email owners. Each
// write checks its input and writes one audit entry per store in the same
// transaction. Email goes only through the outbox, only to the selected
// stores' own owners. Callers must have passed requireAdmin().
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/crm/audit";
import type { CrmWho } from "@/lib/crm/staff";
import { storeIdSchema } from "@/lib/crm/stores";
import { cleanText, MESSAGE_MAX, SEND_LIMIT, SUBJECT_MAX } from "@/lib/crm/client-actions";
import { hit, rateLimitEnabled } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";
import { ownerMessageEmail } from "@/lib/email/crm-emails";

/** The tags the drawings show, in the Tag picker's order. */
export const STORE_TAGS = [
  { id: "vip", label: "VIP" },
  { id: "setup_call", label: "Needs setup call" },
] as const;
export type StoreTagId = (typeof STORE_TAGS)[number]["id"];

/** The most stores one bulk step takes: one page of Stores. */
export const BULK_MAX = 25;

export const isStoreTag = (v: unknown): v is StoreTagId => typeof v === "string" && STORE_TAGS.some((t) => t.id === v);
export const tagLabel = (id: string) => STORE_TAGS.find((t) => t.id === id)?.label ?? "";

type Fail = { ok: false; error: string };

/** The selected store ids: well formed, no repeats, at most BULK_MAX. */
export function parseStoreIds(raw: unknown[]): string[] | null {
  const ids: string[] = [];
  for (const v of raw) {
    const p = storeIdSchema.safeParse(v);
    if (!p.success) return null;
    if (!ids.includes(p.data)) ids.push(p.data);
  }
  return ids.length >= 1 && ids.length <= BULK_MAX ? ids : null;
}

/** Each store's tags, in STORE_TAGS order. */
export async function tagsByStore(storeIds: string[]): Promise<Map<string, StoreTagId[]>> {
  const out = new Map<string, StoreTagId[]>();
  if (storeIds.length === 0) return out;
  const rows = await prisma.crmStoreTag.findMany({ where: { storeId: { in: storeIds } }, select: { storeId: true, tag: true } });
  for (const t of STORE_TAGS) {
    for (const r of rows) if (r.tag === t.id) out.set(r.storeId, [...(out.get(r.storeId) ?? []), t.id]);
  }
  return out;
}

const storeName = (s: { name: string | null; slug: string }) => s.name?.trim() || `kgosi.shop/${s.slug}`;

async function knownStores(ids: string[]) {
  const stores = await prisma.store.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, slug: true } });
  return stores.length === ids.length ? ids.map((id) => stores.find((s) => s.id === id)!) : null;
}

/** Add tag: the tag on every selected store that hasn't got it yet. */
export async function addTag(rawIds: unknown[], tag: unknown, who: CrmWho): Promise<{ ok: true; added: number } | Fail> {
  const ids = parseStoreIds(rawIds);
  if (!ids) return { ok: false, error: "Pick the stores again." };
  if (!isStoreTag(tag)) return { ok: false, error: "Pick a tag." };
  if (rateLimitEnabled() && !hit(`crm-tag:${who.actor.id}`, SEND_LIMIT).ok) return { ok: false, error: "Too many tries. Wait a minute, then try again." };
  const stores = await knownStores(ids);
  if (!stores) return { ok: false, error: "Pick the stores again." };
  const added = await prisma.$transaction(async (tx) => {
    const have = await tx.crmStoreTag.findMany({ where: { storeId: { in: ids }, tag }, select: { storeId: true } });
    let n = 0;
    for (const s of stores) {
      if (have.some((h) => h.storeId === s.id)) continue;
      await tx.crmStoreTag.create({ data: { storeId: s.id, tag, byId: who.actor.id } });
      await recordAudit(tx, { ...who, action: "store.tag_added", storeId: s.id, item: storeName(s), after: tagLabel(tag) });
      n++;
    }
    return n;
  });
  return { ok: true, added };
}

export type BulkEmailResult = { ok: true; stores: number; emails: number } | (Fail & { field?: "subject" | "message" | "send" });

/** Email owners: one message to the owners of the selected stores only. */
export async function emailOwners(rawIds: unknown[], subjectIn: unknown, messageIn: unknown, who: CrmWho): Promise<BulkEmailResult> {
  const ids = parseStoreIds(rawIds);
  if (!ids) return { ok: false, field: "send", error: "Pick the stores again." };
  const subject = cleanText(subjectIn, SUBJECT_MAX);
  const message = cleanText(messageIn, MESSAGE_MAX);
  if (subject === null) return { ok: false, field: "subject", error: "Make this shorter." };
  if (message === null) return { ok: false, field: "message", error: "Make this shorter." };
  if (!subject) return { ok: false, field: "subject", error: "Write a subject." };
  if (!message) return { ok: false, field: "message", error: "Write the message." };
  if (subject.includes("\n")) return { ok: false, field: "subject", error: "Keep the subject on one line." };
  if (rateLimitEnabled() && !hit(`crm-bulk-email:${who.actor.id}`, SEND_LIMIT).ok) return { ok: false, field: "send", error: "Too many tries. Wait a minute, then try again." };
  const stores = await knownStores(ids);
  if (!stores) return { ok: false, field: "send", error: "Pick the stores again." };
  const members = await prisma.storeMember.findMany({ where: { storeId: { in: ids }, role: "owner" }, orderBy: { createdAt: "asc" }, select: { storeId: true, user: { select: { email: true } } } });
  if (members.length === 0) return { ok: false, field: "send", error: "These stores have no owner yet." };
  const e = ownerMessageEmail({ subject, message, staffName: who.actor.name }, publicUrl());
  let emails = 0;
  let sentTo = 0;
  await prisma.$transaction(async (tx) => {
    for (const s of stores) {
      const owners = members.filter((m) => m.storeId === s.id);
      if (owners.length === 0) continue;
      for (const o of owners) {
        await tx.emailOutbox.create({ data: { to: o.user.email, storeId: s.id, kind: "owner_message", subject: e.subject, body: e.text, html: e.html } });
        emails++;
      }
      await recordAudit(tx, { ...who, action: "owner.emailed", storeId: s.id, item: storeName(s), after: subject });
      sentTo++;
    }
  });
  return { ok: true, stores: sentTo, emails };
}
