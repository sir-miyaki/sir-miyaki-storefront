// PayFast: hosted payment form, ITN (payment notice) checks and the
// subscription cancel call. Built for the sandbox first; nothing here moves
// money on its own, PayFast does that once a shopper or owner pays on its page.
import { createHash } from "node:crypto";

export type PayfastMode = "sandbox" | "live" | "off";

export interface MerchantCreds {
  merchantId: string;
  merchantKey: string;
  passphrase: string | null;
  mode: Exclude<PayfastMode, "off">;
}

export function payfastMode(): PayfastMode {
  const value = (process.env.PAYFAST_MODE ?? "").trim().toLowerCase();
  return value === "sandbox" || value === "live" ? value : "off";
}

/** Kgosi's own PayFast account (subscriptions, and demo-store test checkouts). */
export function platformMerchant(): MerchantCreds | null {
  const mode = payfastMode();
  if (mode === "off") return null;
  const merchantId = (process.env.PAYFAST_MERCHANT_ID ?? "").trim();
  const merchantKey = (process.env.PAYFAST_MERCHANT_KEY ?? "").trim();
  const passphrase = (process.env.PAYFAST_PASSPHRASE ?? "").trim() || null;
  if (!merchantId || !merchantKey) return null;
  return { merchantId, merchantKey, passphrase, mode };
}

/** PayFast's site for a mode. */
export function payfastHost(mode: MerchantCreds["mode"]): string {
  return mode === "live" ? "https://www.payfast.co.za" : "https://sandbox.payfast.co.za";
}

export function processUrl(mode: MerchantCreds["mode"]): string {
  return mode === "live" ? "https://www.payfast.co.za/eng/process" : "https://sandbox.payfast.co.za/eng/process";
}

function validateUrl(mode: MerchantCreds["mode"]): string {
  return mode === "live" ? "https://www.payfast.co.za/eng/query/validate" : "https://sandbox.payfast.co.za/eng/query/validate";
}

/** PHP urlencode, which PayFast uses for its signatures. */
export function pfEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, "+");
}

/** Signature over fields in the order given, skipping empty ones (form rule). */
export function signFields(fields: Array<[string, string]>, passphrase: string | null): string {
  const parts = fields
    .filter(([k, v]) => k !== "signature" && v.trim() !== "")
    .map(([k, v]) => `${k}=${pfEncode(v.trim())}`);
  if (passphrase) parts.push(`passphrase=${pfEncode(passphrase.trim())}`);
  return createHash("md5").update(parts.join("&")).digest("hex");
}

export function centsToAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function amountToCents(amount: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) return null;
  return Math.round(Number(amount) * 100);
}

// PayFast's documented field order for the hosted form.
const FORM_ORDER = [
  "merchant_id", "merchant_key", "return_url", "cancel_url", "notify_url",
  "name_first", "name_last", "email_address", "cell_number",
  "m_payment_id", "amount", "item_name", "item_description",
  "custom_int1", "custom_int2", "custom_int3", "custom_int4", "custom_int5",
  "custom_str1", "custom_str2", "custom_str3", "custom_str4", "custom_str5",
  "email_confirmation", "confirmation_address", "payment_method",
  "subscription_type", "billing_date", "recurring_amount", "frequency", "cycles",
  "subscription_notify_email", "subscription_notify_webhook", "subscription_notify_buyer",
] as const;

export type FormInput = Partial<Record<(typeof FORM_ORDER)[number], string>>;

export interface PayfastForm {
  action: string;
  fields: Array<[string, string]>;
}

export function buildForm(creds: MerchantCreds, input: FormInput): PayfastForm {
  const values: Record<string, string> = {
    ...input,
    merchant_id: creds.merchantId,
    merchant_key: creds.merchantKey,
  };
  const fields: Array<[string, string]> = [];
  for (const key of FORM_ORDER) {
    const v = values[key];
    if (v !== undefined && v.trim() !== "") fields.push([key, v.trim()]);
  }
  fields.push(["signature", signFields(fields, creds.passphrase)]);
  return { action: processUrl(creds.mode), fields };
}

