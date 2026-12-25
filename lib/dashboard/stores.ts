// The owner's stores: listing them and opening a new one.
import { Prisma, type StoreSubscription } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { newSubscriptionData } from "@/lib/billing";
import { getPlan, isPlanId, PLANS, type Plan } from "@/lib/plans";
import type { Viewer } from "@/lib/platform";
import { slugProblem } from "@/lib/routes";
import { echo, str, zodErrors, type FormState, type Raw } from "./forms";

export const STORE_KINDS = ["Clothing", "Food", "Beauty", "Crafts", "Home", "Other"] as const;
export type StoreKind = (typeof STORE_KINDS)[number];

/** Dashboard pages that sit beside /dashboard/<slug>; a store can't use these. */
const DASHBOARD_PATHS = new Set(["new", "claim"]);

/** Most stores one person may own. */
export const MAX_OWNED_STORES = 3;

export function openPlans(): Plan[] {
  return PLANS.filter((p) => p.open);
}

/** The plan to pre-select on the new-store form: the one asked for if it's open. */
export function defaultPlanId(asked: string | null | undefined): string {
  if (isPlanId(asked) && getPlan(asked).open) return asked;
  return openPlans()[0]?.id ?? "starter";
}

export async function listViewerStores(viewer: Pick<Viewer, "id">) {
  const memberships = await prisma.storeMember.findMany({
    // A store still in sign-up (status "setup") isn't listed: it has no name
    // or dashboard until its owner finishes the sign-up steps.
    where: { userId: viewer.id, store: { status: { not: "setup" } } },
    include: { store: { include: { subscription: true } } },
    orderBy: { createdAt: "asc" },
  });
  return memberships.map((m) => ({
    role: m.role === "owner" ? ("owner" as const) : ("staff" as const),
    store: {
      id: m.store.id,
      slug: m.store.slug,
      name: m.store.name,
      status: m.store.status,
    },
    subscription: m.store.subscription,
  }));
}

export interface StatusBadge {
  label: string;
  tone: "ok" | "warn" | "danger" | "muted";
}

export function subscriptionBadge(sub: Pick<StoreSubscription, "status" | "complimentary"> | null): StatusBadge {
  if (!sub) return { label: "No plan", tone: "muted" };
  if (sub.complimentary) return { label: "Covered by Kgosi", tone: "ok" };
  switch (sub.status) {
    case "pending_card":
      return { label: "Card needed", tone: "warn" };
    case "trialing":
      return { label: "Free trial", tone: "ok" };
    case "active":
      return { label: "Active", tone: "ok" };
    case "cancelled":
      return { label: "Cancelled", tone: "danger" };
    default:
      return { label: sub.status, tone: "muted" };
  }
}

const createSchema = z.object({
  name: z.string().min(1, "Give your store a name.").max(80, "Keep the name under 80 characters."),
  slug: z.string().superRefine((v, ctx) => {
    const problem = slugProblem(v) ?? (DASHBOARD_PATHS.has(v) ? "That address is taken by a Kgosi page. Try another." : null);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  }),
  kind: z.enum(STORE_KINDS, { error: "Pick what your store sells." }),
  plan: z.string().refine((v) => isPlanId(v) && getPlan(v).open, "Pick a plan that is open for sign-up."),
});

export type CreateStoreResult = { ok: true; slug: string } | ({ ok: false } & FormState);

/** Opens a new store for the viewer: the store, the viewer as owner and a plan
 *  waiting for a card, all in one transaction. */
export async function createStore(viewer: Pick<Viewer, "id">, raw: Raw): Promise<CreateStoreResult> {
  const values = echo(raw);
  const parsed = createSchema.safeParse({
    name: str(raw, "name"),
    slug: str(raw, "slug").toLowerCase(),
    kind: str(raw, "kind"),
    plan: str(raw, "plan"),
  });
  if (!parsed.success) {
    return { ok: false, errors: zodErrors(parsed.error), values, message: "Please fix the marked fields." };
  }
  const input = parsed.data;

  const owned = await prisma.storeMember.count({ where: { userId: viewer.id, role: "owner" } });
  if (owned >= MAX_OWNED_STORES) {
    return { ok: false, values, message: `You can own up to ${MAX_OWNED_STORES} stores. Ask the Kgosi team if you need more.` };
  }
  const existing = await prisma.store.findUnique({ where: { slug: input.slug }, select: { id: true } });
  if (existing) {
    return { ok: false, values, errors: { slug: "That address is taken. Try another." }, message: "Please fix the marked fields." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Re-count inside the transaction so two quick submits can't pass the cap.
      const again = await tx.storeMember.count({ where: { userId: viewer.id, role: "owner" } });
      if (again >= MAX_OWNED_STORES) throw new CapReached();
      await tx.store.create({
        data: {
          slug: input.slug,
          name: input.name,
          kind: input.kind,
          members: { create: { userId: viewer.id, role: "owner" } },
          subscription: { create: newSubscriptionData(input.plan) },
        },
      });
    });
  } catch (err) {
    if (err instanceof CapReached) {
      return { ok: false, values, message: `You can own up to ${MAX_OWNED_STORES} stores. Ask the Kgosi team if you need more.` };
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, values, errors: { slug: "That address is taken. Try another." }, message: "Please fix the marked fields." };
    }
    throw err;
  }
  return { ok: true, slug: input.slug };
}

class CapReached extends Error {}
