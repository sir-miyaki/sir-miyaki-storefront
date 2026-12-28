// Kgosi owner sign-up (approved designs FA-plan, FA-details, FA-card,
// FA-store, FA-setup): pick a plan, make the account, add the card on
// PayFast's own page, name the store, then a short setting-up screen.
//
// The card comes before the store has a name, but PayFast's card form and its
// notice are tied to a store (m_payment_id s_<store id>). So the card step
// opens a draft store: status "setup", a placeholder address (DRAFT_PREFIX)
// and no name. Shoppers never see it (lib/shop/store.ts), the owner's store
// list leaves it out, and its dashboard sends the owner back here. The store
// step names it and opens it. Each person has at most one draft at a time.
import { randomBytes } from "node:crypto";
import { Prisma, type Store, type StoreSubscription } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { awaitingCard, newSubscriptionData, refreshTrialReminder, restartTrialIfStale, shownTrialEnd } from "@/lib/billing";
import { queueOwnerWelcome } from "@/lib/email/owner-emails";
import { getPlan, isPlanId, PLANS, TRIAL_DAYS, type Plan } from "@/lib/plans";
import { slugify } from "@/lib/routes";
import { addressProblem, MAX_OWNED_STORES, STORE_KINDS, type StoreKind } from "@/lib/dashboard/stores";
import { echo, str, type FormState, type Raw } from "@/lib/dashboard/forms";
import { publicUrl } from "@/lib/secret";

export { SIGNUP_STEPS, SIGNUP_PATHS, type SignupStep } from "./signup-steps";
import { SIGNUP_PATHS, type SignupStep } from "./signup-steps";

/** A draft store's placeholder address: "new-" and ten random letters and
 *  numbers, a valid address nobody would pick. */
export const DRAFT_PREFIX = "new-";
export const DRAFT_STATUS = "setup";

export function draftSlug(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = randomBytes(10);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return `${DRAFT_PREFIX}${out}`;
}

/** The plan a step is for: the one asked for if it's open, else the first
 *  open plan. The plan step pre-selects Middle, as the design does. */
export function signupPlan(raw: string | null | undefined): Plan {
  if (isPlanId(raw) && getPlan(raw).open) return getPlan(raw);
  return PLANS.find((p) => p.id === "middle" && p.open) ?? PLANS.find((p) => p.open) ?? PLANS[0];
}

/** "Middle plan · 14 days free" (the kicker on steps 2 and 3). */
export function planKicker(plan: Plan): string {
  return `${plan.name} plan · ${TRIAL_DAYS} days free`;
}

/** A step's address with the plan, e.g. /signup/card?plan=middle. */
export function stepHref(step: SignupStep, plan?: Plan | null): string {
  return plan ? `${SIGNUP_PATHS[step]}?plan=${plan.id}` : SIGNUP_PATHS[step];
}

/** "31 December" and "31 Dec", in South African time. */
export function longDay(d: Date): string {
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "long", timeZone: "Africa/Johannesburg" });
}
export function shortDay(d: Date): string {
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).replace(".", "");
}

/** What "What do you sell?" shows for each kind. The stored kinds are
 *  unchanged; the design words the first one "Clothes and shoes". */
export const KIND_LABELS: Record<StoreKind, string> = {
  Clothing: "Clothes and shoes",
  Food: "Food",
  Beauty: "Beauty",
  Crafts: "Crafts",
  Home: "Home",
  Other: "Other",
};

// ------------------------------------------------------------------ terms --

export async function termsAccepted(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { termsAcceptedAt: true } });
  return !!user?.termsAcceptedAt;
}

/** A signed-in person ticks the box (their account was made without it, so
 *  it's asked before their first store). Keeps the first time it was ticked. */
export async function acceptTerms(userId: string, now = new Date()): Promise<void> {
  await prisma.user.updateMany({ where: { id: userId, termsAcceptedAt: null }, data: { termsAcceptedAt: now } });
}

// ----------------------------------------------------------------- drafts --

export type DraftStore = Store & { subscription: StoreSubscription | null };

/** The person's draft store, if they have one. */
export async function findDraft(userId: string): Promise<DraftStore | null> {
  const member = await prisma.storeMember.findFirst({
    where: { userId, role: "owner", store: { status: DRAFT_STATUS } },
    include: { store: { include: { subscription: true } } },
    orderBy: { createdAt: "desc" },
  });
  return member?.store ?? null;
}

export type StartDraftResult =
  | { ok: true; store: Store; subscription: StoreSubscription }
  | { ok: false; reason: "too_many" };

