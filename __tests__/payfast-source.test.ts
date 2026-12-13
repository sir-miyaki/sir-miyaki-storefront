// Payment notices from PayFast's own servers are never slowed down; anyone
// else posting to the notice address is rate-limited.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dnsResolver,
  inPayfastRanges,
  makeDnsResolver,
  normaliseIp,
  PAYFAST_HOSTS,
  payfastSource,
  resetPayfastSourceCache,
  setPayfastResolver,
} from "@/lib/payfast-source";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "@/app/api/payfast/itn/route";

/** One of PayFast's published addresses. */
const PUBLISHED_IP = "144.126.193.139";
/** An address only DNS knows about (a documentation range, not PayFast's). */
const DNS_IP = "198.51.100.20";
const STRANGER = "203.0.113.7";
const fixed = (map: Record<string, string[]>) => async (host: string) => {
  if (host in map) return map[host];
  throw new Error("not found");
};
/** Every hostname answers; those not in the map answer with no addresses. */
const all = (map: Record<string, string[]>) => async (host: string) => map[host] ?? [];
const savedLimit = process.env.RATE_LIMIT;

beforeEach(() => {
  resetPayfastSourceCache();
  resetRateLimits();
});

afterEach(() => {
  if (savedLimit === undefined) delete process.env.RATE_LIMIT;
  else process.env.RATE_LIMIT = savedLimit;
});

afterAll(() => {
  setPayfastResolver(async () => []);
});

describe("normaliseIp", () => {
  it("treats IPv4-mapped IPv6 as the IPv4 address", () => {
    expect(normaliseIp(" ::FFFF:1.2.3.4 ")).toBe("1.2.3.4");
    expect(normaliseIp("2001:db8::1")).toBe("2001:db8::1");
  });
});

describe("inPayfastRanges", () => {
  it("matches PayFast's published ranges, edges included", () => {
    for (const ip of [
      "197.97.145.144",
      "197.97.145.159",
      "41.74.179.192",
      "41.74.179.223",
      "102.216.36.0",
      "102.216.36.15",
      "102.216.36.128",
      "102.216.36.143",
      PUBLISHED_IP,
      `::ffff:${PUBLISHED_IP}`,
    ]) {
      expect(inPayfastRanges(ip), ip).toBe(true);
    }
  });

  it("refuses addresses just outside, other addresses and junk", () => {
    for (const ip of [
      "197.97.145.143",
      "197.97.145.160",
      "41.74.179.224",
      "102.216.36.16",
      "102.216.36.144",
      "144.126.193.140",
      STRANGER,
      "2001:db8::1",
      "1.2.3",
      "300.1.1.1",
      "a.b.c.d",
      "unknown",
    ]) {
      expect(inPayfastRanges(ip), ip).toBe(false);
    }
  });
});