/** How an owner's card is captured for the trial: a subscription whose first
 *  charge is on day 15, or a R0 card token charged later by API. */
export function trialCardMode(): "subscription" | "tokenization" {
  return (process.env.PAYFAST_TRIAL_MODE ?? "").trim() === "tokenization" ? "tokenization" : "subscription";
}

// ---------------------------------------------------------------- ITN ----

export interface ItnCheck {
  ok: boolean;
  reason: string;
}

/** The ITN signature is over every posted field except signature, in the
 *  order PayFast sent them, empty values included. */
export function itnSignatureOk(pairs: Array<[string, string]>, passphrase: string | null): boolean {
  const posted = pairs.find(([k]) => k === "signature")?.[1] ?? "";
  const parts = pairs.filter(([k]) => k !== "signature").map(([k, v]) => `${k}=${pfEncode(v)}`);
  const base = parts.join("&");
  const withPass = passphrase ? `${base}&passphrase=${pfEncode(passphrase.trim())}` : base;
  const expected = createHash("md5").update(withPass).digest("hex");
  return posted.length === 32 && timingSafeEqualHex(expected, posted.toLowerCase());
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function paramString(pairs: Array<[string, string]>): string {
  return pairs.filter(([k]) => k !== "signature").map(([k, v]) => `${k}=${pfEncode(v)}`).join("&");
}

export type Fetcher = (url: string, init: RequestInit) => Promise<{ ok: boolean; text(): Promise<string> }>;

/** Asks PayFast whether it really sent this notice. */
export async function confirmWithPayfast(
  mode: MerchantCreds["mode"],
  pairs: Array<[string, string]>,
  fetcher: Fetcher = fetch,
): Promise<boolean> {
  try {
    const res = await fetcher(validateUrl(mode), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: paramString(pairs),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    return (await res.text()).trim() === "VALID";
  } catch {
    return false;
  }
}

/** Checks one ITN against what we expect to be paid. */
export async function verifyItn(opts: {
  pairs: Array<[string, string]>;
  creds: MerchantCreds;
  expectedCents: number;
  fetcher?: Fetcher;
}): Promise<ItnCheck> {
  const { pairs, creds, expectedCents } = opts;
  const get = (k: string) => pairs.find(([key]) => key === k)?.[1] ?? "";
  if (!itnSignatureOk(pairs, creds.passphrase)) return { ok: false, reason: "bad_signature" };
  if (get("merchant_id") !== creds.merchantId) return { ok: false, reason: "wrong_merchant" };
  const paid = amountToCents(get("amount_gross"));
  if (paid === null || paid !== expectedCents) return { ok: false, reason: "wrong_amount" };
  if (!(await confirmWithPayfast(creds.mode, pairs, opts.fetcher))) return { ok: false, reason: "not_confirmed" };
  return { ok: true, reason: "ok" };
}

// --------------------------------------------------------- subscriptions --

/** API signature: every header and body value, sorted by name, passphrase included. */
export function apiSignature(values: Record<string, string>, passphrase: string | null): string {
  const all: Record<string, string> = { ...values };
  if (passphrase) all.passphrase = passphrase.trim();
  const base = Object.keys(all)
    .sort()
    .map((k) => `${k}=${pfEncode(all[k])}`)
    .join("&");
  return createHash("md5").update(base).digest("hex");
}

/** Cancels a PayFast subscription (no further charges). */
export async function cancelSubscription(
  creds: MerchantCreds,
  token: string,
  fetcher: Fetcher = fetch,
): Promise<boolean> {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(token)) return false;
  const headers: Record<string, string> = {
    "merchant-id": creds.merchantId,
    version: "v1",
    // PayFast reads a time with no offset as South African time (GMT+2), so
    // say it is UTC.
    timestamp: `${new Date().toISOString().slice(0, 19)}+00:00`,
  };
  const signature = apiSignature(headers, creds.passphrase);
  const testing = creds.mode === "sandbox" ? "?testing=true" : "";
  try {
    const res = await fetcher(`https://api.payfast.co.za/subscriptions/${token}/cancel${testing}`, {
      method: "PUT",
      headers: { ...headers, signature },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Sets the amount PayFast charges on a subscription's next payments, in
 *  cents, leaving its run date and frequency as they are (PayFast's
 *  "Update subscription" call: PATCH /subscriptions/:token/update with an
 *  amount in cents; ?testing=true on the sandbox). The amount is part of the
 *  signature, as every body value is. */
export async function updateSubscriptionAmount(
  creds: MerchantCreds,
  token: string,
  amountCents: number,
  fetcher: Fetcher = fetch,
): Promise<boolean> {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(token)) return false;
  if (!Number.isSafeInteger(amountCents) || amountCents < 100 || amountCents > 10_000_000) return false;
  const headers: Record<string, string> = {
    "merchant-id": creds.merchantId,
    version: "v1",
    timestamp: `${new Date().toISOString().slice(0, 19)}+00:00`,
  };
  const body = { amount: String(amountCents) };
  const signature = apiSignature({ ...headers, ...body }, creds.passphrase);
  const testing = creds.mode === "sandbox" ? "?testing=true" : "";
  try {
    const res = await fetcher(`https://api.payfast.co.za/subscriptions/${token}/update${testing}`, {
      method: "PATCH",
      headers: { ...headers, signature, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ------------------------------------------------------- linking check --

export type PingProblem = "unknown_merchant" | "bad_passphrase" | "unavailable";
export type PingResult = { ok: true } | { ok: false; reason: PingProblem };

/** What the ping needs from fetch: the status and the body. */
export type StatusFetcher = (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>;

export const PING_URL = "https://api.payfast.co.za/ping";

/** The signed headers of a PayFast API call. The timestamp carries its
 *  offset: without one PayFast reads it as South African time. */
export function apiHeaders(merchantId: string, passphrase: string, now: Date = new Date()): Record<string, string> {
  const headers: Record<string, string> = {
    "merchant-id": merchantId,
    version: "v1",
    timestamp: `${now.toISOString().slice(0, 19)}+00:00`,
  };
  return { ...headers, signature: apiSignature(headers, passphrase) };
}

/** Checks a merchant ID and passphrase with PayFast's API ping (fixed host,
 *  10 second limit). PayFast doesn't check the merchant key here: it only
 *  does so when a shopper pays. */
export async function pingPayfast(opts: {
  merchantId: string;
  passphrase: string;
  mode: MerchantCreds["mode"];
  fetcher?: StatusFetcher;
  now?: Date;
}): Promise<PingResult> {
  // Nothing that isn't a plain merchant ID ever goes into a header.
  if (!/^\d{8,20}$/.test(opts.merchantId)) return { ok: false, reason: "unknown_merchant" };
  const fetcher = opts.fetcher ?? (fetch as unknown as StatusFetcher);
  const url = opts.mode === "sandbox" ? `${PING_URL}?testing=true` : PING_URL;
  try {
    const res = await fetcher(url, {
      method: "GET",
      headers: apiHeaders(opts.merchantId, opts.passphrase, opts.now),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status >= 200 && res.status < 300) return { ok: true };
    if (res.status === 401) {
      const body = (await res.text()).slice(0, 2000).toLowerCase();
      if (body.includes("merchant not found")) return { ok: false, reason: "unknown_merchant" };
      if (body.includes("authorisation failed") || body.includes("authorization failed")) return { ok: false, reason: "bad_passphrase" };
      // Only a short code is logged, never PayFast's body: it can echo what was sent.
      console.warn("payfast ping: refused, code ping_401_unrecognised");
    } else if (res.status === 400) {
      console.warn("payfast ping: refused, code ping_400");
    }
    return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
