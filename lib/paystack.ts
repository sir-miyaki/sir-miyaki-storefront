// Paystack: starts a payment on Paystack's hosted checkout, asks Paystack
// whether a payment really went through, and checks the signature on its
// payment notices (webhooks). The card is only ever typed on Paystack's page;
// nothing here moves money on its own. Test mode first: a store's secret key
// must match the mode Kgosi runs in (sk_test_ in sandbox, sk_live_ in live).
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type PaystackMode = "sandbox" | "live" | "off";

export interface PaystackCreds {
  secretKey: string;
  mode: Exclude<PaystackMode, "off">;
}

export const PAYSTACK_API = "https://api.paystack.co";

/** Paystack's published addresses for payment notices (test and live). */
export const PAYSTACK_WEBHOOK_IPS = ["52.31.139.75", "52.49.173.169", "52.214.14.220"] as const;

export function paystackMode(): PaystackMode {
  const value = (process.env.PAYSTACK_MODE ?? "").trim().toLowerCase();
  return value === "sandbox" || value === "live" ? value : "off";
}

const KEY_RE = /^sk_(test|live)_[A-Za-z0-9]{16,128}$/;

/** A secret key that is well formed and belongs to the mode Kgosi runs in. */
export function keyFitsMode(secretKey: string, mode: PaystackCreds["mode"]): boolean {
  const m = KEY_RE.exec(secretKey);
  if (!m) return false;
  return mode === "live" ? m[1] === "live" : m[1] === "test";
}

/** Kgosi's own Paystack test account, for demo-store test checkouts on
 *  staging. Never used in live mode. */
