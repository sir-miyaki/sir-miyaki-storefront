// Payment notices from PayFast's own servers are never slowed down; anyone
// else posting to the notice address is rate-limited.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dnsResolver,
  normaliseIp,
  PAYFAST_HOSTS,
  payfastSource,
  resetPayfastSourceCache,
  setPayfastResolver,
} from "@/lib/payfast-source";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "@/app/api/payfast/itn/route";

const PF_IP = "144.126.193.139";
const fixed = (map: Record<string, string[]>) => async (host: string) => {
  if (host in map) return map[host];
  throw new Error("not found");
};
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

describe("payfastSource", () => {
  it("knows PayFast's hostnames", () => {
    expect(PAYFAST_HOSTS).toContain("www.payfast.co.za");
    expect(PAYFAST_HOSTS).toContain("sandbox.payfast.co.za");
  });

  it("says yes for a PayFast address, no for anyone else", async () => {
    const resolve = fixed({ "www.payfast.co.za": [PF_IP], "w1w.payfast.co.za": ["::ffff:197.97.145.150"] });
    expect(await payfastSource(PF_IP, { resolve })).toBe("yes");
    expect(await payfastSource("197.97.145.150", { resolve })).toBe("yes");
    expect(await payfastSource("203.0.113.7", { resolve })).toBe("no");
  });

  it("says unknown when no hostname resolves", async () => {
    expect(await payfastSource(PF_IP, { resolve: fixed({}) })).toBe("unknown");
  });

  it("caches answers for 10 minutes, then looks again", async () => {
    const resolve = vi.fn(fixed({ "www.payfast.co.za": [PF_IP] }));
    await payfastSource(PF_IP, { resolve, now: 1_000 });
    await payfastSource(PF_IP, { resolve, now: 1_000 + 9 * 60_000 });
    expect(resolve).toHaveBeenCalledTimes(PAYFAST_HOSTS.length);
    await payfastSource(PF_IP, { resolve, now: 1_000 + 11 * 60_000 });
    expect(resolve).toHaveBeenCalledTimes(PAYFAST_HOSTS.length * 2);
  });

  it("keeps the last good answer when DNS later fails", async () => {
    await payfastSource(PF_IP, { resolve: fixed({ "www.payfast.co.za": [PF_IP] }), now: 0 });
    expect(await payfastSource(PF_IP, { resolve: fixed({}), now: 60 * 60_000 })).toBe("yes");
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
    setPayfastResolver(fixed({ "www.payfast.co.za": [PF_IP] }));
    for (let i = 0; i < 30; i++) expect((await POST(notice("203.0.113.9"))).status).toBe(200);
    const res = await POST(notice("203.0.113.9"));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("never slows down PayFast itself", async () => {
    process.env.RATE_LIMIT = "on";
    setPayfastResolver(fixed({ "www.payfast.co.za": [PF_IP] }));
    for (let i = 0; i < 40; i++) expect((await POST(notice(PF_IP))).status).toBe(200);
  });

  it("doesn't slow anyone down when DNS can't answer", async () => {
    process.env.RATE_LIMIT = "on";
    setPayfastResolver(fixed({}));
    for (let i = 0; i < 40; i++) expect((await POST(notice("203.0.113.10"))).status).toBe(200);
  });
});
