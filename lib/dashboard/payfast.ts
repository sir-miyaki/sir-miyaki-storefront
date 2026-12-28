// An owner's PayFast link (owner only: callers check the owner first, as for
// every dashboard change). The passphrase is write-only: it is checked with
// PayFast, encrypted on save and never sent back to the browser or logged.
// These are the steps behind the approved FC-* Payments screens.
import type { Store } from "@prisma/client";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { payfastMode, pingPayfast, type StatusFetcher } from "@/lib/payfast";
import type { PayfastProblem } from "@/lib/dashboard/payfast-words";

/** What the Payments screens may show about PayFast. No passphrase, ever. */
export interface PayfastView {
  merchantId: string;
  linkedAt: Date | null;
}

export function payfastView(store: Pick<Store, "payfastMerchantId" | "payfastLinkedAt">): PayfastView {
  return { merchantId: store.payfastMerchantId ?? "", linkedAt: store.payfastLinkedAt };
}

/** `switched` is false when the store's checkout stays on a linked Paystack:
 *  then the details are saved and the owner confirms the switch (PS-switch). */
export type PayfastLinkResult = { ok: true; switched: boolean } | { ok: false; reason: PayfastProblem };

const MERCHANT_ID = /^\d{8,20}$/;
const MERCHANT_KEY = /^[A-Za-z0-9]{1,40}$/;

/** Checks the details with PayFast and, only if they pass, saves them and
 *  moves the store's checkout to PayFast. Nothing is saved when a check fails. */
export async function linkPayfast(
  store: Pick<Store, "id" | "paymentProvider" | "paystackSecretKey" | "paystackLinkedAt">,
  input: { merchantId: string; merchantKey: string; passphrase: string },
  opts: { fetcher?: StatusFetcher; now?: Date } = {},
): Promise<PayfastLinkResult> {
  const mode = payfastMode();
  if (mode === "off") return { ok: false, reason: "unavailable" };
  const merchantId = input.merchantId.trim();
  const merchantKey = input.merchantKey.trim();
  const passphrase = input.passphrase.trim();
  if (!MERCHANT_ID.test(merchantId)) return { ok: false, reason: "bad_merchant_id" };
  if (!MERCHANT_KEY.test(merchantKey)) return { ok: false, reason: "missing_key" };
  // PayFast allows no API call without a passphrase, so none can be checked.
  if (!passphrase || passphrase.length > 100 || /[\r\n]/.test(passphrase)) return { ok: false, reason: "bad_passphrase" };
  const check = await pingPayfast({ merchantId, passphrase, mode, fetcher: opts.fetcher, now: opts.now });
  if (!check.ok) return check;
  // Only a store with no linked company moves to PayFast here. A store on a
  // linked Paystack keeps it until the owner says yes on the switch screen.
  const onPaystack = store.paymentProvider === "paystack" && Boolean(store.paystackSecretKey && store.paystackLinkedAt);
  await prisma.store.update({
    where: { id: store.id },
    data: {
      payfastMerchantId: merchantId,
      payfastMerchantKey: merchantKey,
      payfastPassphrase: encryptSecret(passphrase),
      payfastLinkedAt: opts.now ?? new Date(),
      ...(onPaystack ? {} : { paymentProvider: "payfast" }),
    },
  });
  return { ok: true, switched: !onPaystack };
}
