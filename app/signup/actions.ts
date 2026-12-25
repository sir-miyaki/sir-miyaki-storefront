"use server";

// Server actions of the owner sign-up steps (lib/signup.ts).
import { redirect } from "next/navigation";
import { checked, formToRaw } from "@/lib/dashboard/forms";
import { requireViewer } from "@/lib/platform";
import type { FormState } from "@/lib/dashboard/forms";
import { acceptTerms, nameStore, signupPlan, siteHost, stepHref } from "@/lib/signup";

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
