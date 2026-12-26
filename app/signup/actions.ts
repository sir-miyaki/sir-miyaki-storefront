"use server";

// Server actions of the owner sign-up steps (lib/signup.ts).
import { redirect } from "next/navigation";
import { checked, formToRaw } from "@/lib/dashboard/forms";
import { requireViewer } from "@/lib/platform";
import type { FormState } from "@/lib/dashboard/forms";
import { acceptTerms, nameStore, signupPlan, siteHost, startDraft, stepHref, termsAccepted } from "@/lib/signup";

/** A signed-in person ticks the terms box (step 2), then goes to the card. */
export async function acceptTermsAction(form: FormData): Promise<void> {
  const raw = formToRaw(form);
  const plan = signupPlan(typeof raw.plan === "string" ? raw.plan : null);
  const viewer = await requireViewer(stepHref(2, plan));
  if (!checked(raw, "acceptTerms") && raw.acceptTerms !== "yes") redirect(`${stepHref(2, plan)}&terms=needed`);
  await acceptTerms(viewer.id);
  redirect(stepHref(3, plan));
}

/** Step 4: names the draft store and opens it, then the setting-up screen. */
export async function nameStoreAction(_prev: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer(stepHref(4));
  const result = await nameStore(viewer, formToRaw(form), siteHost());
  if (!result.ok) return result;
  redirect(`${stepHref(5)}?store=${encodeURIComponent(result.slug)}`);
}

/** Step 1 for someone signed in: keeps the plan they picked on their draft
 *  store (opening one if needed), then the card. A plan only ever changes
 *  here, from this form, never from loading a page. */
export async function choosePlanAction(form: FormData): Promise<void> {
  const raw = formToRaw(form);
  const plan = signupPlan(typeof raw.plan === "string" ? raw.plan : null);
  const viewer = await requireViewer(stepHref(1, plan));
  if (!(await termsAccepted(viewer.id))) redirect(stepHref(2, plan));
  await startDraft(viewer.id, plan, { changePlan: true });
  redirect(stepHref(3, plan));
}
