// Which Paystack account a store's checkout pays into.
import type { Store } from "@prisma/client";
import { decryptSecret } from "@/lib/crypto";
import { keyFitsMode, paystackMode, platformPaystack, type PaystackCreds } from "@/lib/paystack";
import type { PaySource } from "@/lib/store-pay";

/** A store's saved Paystack secret key can't be opened: the key that sealed it
 *  (DATA_ENCRYPTION_KEY, or AUTH_SECRET for older values) is missing or wrong. */
export class StoredPaystackKeyUnreadable extends Error {
  constructor() {
    super("A store's saved Paystack secret key can't be opened; check DATA_ENCRYPTION_KEY.");
    this.name = "StoredPaystackKeyUnreadable";
  }
}

let warned = false;

/** Test helper: log the next unreadable key again. */
export function resetStorePaystackWarning(): void {
  warned = false;
}

/** The store's own Paystack account when it has saved a secret key that fits
 *  the mode Kgosi runs in. Otherwise, only while Kgosi runs in sandbox mode
 *  (staging), Kgosi's own Paystack test account, so test orders can go through
 *  without real money, as lib/store-pay.ts does for PayFast. Never in live mode.
 *
 *  A saved key that can't be opened, or that belongs to the other mode (a
 *  live key on staging, a test key in live), takes no payments. With `strict`
 *  (payment checks) an unreadable key throws, so a notice is answered with an
 *  error and Paystack sends it again once the key is back. */
export function storePaystack(
  store: Pick<Store, "paystackSecretKey" | "usePlatformSandbox">,
  opts: { strict?: boolean } = {},
): { creds: PaystackCreds | null; source: PaySource; unreadable?: true } {
  const mode = paystackMode();
  if (mode === "off") return { creds: null, source: "none" };
  if (!(store.usePlatformSandbox && mode === "sandbox") && store.paystackSecretKey) {
    let secretKey: string | null;
    try {
      secretKey = decryptSecret(store.paystackSecretKey);
    } catch (err) {
      if (opts.strict) throw err;
      secretKey = null;
    }
    if (secretKey === null) {
      if (opts.strict) throw new StoredPaystackKeyUnreadable();
      if (!warned) {
        warned = true;
        console.error("store pay: a saved Paystack secret key can't be opened; that store's checkout is closed");
      }
      return { creds: null, source: "own", unreadable: true };
    }
    if (!keyFitsMode(secretKey, mode)) return { creds: null, source: "own" };
    return { creds: { secretKey, mode }, source: "own" };
  }
  if (mode === "sandbox") {
    const platform = platformPaystack();
    if (platform) return { creds: platform, source: "kgosi_sandbox" };
  }
  return { creds: null, source: "none" };
}
