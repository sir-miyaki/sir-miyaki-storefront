// Kgosi CRM: what the Kgosi team can do to a store. Plain functions so tests
// can call them directly; the server actions in app/crm/actions.ts are thin
// wrappers that call requireAdmin() first. Every write takes the staff member
// (CrmWho) and writes its audit entry in the same transaction as the change.
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { cancelPlan, HOLD_ADMIN, newSubscriptionData, shownTrialEnd, type CancelResult } from "@/lib/billing";
import { getPlan, isPlanId, type PlanId } from "@/lib/plans";
import { newClaimToken } from "@/lib/platform";
import { slugProblem } from "@/lib/routes";
import { recordAudit } from "@/lib/crm/audit";
import type { CrmWho } from "@/lib/crm/staff";
import { storeClaimEmail } from "@/lib/email/crm-emails";
import { publicUrl } from "@/lib/secret";

const DAY = 86_400_000;
export const TRIAL_EXTENSION_DAYS = 7;

export const STORE_KINDS = [
  "Clothing",
  "Streetwear",
  "Beauty",
  "Jewellery",
  "Food and drink",
  "Home and decor",
  "Art and craft",
  "Books and stationery",
  "Other",
] as const;

export type FieldErrors = Partial<Record<"name" | "slug" | "kind" | "plan" | "ownerEmail" | "form", string>>;

/** A store id as Prisma makes them (cuid). Anything else is rejected up front. */
export const storeIdSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/, "Unknown store.");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Enter the owner's email address.")
  .max(254, "That email address is too long.")
  .email("Enter a valid email address.");

export const createStoreSchema = z.object({
  name: z.string().trim().min(2, "Give the store a name (2 to 80 characters).").max(80, "Keep the name under 80 characters."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .max(40, "Use 3 to 40 characters.")
    .superRefine((s, ctx) => {
      const problem = slugProblem(s);
      if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
    }),
  kind: z.enum(STORE_KINDS, { error: "Pick what the store sells." }),
  plan: z.string().refine(isPlanId, "Pick a plan."),
  ownerEmail: emailSchema,
  complimentary: z.boolean().default(false),
  isDemo: z.boolean().default(false),
});

export type CreateStoreInput = z.input<typeof createStoreSchema>;

export type CreateStoreResult =
  | { ok: true; storeId: string; slug: string; link: string }
  | { ok: false; errors: FieldErrors };

export function claimLink(token: string): string {
  return `${publicUrl()}/dashboard/claim?t=${encodeURIComponent(token)}`;
}

function zodErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = (issue.path[0] as keyof FieldErrors | undefined) ?? "form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Creates a store for an owner who may not have an account yet, with its
 *  plan, and returns the one-time claim link. The link's token is kept only
 *  as a hash (see newClaimToken). */
export async function createStoreForOwner(input: unknown, who: CrmWho): Promise<CreateStoreResult> {
  const parsed = createStoreSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: zodErrors(parsed.error) };
  const d = parsed.data;
  const sub = newSubscriptionData(d.plan);
  let created: { store: { id: string; slug: string }; token: string };
  try {
    created = await prisma.$transaction(async (tx) => {
      const taken = await tx.store.findUnique({ where: { slug: d.slug }, select: { id: true } });
      if (taken) throw new SlugTaken();
      const store = await tx.store.create({
        data: {
          name: d.name,
          slug: d.slug,
          kind: d.kind,
          isDemo: d.isDemo,
          pendingOwnerEmail: d.ownerEmail,
          subscription: {
            create: {
              ...sub,
              complimentary: d.complimentary,
              status: d.complimentary ? "active" : sub.status,
            },
          },
        },
        select: { id: true, slug: true },
      });
      const token = await newClaimToken(store.id, tx);
      await queueClaimEmail(tx, { storeId: store.id, to: d.ownerEmail, storeName: d.name, slug: store.slug, link: claimLink(token) });
      await recordAudit(tx, {
        ...who,
        action: "store.created",
        storeId: store.id,
        item: d.name,
        after: `kgosi.shop/${store.slug}, ${getPlan(d.plan).name}${d.complimentary ? ", complimentary" : ""}`,
      });
      return { store, token };
    });
  } catch (e) {
    if (e instanceof SlugTaken || (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) {
      return { ok: false, errors: { slug: "Another store already uses that address." } };
    }
    throw e;
  }
  return { ok: true, storeId: created.store.id, slug: created.store.slug, link: claimLink(created.token) };
}

class SlugTaken extends Error {}

/** EM-store-claim, to the address the store was made for only, through the
 *  outbox. A newer link replaces the older email's link, which stops working. */
async function queueClaimEmail(tx: Prisma.TransactionClient, p: { storeId: string; to: string; storeName: string; slug: string; link: string }): Promise<void> {
  const e = storeClaimEmail({ name: "", storeName: p.storeName, slug: p.slug, link: p.link }, publicUrl());
  await tx.emailOutbox.create({ data: { to: p.to, storeId: p.storeId, kind: "store_claim", subject: e.subject, body: e.text, html: e.html } });
}

export type ActionResult = { ok: true } | { ok: false; error: string };

/** PayFast already holds this store's charge amount and date, and changing
 *  only our copy would charge the owner something we don't show them. */
const CARD_ON_FILE =
  "This store's card is on file with PayFast, so its plan and first charge date can't be changed here yet. Cancel the plan and have the owner sign up again instead.";

async function requireSub(storeId: string) {
  return prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true } } } });
}

