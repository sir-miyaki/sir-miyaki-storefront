// Turning a one-time claim link into store ownership.
import { redeemClaim, type ClaimResult, type Viewer } from "@/lib/platform";

export const CLAIM_MESSAGES: Record<Extract<ClaimResult, { ok: false }>["reason"], string> = {
  invalid: "This link doesn't work. Check you copied all of it, or ask the Kgosi team for a new one.",
  expired: "This link has expired. Ask the Kgosi team for a new one.",
  wrong_email: "This link was made for a different email address. Sign in with the email address the Kgosi team has for you.",
  taken: "This store already has an owner. If that's not right, contact the Kgosi team.",
};

export async function claimStore(viewer: Viewer, token: string | null | undefined): Promise<ClaimResult> {
  const t = (token ?? "").trim();
  if (!t || t.length > 200 || !/^[A-Za-z0-9_.-]+$/.test(t)) return { ok: false, reason: "invalid" };
  return redeemClaim(viewer, t);
}
