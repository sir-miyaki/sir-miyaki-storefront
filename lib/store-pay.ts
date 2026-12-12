// Which PayFast account a store's checkout pays into.
import type { Store } from "@prisma/client";
import { decryptSecret } from "@/lib/crypto";
import { payfastMode, platformMerchant, type MerchantCreds } from "@/lib/payfast";

export type PaySource = "own" | "kgosi_sandbox" | "none";

/** The store's own PayFast account when it has linked one. Otherwise, only
 *  while Kgosi runs in sandbox mode (staging), Kgosi's own sandbox account,
 *  so test orders can go through without real money. Never in live mode. */
export function storeMerchant(
  store: Pick<Store, "payfastMerchantId" | "payfastMerchantKey" | "payfastPassphrase" | "usePlatformSandbox">,
): { creds: MerchantCreds | null; source: PaySource } {
  const mode = payfastMode();
  if (mode === "off") return { creds: null, source: "none" };
  if (!(store.usePlatformSandbox && mode === "sandbox") && store.payfastMerchantId && store.payfastMerchantKey) {
    return {
      creds: {
        merchantId: store.payfastMerchantId,
        merchantKey: store.payfastMerchantKey,
        passphrase: decryptSecret(store.payfastPassphrase),
        mode,
      },
      source: "own",
    };
  }
  if (mode === "sandbox") {
    const platform = platformMerchant();
    if (platform) return { creds: platform, source: "kgosi_sandbox" };
  }
  return { creds: null, source: "none" };
}