/** The store's name for the audit log, or its address while it has none. */
const storeItem = (store: { name: string | null; slug?: string | null }) => store.name?.trim() || (store.slug ? `kgosi.shop/${store.slug}` : "Store not named yet");

/** Moves the store to another plan; the monthly amount follows the plan. */
export async function changePlan(storeId: string, plan: string, who: CrmWho): Promise<ActionResult> {
  if (!isPlanId(plan)) return { ok: false, error: "Unknown plan." };
  const p = getPlan(plan as PlanId);
  const sub = await requireSub(storeId);
  if (!sub) return { ok: false, error: "This store has no plan." };
  if (sub.payfastToken) return { ok: false, error: CARD_ON_FILE };
  const res = await prisma.$transaction(async (tx) => {
    const r = await tx.storeSubscription.updateMany({
      where: { storeId, payfastToken: null },
      data: { plan: p.id, amountCents: p.priceCents },
    });
    if (r.count === 1) {
      await recordAudit(tx, { ...who, action: "store.plan_changed", storeId, item: storeItem(sub.store), before: getPlan(sub.plan).name, after: p.name });
    }
    return r;
  });
  return res.count === 1 ? { ok: true } : { ok: false, error: "This store has no plan." };
}

/** Pushes the trial end 7 days later (from today if it already ended). */
export async function extendTrial(storeId: string, who: CrmWho, now = new Date()): Promise<ActionResult & { trialEndsAt?: Date }> {
  const sub = await requireSub(storeId);
  if (!sub) return { ok: false, error: "This store has no plan." };
  if (sub.payfastToken) return { ok: false, error: CARD_ON_FILE };
  // A plan still waiting for its card already gets a full trial from today,
  // so the 7 days go on top of that.
  const base = Math.max(shownTrialEnd(sub, now).getTime(), now.getTime());
  const next = new Date(base + TRIAL_EXTENSION_DAYS * DAY);
  const before = shownTrialEnd(sub, now);
  const res = await prisma.$transaction(async (tx) => {
    const r = await tx.storeSubscription.updateMany({ where: { storeId, payfastToken: null }, data: { trialEndsAt: next } });
    if (r.count === 1) {
      await recordAudit(tx, { ...who, action: "store.trial_extended", storeId, item: storeItem(sub.store), before: `Trial ends ${auditDate(before)}`, after: `Trial ends ${auditDate(next)}` });
    }
    return r;
  });
  if (res.count === 0) return { ok: false, error: CARD_ON_FILE };
  return { ok: true, trialEndsAt: next };
}

