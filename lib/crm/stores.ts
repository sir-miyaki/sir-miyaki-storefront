// Kgosi CRM: what the Kgosi team can do to a store. Plain functions so tests
// can call them directly; the server actions in app/crm/actions.ts are thin
// wrappers that call requireAdmin() first.
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { cancelPlan, HOLD_ADMIN, newSubscriptionData, shownTrialEnd, type CancelResult } from "@/lib/billing";
import { getPlan, isPlanId, type PlanId } from "@/lib/plans";
import { newClaimToken } from "@/lib/platform";
import { slugProblem } from "@/lib/routes";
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
export async function createStoreForOwner(input: unknown): Promise<CreateStoreResult> {
  const parsed = createStoreSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: zodErrors(parsed.error) };
  const d = parsed.data;
  const sub = newSubscriptionData(d.plan);
  let store: { id: string; slug: string };
  try {
    store = await prisma.$transaction(async (tx) => {
      const taken = await tx.store.findUnique({ where: { slug: d.slug }, select: { id: true } });
      if (taken) throw new SlugTaken();
      return tx.store.create({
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
    });
  } catch (e) {
    if (e instanceof SlugTaken || (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) {
      return { ok: false, errors: { slug: "Another store already uses that address." } };
    }
    throw e;
  }
  const token = await newClaimToken(store.id);
  return { ok: true, storeId: store.id, slug: store.slug, link: claimLink(token) };
}

class SlugTaken extends Error {}

export type ActionResult = { ok: true } | { ok: false; error: string };

/** PayFast already holds this store's charge amount and date, and changing
 *  only our copy would charge the owner something we don't show them. */
const CARD_ON_FILE =
  "This store's card is on file with PayFast, so its plan and first charge date can't be changed here yet. Cancel the plan and have the owner sign up again instead.";

async function requireSub(storeId: string) {
  return prisma.storeSubscription.findUnique({ where: { storeId } });
}

/** Moves the store to another plan; the monthly amount follows the plan. */
export async function changePlan(storeId: string, plan: string): Promise<ActionResult> {
  if (!isPlanId(plan)) return { ok: false, error: "Unknown plan." };
  const p = getPlan(plan as PlanId);
  const sub = await requireSub(storeId);
  if (!sub) return { ok: false, error: "This store has no plan." };
  if (sub.payfastToken) return { ok: false, error: CARD_ON_FILE };
  const res = await prisma.storeSubscription.updateMany({
    where: { storeId, payfastToken: null },
    data: { plan: p.id, amountCents: p.priceCents },
  });
  return res.count === 1 ? { ok: true } : { ok: false, error: "This store has no plan." };
}

/** Pushes the trial end 7 days later (from today if it already ended). */
export async function extendTrial(storeId: string, now = new Date()): Promise<ActionResult & { trialEndsAt?: Date }> {
  const sub = await requireSub(storeId);
  if (!sub) return { ok: false, error: "This store has no plan." };
  if (sub.payfastToken) return { ok: false, error: CARD_ON_FILE };
  // A plan still waiting for its card already gets a full trial from today,
  // so the 7 days go on top of that.
  const base = Math.max(shownTrialEnd(sub, now).getTime(), now.getTime());
  const next = new Date(base + TRIAL_EXTENSION_DAYS * DAY);
  const res = await prisma.storeSubscription.updateMany({ where: { storeId, payfastToken: null }, data: { trialEndsAt: next } });
  if (res.count === 0) return { ok: false, error: CARD_ON_FILE };
  return { ok: true, trialEndsAt: next };
}

/** Comps a store (no card needed) or takes the comp away. A store without a
 *  card on file goes back to waiting for one. */
export async function setComplimentary(storeId: string, on: boolean): Promise<ActionResult> {
  const sub = await requireSub(storeId);
  if (!sub) return { ok: false, error: "This store has no plan." };
  let status = sub.status;
  if (on && status === "pending_card") status = "active";
  if (!on && status === "active" && !sub.cardAddedAt) status = "pending_card";
  await prisma.storeSubscription.update({ where: { storeId }, data: { complimentary: on, status } });
  return { ok: true };
}

export type StoreStatus = "open" | "on_hold";

export async function setStoreStatus(storeId: string, status: StoreStatus): Promise<ActionResult> {
  if (status !== "open" && status !== "on_hold") return { ok: false, error: "Unknown status." };
  // A store still in its owner's sign-up (status "setup", lib/signup.ts) has
  // no name or address yet: only the owner's own sign-up opens it.
  const holdReason = status === "on_hold" ? HOLD_ADMIN : null;
  const res = await prisma.store.updateMany({ where: { id: storeId, status: { not: "setup" } }, data: { status, holdReason } });
  return res.count === 1 ? { ok: true } : { ok: false, error: "Unknown store." };
}

/** Cancels on behalf of the Kgosi team member, recorded as "kgosi:<userId>". */
export async function cancelStorePlan(storeId: string, adminId: string): Promise<CancelResult> {
  return cancelPlan(storeId, `kgosi:${adminId}`);
}

export type ClaimLinkResult = { ok: true; link: string; email: string } | { ok: false; error: string };

/** A fresh claim link for a store that has no owner yet. Replaces any older
 *  link, and sets which email address may use it. */
export async function newOwnerClaimLink(storeId: string, email: unknown): Promise<ClaimLinkResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a valid email address." };
  const store = await prisma.store.findUnique({ where: { id: storeId }, select: { id: true } });
  if (!store) return { ok: false, error: "Unknown store." };
  const owners = await prisma.storeMember.count({ where: { storeId, role: "owner" } });
  if (owners > 0) return { ok: false, error: "This store already has an owner." };
  await prisma.store.update({ where: { id: storeId }, data: { pendingOwnerEmail: parsed.data } });
  const token = await newClaimToken(storeId);
  return { ok: true, link: claimLink(token), email: parsed.data };
}