describe("payfastSource", () => {
  it("knows PayFast's hostnames", () => {
    expect(PAYFAST_HOSTS).toContain("www.payfast.co.za");
    expect(PAYFAST_HOSTS).toContain("sandbox.payfast.co.za");
  });

  it("says yes for a published address without asking DNS", async () => {
    const resolve = vi.fn(fixed({}));
    expect(await payfastSource(PUBLISHED_IP, { resolve })).toBe("yes");
    expect(await payfastSource("41.74.179.206", { resolve })).toBe("yes");
    expect(resolve).not.toHaveBeenCalled();
  });

  it("says yes for an address DNS gives, no for anyone else", async () => {
    const resolve = fixed({ "www.payfast.co.za": [DNS_IP], "w1w.payfast.co.za": ["::ffff:198.51.100.21"] });
    expect(await payfastSource(DNS_IP, { resolve })).toBe("yes");
    expect(await payfastSource("198.51.100.21", { resolve })).toBe("yes");
    expect(await payfastSource(STRANGER, { resolve })).toBe("no");
  });

  it("says unknown when no hostname resolves, and doesn't wait on DNS again for a minute", async () => {
    const resolve = vi.fn(fixed({}));
    expect(await payfastSource(DNS_IP, { resolve, now: 0 })).toBe("unknown");
    expect(resolve).toHaveBeenCalledTimes(PAYFAST_HOSTS.length);
    expect(await payfastSource(DNS_IP, { resolve, now: 30_000 })).toBe("unknown");
    expect(resolve).toHaveBeenCalledTimes(PAYFAST_HOSTS.length);
    expect(await payfastSource(DNS_IP, { resolve, now: 61_000 })).toBe("unknown");
    expect(resolve).toHaveBeenCalledTimes(PAYFAST_HOSTS.length * 2);
  });

  it("caches answers for 10 minutes, then looks again", async () => {
    const resolve = vi.fn(fixed({ "www.payfast.co.za": [DNS_IP] }));
    await payfastSource(DNS_IP, { resolve, now: 1_000 });
    await payfastSource(DNS_IP, { resolve, now: 1_000 + 9 * 60_000 });
    expect(resolve).toHaveBeenCalledTimes(PAYFAST_HOSTS.length);
    await payfastSource(DNS_IP, { resolve, now: 1_000 + 11 * 60_000 });
    expect(resolve).toHaveBeenCalledTimes(PAYFAST_HOSTS.length * 2);
  });

  it("keeps the last good answer when DNS later fails", async () => {
    await payfastSource(DNS_IP, { resolve: fixed({ "www.payfast.co.za": [DNS_IP] }), now: 0 });
    expect(await payfastSource(DNS_IP, { resolve: fixed({}), now: 60 * 60_000 })).toBe("yes");
  });

  it("keeps the other hostnames' addresses when only some answer", async () => {
    const A = "198.51.100.30";
    const B = "198.51.100.31";
    await payfastSource(A, { resolve: all({ "www.payfast.co.za": [A], "w1w.payfast.co.za": [B] }), now: 0 });
    // Eleven minutes later w1w fails to answer: its address still counts.
    const partly = fixed({ "www.payfast.co.za": [A], "w2w.payfast.co.za": [], "sandbox.payfast.co.za": [] });
    expect(await payfastSource(B, { resolve: partly, now: 11 * 60_000 })).toBe("yes");
    // When every hostname answers again, the fresh list replaces the old one.
    expect(await payfastSource(B, { resolve: all({ "www.payfast.co.za": [A] }), now: 22 * 60_000 })).toBe("no");
  });

  it("a resolver gives up after its time limit", async () => {
    const hang = makeDnsResolver(() => new Promise<string[]>(() => {}), 10);
    await expect(hang("www.payfast.co.za")).rejects.toThrow("dns timeout");
    const quick = makeDnsResolver(async () => [DNS_IP], 1_000);
    await expect(quick("www.payfast.co.za")).resolves.toEqual([DNS_IP]);
  });

  it("the real resolver gives up instead of hanging", async () => {
    // A name under .invalid never resolves; it must settle (reject) either way.
    await expect(dnsResolver("kgosi-test.invalid")).rejects.toBeTruthy();
  });
});

describe("POST /api/payfast/itn rate limit", () => {
  function notice(ip: string) {
    return new Request("http://localhost/api/payfast/itn", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-real-ip": ip },
      body: "m_payment_id=junk",
    });
  }

  it("slows down a stranger after 30 notices in 10 minutes", async () => {
    process.env.RATE_LIMIT = "on";
    setPayfastResolver(fixed({ "www.payfast.co.za": [DNS_IP] }));
    for (let i = 0; i < 30; i++) expect((await POST(notice("203.0.113.9"))).status).toBe(200);
    const res = await POST(notice("203.0.113.9"));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("never slows down PayFast, by published address or by DNS", async () => {
    process.env.RATE_LIMIT = "on";
    setPayfastResolver(fixed({ "www.payfast.co.za": [DNS_IP] }));
    for (let i = 0; i < 40; i++) expect((await POST(notice(DNS_IP))).status).toBe(200);
    for (let i = 0; i < 40; i++) expect((await POST(notice("197.97.145.150"))).status).toBe(200);
  });

  it("doesn't slow anyone down when DNS can't answer", async () => {
    process.env.RATE_LIMIT = "on";
    setPayfastResolver(fixed({}));
    for (let i = 0; i < 40; i++) expect((await POST(notice("203.0.113.10"))).status).toBe(200);
  });
});