export function platformPaystack(): PaystackCreds | null {
  if (paystackMode() !== "sandbox") return null;
  const secretKey = (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
  if (!keyFitsMode(secretKey, "sandbox")) return null;
  return { secretKey, mode: "sandbox" };
}

export type Fetcher = (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Paystack accepts letters, numbers, "-", "." and "=" in a reference. */
const REFERENCE_RE = /^[A-Za-z0-9.=-]{1,100}$/;

export function isPaystackReference(value: string): boolean {
  return REFERENCE_RE.test(value);
}

/** Only Paystack's own hosted checkout is a place we send shoppers to. */
export function isCheckoutUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "checkout.paystack.com" && url.port === "" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function headers(creds: PaystackCreds): Record<string, string> {
  return { authorization: `Bearer ${creds.secretKey}`, "content-type": "application/json", accept: "application/json" };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export type InitResult = { ok: true; authorizationUrl: string } | { ok: false; reason: string };

/** Starts one Paystack payment and returns the hosted checkout page. */
export async function initializeTransaction(opts: {
  creds: PaystackCreds;
  email: string;
  amountCents: number;
  reference: string;
  callbackUrl: string;
  fetcher?: Fetcher;
}): Promise<InitResult> {
  const { creds, email, amountCents, reference, callbackUrl } = opts;
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return { ok: false, reason: "bad_amount" };
  if (!isPaystackReference(reference)) return { ok: false, reason: "bad_reference" };
  const fetcher = opts.fetcher ?? (fetch as unknown as Fetcher);
  let body: unknown;
  try {
    const res = await fetcher(`${PAYSTACK_API}/transaction/initialize`, {
      method: "POST",
      headers: headers(creds),
      body: JSON.stringify({
        email,
        amount: amountCents,
        currency: "ZAR",
        reference,
        callback_url: callbackUrl,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    body = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, reason: `http_${res.status}` };
  } catch {
    return { ok: false, reason: "network" };
  }
  if (!isObject(body) || body.status !== true || !isObject(body.data)) return { ok: false, reason: "bad_response" };
  const url = body.data.authorization_url;
  if (typeof url !== "string" || !isCheckoutUrl(url)) return { ok: false, reason: "bad_checkout_url" };
  if (body.data.reference !== undefined && body.data.reference !== reference) return { ok: false, reason: "wrong_reference" };
  return { ok: true, authorizationUrl: url };
}

export interface VerifiedTransaction {
  /** Paystack's transaction status: "success", "failed", "abandoned", "ongoing", "pending", "reversed", … */
  status: string;
  reference: string;
  amountCents: number;
  /** The amount asked for, when Paystack reports it apart from the amount
   *  charged (when the owner passes Paystack's fee on to shoppers). */
  requestedCents: number | null;
  currency: string;
  id: string | null;
}

export type VerifyResult = { ok: true; transaction: VerifiedTransaction } | { ok: false; reason: string };

/** Asks Paystack, with the store's own secret key, how a payment stands. */
export async function verifyTransaction(opts: {
  creds: PaystackCreds;
  reference: string;
  fetcher?: Fetcher;
}): Promise<VerifyResult> {
  const { creds, reference } = opts;
  if (!isPaystackReference(reference)) return { ok: false, reason: "bad_reference" };
  const fetcher = opts.fetcher ?? (fetch as unknown as Fetcher);
  let body: unknown;
  try {
    const res = await fetcher(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`, {
      method: "GET",
      headers: headers(creds),
      signal: AbortSignal.timeout(10_000),
    });
    body = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, reason: `http_${res.status}` };
  } catch {
    return { ok: false, reason: "network" };
  }
  if (!isObject(body) || body.status !== true || !isObject(body.data)) return { ok: false, reason: "bad_response" };
  const d = body.data;
  if (typeof d.status !== "string" || typeof d.reference !== "string" || typeof d.currency !== "string") {
    return { ok: false, reason: "bad_response" };
  }
  if (typeof d.amount !== "number" || !Number.isSafeInteger(d.amount)) return { ok: false, reason: "bad_response" };
  const id = typeof d.id === "number" || typeof d.id === "string" ? String(d.id).slice(0, 64) : null;
  const requestedCents = typeof d.requested_amount === "number" && Number.isSafeInteger(d.requested_amount) ? d.requested_amount : null;
  return {
    ok: true,
    transaction: { status: d.status, reference: d.reference, amountCents: d.amount, requestedCents, currency: d.currency.toUpperCase(), id },
  };
}

/** Paystack's notice signature: hex HMAC-SHA512 of the raw body, keyed with
 *  the account's secret key (the X-Paystack-Signature header). */
export function webhookSignatureOk(rawBody: string, signature: string | null, secretKey: string): boolean {
  if (!signature || !/^[0-9a-fA-F]{128}$/.test(signature.trim())) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody, "utf8").digest();
  const posted = Buffer.from(signature.trim().toLowerCase(), "hex");
  return posted.length === expected.length && timingSafeEqual(posted, expected);
}

/** True when the sender is one of Paystack's published notice addresses. */
export function fromPaystack(ip: string): boolean {
  const v = ip.trim().toLowerCase();
  const plain = v.startsWith("::ffff:") && v.includes(".") ? v.slice(7) : v;
  return (PAYSTACK_WEBHOOK_IPS as readonly string[]).includes(plain);
}

const PUBLIC_KEY_RE = /^pk_(test|live)_[A-Za-z0-9]{16,128}$/;

export type KeysCheck = { ok: true; mode: PaystackCreds["mode"] } | { ok: false; reason: KeysProblem };
export type KeysProblem = "bad_public_key" | "bad_secret_key" | "mixed_modes" | "wrong_mode" | "rejected" | "unavailable";

/** Checks an owner's Paystack keys before they are saved: both well formed,
 *  both test or both live, in the mode Kgosi runs in, and the secret key
 *  accepted by Paystack (its balance call, which reads and changes nothing).
 *  Paystack offers no call that ties a public key to a secret key, so that
 *  pairing can't be checked beyond the mode. */
export async function checkKeys(opts: {
  publicKey: string;
  secretKey: string;
  mode: PaystackCreds["mode"];
  fetcher?: Fetcher;
}): Promise<KeysCheck> {
  const pub = PUBLIC_KEY_RE.exec(opts.publicKey);
  if (!pub) return { ok: false, reason: "bad_public_key" };
  const sec = KEY_RE.exec(opts.secretKey);
  if (!sec) return { ok: false, reason: "bad_secret_key" };
  if (pub[1] !== sec[1]) return { ok: false, reason: "mixed_modes" };
  if (!keyFitsMode(opts.secretKey, opts.mode)) return { ok: false, reason: "wrong_mode" };
  const fetcher = opts.fetcher ?? (fetch as unknown as Fetcher);
  try {
    const res = await fetcher(`${PAYSTACK_API}/balance`, {
      method: "GET",
      headers: headers({ secretKey: opts.secretKey, mode: opts.mode }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "rejected" };
    if (!res.ok || !isObject(body) || body.status !== true) return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  return { ok: true, mode: opts.mode };
}

/** Names a Paystack account without keeping its key: a SHA-256 of the
 *  secret key, so a trip can tell whether the store's key has changed. */
export function accountIdOf(secretKey: string): string {
  return createHash("sha256").update(`kgosi-paystack-account:${secretKey}`).digest("hex");
}
