/**
 * Kgosi — request body size cap (lib/http readJson).
 *
 * Every API route that reads JSON refuses a body over MAX_JSON_BYTES with a
 * 413 before parsing or validating it, so an attacker can't make the server
 * hold or validate a huge payload (this also covers the zod advisory about
 * very large lists).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { readJson, BodyTooLargeError, MAX_JSON_BYTES, tooLarge } from "@/lib/http";
import { resetRateLimits, LIMITS } from "@/lib/rate-limit";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as addToCart } from "@/app/api/cart/route";
import { PATCH as patchLine } from "@/app/api/cart/[lineId]/route";
import { POST as checkout } from "@/app/api/checkout/route";
import { POST as newsletter } from "@/app/api/newsletter/route";
import { POST as waitlist } from "@/app/api/waitlist/route";

afterEach(() => resetRateLimits());

const URL_BASE = "http://localhost/api/x";
const oversized = () => JSON.stringify({ items: "x".repeat(MAX_JSON_BYTES + 10) });

function jsonReq(body: string, method = "POST") {
  return new NextRequest(URL_BASE, {
    method,
    body,
    headers: { "content-type": "application/json", "x-real-ip": "203.0.113.9" },
  });
}

/** A body sent in chunks with no Content-Length, as a streaming client would.
 *  highWaterMark 0 means the stream only produces a chunk when the reader asks,
 *  so `sent` shows exactly how far readJson read. */
function streamedReq(totalBytes: number, chunk = 4096) {
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>(
    {
    pull(controller) {
      if (sent >= totalBytes) return controller.close();
      const n = Math.min(chunk, totalBytes - sent);
      sent += n;
      controller.enqueue(new Uint8Array(n).fill(0x20));
    },
    },
    new CountQueuingStrategy({ highWaterMark: 0 }),
  );
  return {
    req: new Request(URL_BASE, { method: "POST", body: stream, duplex: "half" } as RequestInit),
    sent: () => sent,
  };
}

describe("readJson", () => {
  it("parses a normal JSON body", async () => {
    await expect(readJson(jsonReq('{"a":[1,2,3]}'))).resolves.toEqual({ a: [1, 2, 3] });
  });

  it("accepts a body exactly at the cap", async () => {
    const pad = MAX_JSON_BYTES - '{"p":""}'.length;
    const body = JSON.stringify({ p: "y".repeat(pad) });
    expect(new TextEncoder().encode(body).byteLength).toBe(MAX_JSON_BYTES);
    await expect(readJson(jsonReq(body))).resolves.toEqual({ p: "y".repeat(pad) });
  });

  it("refuses a body one byte over the cap", async () => {
    const body = JSON.stringify({ p: "y".repeat(MAX_JSON_BYTES - '{"p":""}'.length + 1) });
    await expect(readJson(jsonReq(body))).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("counts bytes, not characters", async () => {
    // 3-byte characters: under the cap in characters, over it in bytes.
    const body = JSON.stringify({ p: "€".repeat(Math.ceil(MAX_JSON_BYTES / 3) + 1) });
    await expect(readJson(jsonReq(body))).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("refuses at once when Content-Length says the body is too big", async () => {
    const req = new Request(URL_BASE, {
      method: "POST",
      body: "{}",
      headers: { "content-length": String(MAX_JSON_BYTES + 1) },
    });
    await expect(readJson(req)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("stops reading a streamed body soon after the cap, without Content-Length", async () => {
    const { req, sent } = streamedReq(10 * MAX_JSON_BYTES);
    await expect(readJson(req)).rejects.toBeInstanceOf(BodyTooLargeError);
    expect(sent()).toBeLessThanOrEqual(MAX_JSON_BYTES + 4096);
  });

  it("honours a smaller cap when one is given", async () => {
    await expect(readJson(jsonReq('{"a":"0123456789"}'), 8)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("throws SyntaxError for an empty or invalid body, like req.json()", async () => {
    await expect(readJson(new Request(URL_BASE, { method: "POST" }))).rejects.toBeInstanceOf(SyntaxError);
    await expect(readJson(jsonReq(""))).rejects.toBeInstanceOf(SyntaxError);
    await expect(readJson(jsonReq("{not json"))).rejects.toBeInstanceOf(SyntaxError);
  });

  it("tooLarge() is a 413 with the standard error shape", async () => {
    const res = tooLarge();
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." },
    });
  });
});

describe("API routes refuse oversized bodies with 413", () => {
  const routes: Array<[string, () => Promise<Response>]> = [
    ["POST /api/auth/login", () => login(jsonReq(oversized()))],
    ["POST /api/auth/register", () => register(jsonReq(oversized()))],
    ["POST /api/cart", () => addToCart(jsonReq(oversized()))],
    [
      "PATCH /api/cart/:lineId",
      () => patchLine(jsonReq(oversized(), "PATCH"), { params: Promise.resolve({ lineId: "l1" }) }),
    ],
    ["POST /api/checkout", () => checkout(jsonReq(oversized()))],
    ["POST /api/newsletter", () => newsletter(jsonReq(oversized()))],
    ["POST /api/waitlist", () => waitlist(jsonReq(oversized()))],
  ];

  it.each(routes)("%s", async (_name, call) => {
    const res = await call();
    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  const JSON_A = "Invalid JSON body";
  const JSON_B = "Request body must be valid JSON.";
  const invalid: Array<[string, () => Promise<Response>, string]> = [
    ["POST /api/auth/login", () => login(jsonReq("{broken")), JSON_A],
    ["POST /api/auth/register", () => register(jsonReq("{broken")), JSON_A],
    ["POST /api/cart", () => addToCart(jsonReq("{broken")), JSON_B],
    [
      "PATCH /api/cart/:lineId",
      () => patchLine(jsonReq("{broken", "PATCH"), { params: Promise.resolve({ lineId: "l1" }) }),
      JSON_B,
    ],
    ["POST /api/checkout", () => checkout(jsonReq("{broken")), JSON_B],
    ["POST /api/newsletter", () => newsletter(jsonReq("{broken")), JSON_A],
    ["POST /api/waitlist", () => waitlist(jsonReq("{broken")), JSON_A],
  ];

  it.each(invalid)("%s still answers invalid JSON with its usual 400", async (_n, call, message) => {
    const res = await call();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "VALIDATION", message } });
  });
});

describe("cart changes are rate limited per address", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("answers 429 once an address passes the cart limit", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const body = () => jsonReq(oversized());
    // Oversized bodies are refused before any cart work, but still count.
    for (let i = 0; i < LIMITS.cart.limit; i++) {
      expect((await addToCart(body())).status).toBe(413);
    }
    expect((await addToCart(body())).status).toBe(429);
    const patch = await patchLine(jsonReq(oversized(), "PATCH"), {
      params: Promise.resolve({ lineId: "l1" }),
    });
    expect(patch.status).toBe(429);
  });
});
