// Is a payment notice coming from PayFast's own servers? PayFast asks
// merchants to check the sender against the addresses of its published
// hostnames. We resolve those hostnames (cached for 10 minutes) and compare.
//
// Used to rate-limit everyone else: notices from PayFast are never slowed
// down, while a script posting junk to the notice address gets 429s.
// A sender that isn't PayFast is not refused outright, because every notice
// must still pass the signature, amount and PayFast-confirmation checks, and
// PayFast's addresses can change: refusing would risk losing a real payment.
import { lookup } from "node:dns/promises";

export const PAYFAST_HOSTS = [
  "www.payfast.co.za",
  "w1w.payfast.co.za",
  "w2w.payfast.co.za",
  "sandbox.payfast.co.za",
] as const;

const CACHE_MS = 10 * 60_000;

export type Resolver = (host: string) => Promise<string[]>;

const DNS_TIMEOUT_MS = 2_000;

/** Looks a hostname up, giving up after 2 seconds so a slow DNS never holds a notice. */
export const dnsResolver: Resolver = (host) =>
  Promise.race([
    lookup(host, { all: true }).then((list) => list.map((a) => a.address)),
    new Promise<string[]>((_, reject) => setTimeout(() => reject(new Error("dns timeout")), DNS_TIMEOUT_MS).unref()),
  ]);

// Unit tests never touch the network: they install their own resolver.
let defaultResolver: Resolver = process.env.NODE_ENV === "test" ? async () => [] : dnsResolver;

/** Test helper: answer lookups from a fixed list instead of DNS. */
export function setPayfastResolver(resolve: Resolver): void {
  defaultResolver = resolve;
  cache = null;
}

let cache: { addresses: Set<string>; at: number } | null = null;

/** "::ffff:1.2.3.4" and "1.2.3.4" are the same sender. */
export function normaliseIp(ip: string): string {
  const v = ip.trim().toLowerCase();
  return v.startsWith("::ffff:") && v.includes(".") ? v.slice(7) : v;
}

async function payfastAddresses(resolve: Resolver, now: number): Promise<Set<string> | null> {
  if (cache && now - cache.at < CACHE_MS) return cache.addresses;
  const results = await Promise.allSettled(PAYFAST_HOSTS.map((h) => resolve(h)));
  const addresses = new Set<string>();
  for (const r of results) if (r.status === "fulfilled") for (const a of r.value) addresses.add(normaliseIp(a));
  // Nothing resolved: say "unknown" rather than treat PayFast as a stranger.
  if (addresses.size === 0) return cache?.addresses ?? null;
  cache = { addresses, at: now };
  return addresses;
}

/** "yes" from PayFast, "no" from elsewhere, "unknown" when DNS can't tell. */
export async function payfastSource(
  ip: string,
  opts: { resolve?: Resolver; now?: number } = {},
): Promise<"yes" | "no" | "unknown"> {
  const addresses = await payfastAddresses(opts.resolve ?? defaultResolver, opts.now ?? Date.now());
  if (!addresses) return "unknown";
  return addresses.has(normaliseIp(ip)) ? "yes" : "no";
}

/** Test helper: forget the cached addresses. */
export function resetPayfastSourceCache(): void {
  cache = null;
}
