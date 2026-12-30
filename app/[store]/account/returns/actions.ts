"use server";
// GR-return-new's "Send to the store" (step 12). The shopper comes from this
// store's session (requireShopper), never the form; the order must be their
// own paid order in this store (lib/shop/returns.ts createReturn). A few
// requests per shopper in ten minutes: each one emails the store's owners.
// Next's server actions check the Origin header (CSRF).
import { goTo } from "@/lib/dashboard/go-to";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { createReturn } from "@/lib/shop/returns";
import { refundsOpen } from "@/lib/shop/refunds-open";
import { requireShopper } from "@/lib/shop/shopper-auth";
import { returnNewPath, returnSentPath, returnsPath } from "@/lib/shop/shopper-paths";

export async function sendReturnAction(slugArg: string, referenceArg: string, form: FormData) {
  const slug = String(slugArg);
  const reference = String(referenceArg).slice(0, 40);
  const back = returnNewPath(slug, reference);
  // Shut with refunds: does nothing (the page answers 404).
  if (!refundsOpen()) return goTo(back);
  const shopper = await requireShopper(slug, back);
  if (rateLimitEnabled() && !hit(`return-ask:${shopper.id}`, LIMITS.returnAsk).ok) return goTo(`${back}&e=busy`);
  const res = await createReturn(shopper.storeId, shopper.id, reference, { lineIds: form.getAll("line"), reason: form.get("reason"), message: form.get("message") });
  if (res.ok || res.exists) return goTo(returnSentPath(slug, reference));
  if (res.errors.form) return goTo(returnsPath(slug));
  const e = [res.errors.lines ? "lines" : "", res.errors.reason ? "reason" : "", res.errors.message ? "long" : ""].filter(Boolean).join(",");
  return goTo(`${back}&e=${e}`);
}