/** The draft store the card step's PayFast form is for: the person's own
 *  draft, else a new one. Only the plan step's own form (`changePlan`) moves
 *  a draft that is still waiting for its card to another plan; loading a page
 *  never does. Once the card is on, the plan stays as PayFast has it. A draft
 *  whose plan was cancelled before any card went on starts afresh. */
export async function startDraft(userId: string, plan: Plan, opts: { changePlan?: boolean; now?: Date } = {}): Promise<StartDraftResult> {
  const now = opts.now ?? new Date();
  let draft = await findDraft(userId);
  if (!draft) {
    try {
      draft = await prisma.$transaction(async (tx) => {
        // One person's sign-ups wait for each other here (a lock held until the
        // transaction ends), so two quick loads of the card step can't open
        // two drafts or pass the cap.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`signup-draft:${userId}`}))`;
        const owned = await tx.storeMember.findMany({ where: { userId, role: "owner" }, include: { store: true } });
        const existing = owned.find((m) => m.store.status === DRAFT_STATUS);
        if (existing) return tx.store.findUniqueOrThrow({ where: { id: existing.storeId }, include: { subscription: true } });
        if (owned.length >= MAX_OWNED_STORES) throw new TooMany();
        return tx.store.create({
          data: {
            slug: draftSlug(),
            name: "",
            status: DRAFT_STATUS,
            members: { create: { userId, role: "owner" } },
            subscription: { create: newSubscriptionData(plan.id, now) },
          },
          include: { subscription: true },
        });
      });
    } catch (err) {
      if (err instanceof TooMany) return { ok: false, reason: "too_many" };
      throw err;
    }
  }
  let sub = draft.subscription ?? (await prisma.storeSubscription.create({ data: { storeId: draft.id, ...newSubscriptionData(plan.id, now) } }));
  if (sub.status === "cancelled" && !sub.cardAddedAt) {
    // Cancelled (by the Kgosi team, or PayFast) before any card went on: a
    // fresh plan, so the owner isn't sent round to PayFast for nothing.
    await prisma.storeSubscription.updateMany({
      where: { storeId: draft.id, status: "cancelled", cardAddedAt: null },
      data: { ...newSubscriptionData(plan.id, now), cancelledAt: null, cancelledBy: null, payfastToken: null },
    });
    sub = (await prisma.storeSubscription.findUnique({ where: { storeId: draft.id } })) ?? sub;
  } else if (opts.changePlan && awaitingCard(sub) && sub.plan !== plan.id) {
    // The condition is in the update itself, so a card that has just gone on
    // file keeps the plan PayFast was given.
    await prisma.storeSubscription.updateMany({
      where: { storeId: draft.id, status: "pending_card", cardAddedAt: null },
      data: { plan: plan.id, amountCents: plan.priceCents },
    });
    sub = (await prisma.storeSubscription.findUnique({ where: { storeId: draft.id } })) ?? sub;
  }
  sub = await restartTrialIfStale(sub, now);
  return { ok: true, store: draft, subscription: sub };
}

/** PayFast usually sends the owner back a moment before its own notice
 *  arrives. Waits a little for that notice, so the store step can show the
 *  card as added; returns the plan as it then stands. */
export async function waitForCard(storeId: string, opts: { tries?: number; everyMs?: number } = {}): Promise<StoreSubscription | null> {
  const tries = opts.tries ?? 8;
  const everyMs = opts.everyMs ?? 1000;
  let sub = await prisma.storeSubscription.findUnique({ where: { storeId } });
  for (let i = 0; i < tries && sub && !sub.cardAddedAt && sub.status !== "cancelled"; i++) {
    await new Promise((r) => setTimeout(r, everyMs));
    sub = await prisma.storeSubscription.findUnique({ where: { storeId } });
  }
  return sub;
}

/** How many stores (other than a draft) the person owns. */
export async function ownedStoreCount(userId: string): Promise<number> {
  return prisma.storeMember.count({ where: { userId, role: "owner", store: { status: { not: DRAFT_STATUS } } } });
}

class TooMany extends Error {}

/** The first charge day to show: the trial's end. */
export function firstChargeDay(sub: StoreSubscription, now = new Date()): Date {
  return shownTrialEnd(sub, now);
}

// ------------------------------------------------------------- naming it --

/** The site's own host, as store addresses show it ("kgosi.shop"). */
export function siteHost(): string {
  try {
    return new URL(publicUrl()).host;
  } catch {
    return "kgosi.shop";
  }
}

