"use server";
// Kgosi CRM server actions. Every one starts with requireAdmin(): the browser
// never decides who may do this. Inputs are validated; the store is looked up
// by its id and every write is scoped to it.
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/lib/crm/staff";
import { checked, text, type ClaimLinkState, type CreateStoreState } from "@/lib/crm/forms";
import {
  cancelStorePlan,
  changePlan,
  createStoreForOwner,
  extendTrial,
  newOwnerClaimLink,
  setComplimentary,
  setStoreStatus,
  storeIdSchema,
} from "@/lib/crm/stores";

function storeIdFrom(fd: FormData): string {
  const parsed = storeIdSchema.safeParse(text(fd, "storeId", 100));
  if (!parsed.success) notFound();
  return parsed.data;
}

function done(storeId: string, code: string): never {
  revalidatePath("/crm");
  revalidatePath(`/crm/stores/${storeId}/manage`);
  redirect(`/crm/stores/${storeId}/manage?done=${code}`);
}

function failed(storeId: string, code: string): never {
  redirect(`/crm/stores/${storeId}/manage?error=${code}`);
}

export async function createStoreAction(_prev: CreateStoreState, fd: FormData): Promise<CreateStoreState> {
  const { who } = await requireStaff("/crm/stores/new");
  const values = {
    name: text(fd, "name", 200),
    slug: text(fd, "slug", 100),
    kind: text(fd, "kind", 60),
    plan: text(fd, "plan", 20),
    ownerEmail: text(fd, "ownerEmail", 320),
    complimentary: checked(fd, "complimentary"),
    isDemo: checked(fd, "isDemo"),
  };
  const result = await createStoreForOwner(values, who);
  if (!result.ok) return { status: "error", errors: result.errors, values };
  revalidatePath("/crm");
  // The link is returned to this one form render only: never put in a URL, never logged.
  return { status: "created", storeId: result.storeId, slug: result.slug, link: result.link };
}

export async function changePlanAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const res = await changePlan(storeId, text(fd, "plan", 20), who);
  if (!res.ok) failed(storeId, "plan");
  done(storeId, "plan");
}

export async function extendTrialAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const res = await extendTrial(storeId, who);
  if (!res.ok) failed(storeId, "trial");
  done(storeId, "trial");
}

const onOff = z.enum(["true", "false"]);

export async function setComplimentaryAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const parsed = onOff.safeParse(text(fd, "complimentary", 10));
  if (!parsed.success) failed(storeId, "input");
  const res = await setComplimentary(storeId, parsed.data === "true", who);
  if (!res.ok) failed(storeId, "comp");
  done(storeId, "comp");
}

const storeStatus = z.enum(["open", "on_hold"]);

export async function setStoreStatusAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const parsed = storeStatus.safeParse(text(fd, "status", 20));
  if (!parsed.success) failed(storeId, "input");
  const res = await setStoreStatus(storeId, parsed.data, who);
  if (!res.ok) failed(storeId, "status");
  done(storeId, parsed.data === "on_hold" ? "hold" : "reopen");
}

export async function cancelPlanAction(fd: FormData): Promise<void> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  if (!checked(fd, "confirm")) failed(storeId, "confirm");
  const res = await cancelStorePlan(storeId, who);
  if (!res.ok) failed(storeId, "cancel");
  done(storeId, "cancel");
}

export async function newClaimLinkAction(_prev: ClaimLinkState, fd: FormData): Promise<ClaimLinkState> {
  const { who } = await requireStaff();
  const storeId = storeIdFrom(fd);
  const res = await newOwnerClaimLink(storeId, text(fd, "email", 320), who);
  if (!res.ok) return { status: "error", error: res.error };
  revalidatePath(`/crm/stores/${storeId}/manage`);
  return { status: "created", link: res.link, email: res.email };
}
