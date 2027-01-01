// The Kgosi CRM audit log (CA-audit-full). Every CRM write, and every
// sensitive read (an export, a client profile), calls recordAudit() with the
// same transaction client as the change itself, so an entry exists exactly
// when the change does. The table refuses UPDATE and DELETE in the database
// (migration 20261231001200_crm_audit_log); this module only ever inserts.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { clientIp } from "@/lib/rate-limit";

/** The categories the audit log's filter chips pick (All, Money, Access,
 *  Store changes, Sign-ins, Plan prices), plus "read" for sensitive reads. */
export const AUDIT_CATEGORIES = ["money", "access", "store", "signin", "plan_price", "read"] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

/** Every action code, with the words the log shows and its category. A code
 *  that isn't here can't be written. */
export const AUDIT_ACTIONS = {
  "credit.given": { label: "Gave credit", category: "money" },
  "plan.refunded": { label: "Refunded a plan charge", category: "money" },
  "plan.refund_declined": { label: "Declined a plan refund", category: "money" },
  "payment.reminder_sent": { label: "Sent a payment reminder", category: "money" },
  "receipt.resent": { label: "Sent a receipt again", category: "money" },
  "invoice.resent": { label: "Sent an invoice again", category: "money" },
  "support.access_opened": { label: "Opened support access", category: "access" },
  "support.access_closed": { label: "Closed support access", category: "access" },
  "user.invited": { label: "Invited a person", category: "access" },
  "user.role_changed": { label: "Changed a role", category: "access" },
  "admin.claimed": { label: "Claimed the Kgosi admin role", category: "access" },
  "password.changed": { label: "Changed their password", category: "access" },
  "backup_codes.renewed": { label: "Made new backup codes", category: "access" },
  "store.created": { label: "Started a store", category: "store" },
  "store.stage_changed": { label: "Changed stage", category: "store" },
  "store.plan_changed": { label: "Changed plan", category: "store" },
  "store.trial_extended": { label: "Extended the trial", category: "store" },
  "store.complimentary": { label: "Changed complimentary", category: "store" },
  "store.cancelled": { label: "Cancelled the plan", category: "store" },
  "store.claim_link": { label: "Made a new claim link", category: "store" },
  "store.tag_added": { label: "Added a tag", category: "store" },
  "store.note_added": { label: "Added a note", category: "store" },
  "owner.emailed": { label: "Emailed the owner", category: "store" },
  "support.replied": { label: "Replied to a question", category: "store" },
  "signin.new_device": { label: "Signed in from a new device", category: "signin" },
  "signin.signed_out": { label: "Signed out a device", category: "signin" },
  "plan_price.changed": { label: "Changed a plan price", category: "plan_price" },
  "export.downloaded": { label: "Downloaded an export", category: "read" },
  "profile.opened": { label: "Opened a client profile", category: "read" },
} as const satisfies Record<string, { label: string; category: AuditCategory }>;
export type AuditAction = keyof typeof AUDIT_ACTIONS;

/** Who did it: the signed-in Kgosi staff member (from requireAdmin()). */
export interface AuditActor {
  id: string;
  name: string;
  /** "kgosi_admin" today; other staff roles later. */
  role: string;
}

export interface AuditEntryInput {
  actor: AuditActor;
  action: AuditAction;
  /** The store it touched, if any. */
  storeId?: string | null;
  /** The item's name as shown now ("Kgosi demo: Bakery", "CRM users"). */
  item: string;
  before?: string;
  after?: string;
  /** The reason given, if any. */
  note?: string;
  /** The request's headers, for the device and the masked address. */
  headers?: Headers | null;
}

/** Caps, so a long value can't fill the log. */
export const AUDIT_CAPS = { name: 120, role: 40, item: 200, value: 500, userAgent: 300, ip: 64 } as const;

const actionSchema = z.enum(Object.keys(AUDIT_ACTIONS) as [AuditAction, ...AuditAction[]]);

/** Control characters out, then cut: entries are shown as text only. */
function clean(value: string | null | undefined, max: number): string {
  return (value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

/** "102.65.••.••": the first two parts of an IPv4 address, or the first two
 *  groups of an IPv6 one. The full address is never kept. */
export function maskIp(ip: string | null | undefined): string {
  const raw = clean(ip, AUDIT_CAPS.ip).replace(/^::ffff:/i, "");
  if (!raw || raw === "unknown") return "";
  const v4 = raw.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.••.••`;
  if (raw.includes(":")) {
    const groups = raw.split(":").filter(Boolean);
    if (groups.length >= 2 && groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return `${groups[0]}:${groups[1]}:••••`;
  }
  return "";
}

/** The row as it will be written, checked and capped. Throws on an unknown
 *  action or a missing actor, so a bad call fails the whole transaction. */
export function auditRow(entry: AuditEntryInput): Prisma.CrmAuditEntryCreateInput {
  const action = actionSchema.parse(entry.action);
  const actorId = clean(entry.actor?.id, 100);
  if (!actorId) throw new Error("recordAudit needs the signed-in staff member");
  return {
    actorId,
    actorName: clean(entry.actor.name, AUDIT_CAPS.name),
    actorRole: clean(entry.actor.role, AUDIT_CAPS.role),
    action,
    category: AUDIT_ACTIONS[action].category,
    storeId: entry.storeId ? clean(entry.storeId, 100) : null,
    item: clean(entry.item, AUDIT_CAPS.item),
    before: clean(entry.before, AUDIT_CAPS.value),
    after: clean(entry.after, AUDIT_CAPS.value),
    note: clean(entry.note, AUDIT_CAPS.value),
    userAgent: clean(entry.headers?.get("user-agent"), AUDIT_CAPS.userAgent),
    ipMasked: entry.headers ? maskIp(clientIp(entry.headers)) : "",
  };
}

/** Writes one audit entry with `tx`, the transaction client of the change it
 *  records. Call it inside prisma.$transaction(async (tx) => …) so the change
 *  and its entry land together or not at all. */
export async function recordAudit(tx: Prisma.TransactionClient, entry: AuditEntryInput): Promise<{ id: string }> {
  return tx.crmAuditEntry.create({ data: auditRow(entry), select: { id: true } });
}