/** Comps a store (no card needed) or takes the comp away. A store without a
 *  card on file goes back to waiting for one. */
export async function setComplimentary(storeId: string, on: boolean, who: CrmWho): Promise<ActionResult> {
  const sub = await requireSub(storeId);
  if (!sub) return { ok: false, error: "This store has no plan." };
  let status = sub.status;
  if (on && status === "pending_card") status = "active";
  if (!on && status === "active" && !sub.cardAddedAt) status = "pending_card";
  await prisma.$transaction(async (tx) => {
    await tx.storeSubscription.update({ where: { storeId }, data: { complimentary: on, status } });
    await recordAudit(tx, { ...who, action: "store.complimentary", storeId, item: storeItem(sub.store), before: sub.complimentary ? "Complimentary" : "Not complimentary", after: on ? "Complimentary" : "Not complimentary" });
  });
  return { ok: true };
}

export type StoreStatus = "open" | "on_hold";

const STATUS_WORDS: Record<string, string> = { open: "Open", on_hold: "On hold", setup: "Being set up" };

/** "12 Dec 2026" in South African time, for audit entries. */
function auditDate(d: Date): string {
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" });
}

export async function setStoreStatus(storeId: string, status: StoreStatus, who: CrmWho): Promise<ActionResult> {
  if (status !== "open" && status !== "on_hold") return { ok: false, error: "Unknown status." };
  // A store still in its owner's sign-up (status "setup", lib/signup.ts) has
  // no name or address yet: only the owner's own sign-up opens it.
  const holdReason = status === "on_hold" ? HOLD_ADMIN : null;
  const res = await prisma.$transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId }, select: { name: true, slug: true, status: true } });
    const r = await tx.store.updateMany({ where: { id: storeId, status: { not: "setup" } }, data: { status, holdReason } });
    if (r.count === 1 && store) {
      await recordAudit(tx, { ...who, action: "store.stage_changed", storeId, item: storeItem(store), before: STATUS_WORDS[store.status] ?? store.status, after: STATUS_WORDS[status] });
    }
    return r;
  });
  return res.count === 1 ? { ok: true } : { ok: false, error: "Unknown store." };
}

/** Cancels on behalf of the Kgosi team member, recorded as "kgosi:<userId>". */
export async function cancelStorePlan(storeId: string, who: CrmWho): Promise<CancelResult> {
  return cancelPlan(storeId, `kgosi:${who.actor.id}`, async (tx, before) => {
    const store = await tx.store.findUnique({ where: { id: storeId }, select: { name: true, slug: true } });
    await recordAudit(tx, { ...who, action: "store.cancelled", storeId, item: store ? storeItem(store) : storeId, before: getPlan(before.plan).name, after: "Cancelled" });
  });
}

export type ClaimLinkResult = { ok: true; link: string; email: string } | { ok: false; error: string };

/** A fresh claim link for a store that has no owner yet. Replaces any older
 *  link, and sets which email address may use it. */
export async function newOwnerClaimLink(storeId: string, email: unknown, who: CrmWho): Promise<ClaimLinkResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a valid email address." };
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { id: true, name: true, slug: true } });
  if (!store) return { ok: false, error: "Unknown store." };
  const owners = await prisma.storeMember.count({ where: { storeId, role: "owner" } });
  if (owners > 0) return { ok: false, error: "This store already has an owner." };
  const token = await prisma.$transaction(async (tx) => {
    await tx.store.update({ where: { id: storeId }, data: { pendingOwnerEmail: parsed.data } });
    const t = await newClaimToken(storeId, tx);
    await queueClaimEmail(tx, { storeId, to: parsed.data, storeName: store.name || "your store", slug: store.slug, link: claimLink(t) });
    // The link itself is a secret: the entry names only who it is for.
    await recordAudit(tx, { ...who, action: "store.claim_link", storeId, item: storeItem(store), after: `For ${parsed.data}` });
    return t;
  });
  return { ok: true, link: claimLink(token), email: parsed.data };
}
