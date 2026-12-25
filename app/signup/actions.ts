"use server";

// Server actions of the owner sign-up steps (lib/signup.ts).
import { redirect } from "next/navigation";
import { checked, formToRaw } from "@/lib/dashboard/forms";
import { requireViewer } from "@/lib/platform";
import { acceptTerms, signupPlan, stepHref } from "@/lib/signup";

/** A signed-in person ticks the terms box (step 2), then goes to the card. */
export async function acceptTermsAction(form: FormData): Promise<void> {
  const raw = formToRaw(form);
  const plan = signupPlan(typeof raw.plan === "string" ? raw.plan : null);
  const viewer = await requireViewer(stepHref(2, plan));
  if (!checked(raw, "acceptTerms") && raw.acceptTerms !== "yes") redirect(`${stepHref(2, plan)}&terms=needed`);
  await acceptTerms(viewer.id);
  redirect(stepHref(3, plan));
}
