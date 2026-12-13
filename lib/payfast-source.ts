// Is a payment notice coming from PayFast's own servers? PayFast publishes
// the addresses its notices come from (developers.payfast.co.za, "Ports and
// IP addresses"); we check those first, then the addresses of its hostnames
// (cached for 10 minutes), in case PayFast adds a server before we update
// the list.
//
// Used to rate-limit everyone else: notices from PayFast are never slowed
// down, while a script posting junk to the notice address gets 429s.
// A sender that isn't PayFast is not refused outright, because every notice
// must still pass the signature, amount and PayFast-confirmation checks, and
// PayFast's addresses can change: refusing would risk losing a real payment.
import { lookup } from "node:dns/promises";

/** PayFast's published notice addresses, as listed on 13 December 2026. */
export const PAYFAST_RANGES = [
  "197.97.145.144/28",
  "41.74.179.192/27",
  "102.216.36.0/28",
  "102.216.36.128/28",
  "144.126.193.139/32",
] as const;

export const PAYFAST_HOSTS = [
  "www.payfast.co.za",
  "w1w.payfast.co.za",
  "w2w.payfast.co.za",
  "sandbox.payfast.co.za",
] as const;

const CACHE_MS = 10 * 60_000;
/** After DNS fails with nothing cached, don't wait on it again for a minute. */
const FAILED_LOOKUP_MS = 60_000;
const DNS_TIMEOUT_MS = 2_000;

export type Resolver = (host: string) => Promise<string[]>;
type Lookup = (host: string) => Promise<string[]>;

const systemLookup: Lookup = (host) => lookup(host, { all: true }).then((list) => list.map((a) => a.address));

/** A resolver that gives up after `timeoutMs`, so a slow DNS never holds a notice. */
export function makeDnsResolver(look: Lookup = systemLookup, timeoutMs = DNS_TIMEOUT_MS): Resolver {
  return (host) =>
    Promise.race([
      look(host),
      new Promise<string[]>((_, reject) => setTimeout(() => reject(new Error("dns timeout")), timeoutMs).unref()),
    ]);
}

export const dnsResolver: Resolver = makeDnsResolver();

// Unit tests never touch the network: they install their own resolver.
let defaultResolver: Resolver = process.env.NODE_ENV === "test" ? async () => [] : dnsResolver;

/** Test helper: answer lookups from a fixed list instead of DNS. */
export function setPayfastResolver(resolve: Resolver): void {
  defaultResolver = resolve;
  resetPayfastSourceCache();
}

let cache: { addresses: Set<string>; at: number } | null = null;
let failedAt: number | null = null;

/** "::ffff:1.2.3.4" and "1.2.3.4" are the same sender. */
export function normaliseIp(ip: string): string {
  const v = ip.trim().toLowerCase();
  return v.startsWith("::ffff:") && v.includes(".") ? v.slice(7) : v;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null;
    n = n * 256 + Number(p);
  }
  return n;
}

/** True when an IPv4 address is inside one of PayFast's published ranges. */
export function inPayfastRanges(ip: string): boolean {
  const n = ipv4ToInt(normaliseIp(ip));
  if (n === null) return false;
  return PAYFAST_RANGES.some((range) => {
    const [base, bits] = range.split("/");
    const size = 2 ** (32 - Number(bits));
    const start = ipv4ToInt(base) as number;
    return n >= start && n < start + size;
  });
}

async function payfastAddresses(resolve: Resolver, now: number): Promise<Set<string> | null> {
  if (cache && now - cache.at < CACHE_MS) return cache.addresses;
  if (!cache && failedAt !== null && now - failedAt < FAILED_LOOKUP_MS) return null;
  const results = await Promise.allSettled(PAYFAST_HOSTS.map((h) => resolve(h)));
  const fresh = new Set<string>();
  for (const r of results) if (r.status === "fulfilled") for (const a of r.value) fresh.add(normaliseIp(a));
  if (fresh.size === 0) {
    // Nothing resolved: keep the last good list (and stop waiting on DNS for
    // a while), or say "unknown" rather than treat PayFast as a stranger.
    if (cache) {
      cache = { addresses: cache.addresses, at: now };
      return cache.addresses;
    }
    failedAt = now;
    return null;
  }
  failedAt = null;
  // When only some hostnames answered, keep what the others gave last time,
  // so a single failed lookup never turns a PayFast server into a stranger.
  const allAnswered = results.every((r) => r.status === "fulfilled");
  const addresses = allAnswered || !cache ? fresh : new Set([...cache.addresses, ...fresh]);
  cache = { addresses, at: now };
  return addresses;
}

/** "yes" from PayFast, "no" from elsewhere, "unknown" when DNS can't tell. */
export async function payfastSource(
  ip: string,
  opts: { resolve?: Resolver; now?: number } = {},
): Promise<"yes" | "no" | "unknown"> {
  if (inPayfastRanges(ip)) return "yes";
  const addresses = await payfastAddresses(opts.resolve ?? defaultResolver, opts.now ?? Date.now());
  if (!addresses) return "unknown";
  return addresses.has(normaliseIp(ip)) ? "yes" : "no";
}

/** Test helper: forget the cached addresses. */
export function resetPayfastSourceCache(): void {
  cache = null;
  failedAt = null;
}
