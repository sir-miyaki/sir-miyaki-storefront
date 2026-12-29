"use server";
// KW-reset's "Save new password". The token comes from the email's link and
// works once; the new password ends every other sign-in and signs in here.
import { headers } from "next/headers";
import { goTo } from "@/lib/dashboard/go-to";
import { resetWithToken, type ResetErrors } from "@/lib/password-reset";
import { EXPIRED_PATH } from "@/lib/email/account-emails";

export type ResetState = { errors: ResetErrors };

const DONE_PATH = "/signin/reset/done";

function text(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v : "";
}

export async function resetAction(_prev: ResetState, form: FormData): Promise<ResetState | { target: string }> {
  const res = await resetWithToken(form.get("token"), text(form, "next"), text(form, "again"), await headers());
  if (!res.ok) {
    if ("expired" in res) return goTo(EXPIRED_PATH);
    return { errors: res.errors };
  }
  // Two-step sign-in is on: the code first (KW-2fa), then the done page.
  return goTo(res.twoStep ? `/signin/two-step?next=${encodeURIComponent(DONE_PATH)}` : DONE_PATH);
}
