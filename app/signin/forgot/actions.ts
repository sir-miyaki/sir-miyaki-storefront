"use server";
// KW-forgot's "Send reset link" and KW-forgot-sent's "Send it again". The
// answer never says whether the address has an account (lib/password-reset.ts).
import { headers } from "next/headers";
import { requestReset } from "@/lib/password-reset";

export type ForgotState = { sentTo: string | null; error: string | null };

export async function forgotAction(_prev: ForgotState, form: FormData): Promise<ForgotState> {
  const res = await requestReset(form.get("email"), await headers());
  return res.ok ? { sentTo: res.email, error: null } : { sentTo: null, error: res.error };
}
