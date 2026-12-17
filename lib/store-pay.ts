// Which PayFast account a store's checkout pays into.
import type { Store } from "@prisma/client";
import { decryptSecret } from "@/lib/crypto";
import { payfastMode, platformMerchant, type MerchantCreds } from "@/lib/payfast";

export type PaySource = "own" | "kgosi_sandbox" | "none";

/** A store's saved PayFast passphrase can't be opened: the key that sealed it
 *  (DATA_ENCRYPTION_KEY, or AUTH_SECRET for older values) is missing or wrong. */
export class StoredPassphraseUnreadable extends Error {
  constructor() {
    super("A store's saved PayFast passphrase can't be opened; check DATA_ENCRYPTION_KEY.");
    this.name = "StoredPassphraseUnreadable";
  }
}

let warned = false;

/** Test helper: log the next unreadable passphrase again. */
export function resetStorePayWarning(): void {
  warned = false;
}

/** The store's own PayFast account when it has linked one. Otherwise, only
 *  while Kgosi runs in sandbox mode (staging), Kgosi's own sandbox account,
 *  so test orders can go through without real money. Never in live mode.
 *
 *  When the store's saved passphrase can't be opened, the store takes no
 *  payments (creds is null, unreadable is true) instead of signing with the
 *  wrong passphrase.
 *  With `strict` (payment notices) it throws, so the notice is answered with
 *  an error and PayFast sends it again once the key is back. */
export function storeMerchant(
  store: Pick<Store, "payfastMerchantId" | "payfastMerchantKey" | "payfastPassphrase" | "usePlatformSandbox">,
  opts: { strict?: boolean } = {},
): { creds: MerchantCreds | null; source: PaySource; unreadable?: true } {
  const mode = payfastMode();
  if (mode === "off") return { creds: null, source: "none" };
  if (!(store.usePlatformSandbox && mode === "sandbox") && store.payfastMerchantId && store.payfastMerchantKey) {
    let passphrase: string | null;
    try {
      passphrase = decryptSecret(store.payfastPassphrase);
    } catch (err) {
      // A key set up wrongly in production: notices fail loudly, pages close checkout.
      if (opts.strict) throw err;
      passphrase = null;
    }
    if (store.payfastPassphrase && passphrase === null) {
      if (opts.strict) throw new StoredPassphraseUnreadable();
      if (!warned) {
        warned = true;
        console.error("store pay: a saved PayFast passphrase can't be opened; that store's checkout is closed");
      }
      return { creds: null, source: "own", unreadable: true };
    }
    return {
      creds: {
        merchantId: store.payfastMerchantId,
        merchantKey: store.payfastMerchantKey,
        passphrase,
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