/** "kgosi.shop/streetwear" or "streetwear" → "streetwear". */
export function addressSlug(raw: string, host: string): string {
  let v = raw.trim().toLowerCase();
  v = v.replace(/^https?:\/\//, "");
  if (v.startsWith(`${host.toLowerCase()}/`)) v = v.slice(host.length + 1);
  return v.replace(/\/+$/, "");
}

/** The address an owner might try when theirs is taken: the address with
 *  their first name, then with a number, that nobody uses yet. */
export async function suggestAddress(slug: string, ownerName: string): Promise<string | null> {
  const first = slugify(ownerName.split(/\s+/)[0] ?? "");
  const tries: string[] = [];
  if (first && !slug.endsWith(`-${first}`)) tries.push(`${slug}-${first}`.slice(0, 40).replace(/-+$/, ""));
  for (let n = 2; n <= 9; n++) tries.push(`${slug}-${n}`.slice(0, 40).replace(/-+$/, ""));
  const ok = tries.filter((t) => addressProblem(t) === null && !t.startsWith(DRAFT_PREFIX));
  if (ok.length === 0) return null;
  const taken = new Set((await prisma.store.findMany({ where: { slug: { in: ok } }, select: { slug: true } })).map((s) => s.slug));
  return ok.find((t) => !taken.has(t)) ?? null;
}

const nameSchema = z.object({
  name: z.string().min(1, "Give your store a name.").max(80, "Keep the name under 80 characters."),
  kind: z.enum(STORE_KINDS, { error: "Pick what your store sells." }),
});

export type NameStoreResult = { ok: true; slug: string } | ({ ok: false } & FormState);

export function takenMessage(host: string, suggestion: string | null): string {
  return suggestion
    ? `Another store already uses this address. Try ${host}/${suggestion}.`
    : "Another store already uses this address. Try another.";
}

/** Names the person's draft store, gives it its address and opens it. */
export async function nameStore(
  viewer: { id: string; name: string },
  raw: Raw,
  host: string,
): Promise<NameStoreResult> {
  const values = echo(raw);
  const draft = await findDraft(viewer.id);
  if (!draft) return { ok: false, values, message: "Your sign-up has moved on. Start again from the plan." };

  const errors: Record<string, string> = {};
  const parsed = nameSchema.safeParse({ name: str(raw, "name"), kind: str(raw, "kind") });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !errors[key]) errors[key] = issue.message;
    }
  }
  const slug = addressSlug(str(raw, "address"), host);
  const problem = slug.startsWith(DRAFT_PREFIX) ? "Pick an address of your own." : addressProblem(slug);
  if (problem) errors.address = problem;
  if (Object.keys(errors).length > 0 || !parsed.success) return { ok: false, values, errors, message: "Please fix the marked fields." };

  const taken = await prisma.store.findUnique({ where: { slug }, select: { id: true } });
  if (taken && taken.id !== draft.id) {
    return { ok: false, values, errors: { address: takenMessage(host, await suggestAddress(slug, viewer.name)) } };
  }
  try {
    // Only a store that is still this person's draft is named, so a second
    // tab can't rename a store that is already open.
    const done = await prisma.store.updateMany({
      where: { id: draft.id, status: DRAFT_STATUS },
      data: { name: parsed.data.name, slug, kind: parsed.data.kind, status: "open" },
    });
    if (done.count === 0) return { ok: false, values, message: "Your sign-up has moved on. Start again from the plan." };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, values, errors: { address: takenMessage(host, await suggestAddress(slug, viewer.name)) } };
    }
    throw err;
  }
  // The store is open: welcome its owner, and put its name in the trial
  // reminder written while it was still "your store". Neither can stop it opening.
  try {
    await queueOwnerWelcome(draft.id);
    await refreshTrialReminder(draft.id);
  } catch {
    console.error(`signup: couldn't queue the welcome email for store ${draft.id}`);
  }
  return { ok: true, slug };
}

// ------------------------------------------------------------ setting up --

export interface SetupItem {
  label: string;
  done: boolean;
}

/** What the setting-up screen lists, each checked against the store itself. */
export function setupItems(store: Pick<Store, "slug" | "status" | "colorPrimary" | "colorAccent" | "colorBackground" | "fontPairing">, hasOwner: boolean, hasPlan: boolean): SetupItem[] {
  const named = store.status !== DRAFT_STATUS && !store.slug.startsWith(DRAFT_PREFIX);
  return [
    { label: "Making your web address", done: named },
    { label: "Setting up your shop pages", done: named && store.status === "open" },
    {
      label: "Adding the shared layout and your colours",
      done: !!(store.colorPrimary && store.colorAccent && store.colorBackground && store.fontPairing),
    },
    { label: "Getting your dashboard ready", done: hasOwner && hasPlan },
  ];
}

export function setupProgress(items: SetupItem[]): number {
  return items.length === 0 ? 100 : Math.round((items.filter((i) => i.done).length / items.length) * 100);
}
