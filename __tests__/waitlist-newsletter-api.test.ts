/**
 * Spec 0010 — Waitlist & newsletter API (Backend).
 *
 * Adversarial acceptance suite for the capture endpoints:
 *   POST /api/waitlist   { email, dropId?, productId? }  → { ok: true }
 *   POST /api/newsletter { email }                        → { ok: true }
 *
 * Drives the route handlers directly (imports the POST exports and invokes them),
 * asserting status + JSON body shape + row-level persistence against the seeded
 * TEST DB. Verifies the spec's contract:
 *   - waitlist persists a WaitlistEntry (with dropId OR productId) and de-dupes on
 *     (email, dropId, productId) — a repeat ref returns { ok: true } with NO 2nd row;
 *   - newsletter persists a unique email idempotently (repeat → { ok: true }, no 500);
 *   - invalid input → standard 400 VALIDATION error { error: { code, message } };
 *   - POPIA (§3.7): only email + the reference are stored, nothing more.
 *
 * Shared-DB safe: every test uses a UNIQUE email keyed to its own name, and
 * asserts row counts via Prisma scoped to that email — so tests never collide.
 * Test files only — never edits implementation.
 *
 * Source-of-truth cross-checks (read-only):
 *   BACKEND.md §1 (WaitlistEntry / Newsletter), §2 (POST contracts), §3.7 (POPIA)
 *   lib/schemas.ts — WaitlistSchema / NewsletterSchema
 *   prisma/schema.prisma — WaitlistEntry (dropId/productId are FKs), Newsletter.email @unique
 *   prisma/seed.ts — drops d001/d002/d003, products p1–p9
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { POST as postWaitlist } from "@/app/api/waitlist/route";
import { POST as postNewsletter } from "@/app/api/newsletter/route";

interface OkBody {
  ok: boolean;
}
interface ErrorEnvelope {
  error: { code: string; message: string; details?: unknown };
}

// ── A real request: the routes read the body as a stream (lib/http readJson) ──
function makeReq(body: unknown, opts?: { badJson?: boolean }) {
  return new NextRequest("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: opts?.badJson ? "{not json" : JSON.stringify(body),
  });
}

async function callWaitlist(body: unknown, opts?: { badJson?: boolean }) {
  const res = await postWaitlist(makeReq(body, opts));
  const json = (await res.json()) as OkBody | ErrorEnvelope;
  return { status: res.status, body: json };
}

async function callNewsletter(body: unknown, opts?: { badJson?: boolean }) {
  const res = await postNewsletter(makeReq(body, opts));
  const json = (await res.json()) as OkBody | ErrorEnvelope;
  return { status: res.status, body: json };
}

// Per-test unique email — keeps the shared test DB collision-free.
function uniq(tag: string) {
  return `0010-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@spectest.local`;
}

const DB_URL = process.env.DATABASE_URL || "";

beforeAll(async () => {
  if (!/sir_miyaki_test/.test(DB_URL)) {
    throw new Error(
      `Refusing to run: DATABASE_URL must target the test DB (sir_miyaki_test). Got: ${DB_URL}`,
    );
  }
  await prisma.$connect();
  // Sanity: the FK targets this suite leans on must exist in the seed.
  const drop = await prisma.drop.findUnique({ where: { id: "d001" }, select: { id: true } });
  const product = await prisma.product.findUnique({ where: { id: "p1" }, select: { id: true } });
  if (!drop || !product) {
    throw new Error("Seed missing expected refs: need drop d001 and product p1.");
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 — Valid waitlist POST persists an entry and returns { ok: true };
//        duplicate (same email + ref) does not create a second row.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — waitlist create + de-dupe (dropId)", () => {
  it("POST /api/waitlist { email, dropId } → 200 { ok: true } and persists ONE row", async () => {
    const email = uniq("wl-drop-create");
    const before = await prisma.waitlistEntry.count({ where: { email } });
    expect(before).toBe(0);

    const { status, body } = await callWaitlist({ email, dropId: "d001" });

    expect(status).toBe(200);
    expect(body).toEqual({ ok: true });

    const rows = await prisma.waitlistEntry.findMany({ where: { email } });
    expect(rows).toHaveLength(1);
    expect(rows[0].dropId).toBe("d001");
    expect(rows[0].productId).toBeNull();
    expect(rows[0].email).toBe(email);
  });

  it("re-submitting the SAME (email + dropId) returns { ok: true } with NO second row", async () => {
    const email = uniq("wl-drop-dedupe");

    const first = await callWaitlist({ email, dropId: "d002" });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ ok: true });
    expect(await prisma.waitlistEntry.count({ where: { email } })).toBe(1);

    const second = await callWaitlist({ email, dropId: "d002" });
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ ok: true });
    // De-dupe: still exactly one row after the repeat.
    expect(await prisma.waitlistEntry.count({ where: { email } })).toBe(1);
  });

  it("same email on a DIFFERENT drop ref creates a separate row (de-dupe is per-ref)", async () => {
    const email = uniq("wl-drop-multiref");
    await callWaitlist({ email, dropId: "d001" });
    await callWaitlist({ email, dropId: "d003" });

    const rows = await prisma.waitlistEntry.findMany({ where: { email }, orderBy: { dropId: "asc" } });
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.dropId).sort()).toEqual(["d001", "d003"]);
  });
});

describe("AC1 — waitlist create + de-dupe (productId)", () => {
  it("POST /api/waitlist { email, productId } → 200 { ok: true } and persists ONE row", async () => {
    const email = uniq("wl-prod-create");
    const { status, body } = await callWaitlist({ email, productId: "p1" });

    expect(status).toBe(200);
    expect(body).toEqual({ ok: true });

    const rows = await prisma.waitlistEntry.findMany({ where: { email } });
    expect(rows).toHaveLength(1);
    expect(rows[0].productId).toBe("p1");
    expect(rows[0].dropId).toBeNull();
  });

  it("re-submitting the SAME (email + productId) returns { ok: true } with NO second row", async () => {
    const email = uniq("wl-prod-dedupe");

    const first = await callWaitlist({ email, productId: "p2" });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ ok: true });
    expect(await prisma.waitlistEntry.count({ where: { email } })).toBe(1);

    const second = await callWaitlist({ email, productId: "p2" });
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ ok: true });
    expect(await prisma.waitlistEntry.count({ where: { email } })).toBe(1);
  });

  it("same email on a DIFFERENT product ref creates a separate row", async () => {
    const email = uniq("wl-prod-multiref");
    await callWaitlist({ email, productId: "p1" });
    await callWaitlist({ email, productId: "p3" });

    const rows = await prisma.waitlistEntry.findMany({ where: { email } });
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.productId).sort()).toEqual(["p1", "p3"]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 (negative) — waitlist with NEITHER dropId nor productId → 400 VALIDATION.
//        (WaitlistSchema.refine requires at least one reference.)
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — waitlist requires a reference (dropId OR productId)", () => {
  it("POST /api/waitlist { email } (no ref) → 400 VALIDATION, persists NOTHING", async () => {
    const email = uniq("wl-noref");
    const { status, body } = await callWaitlist({ email });

    expect(status).toBe(400);
    const err = body as ErrorEnvelope;
    expect(err.error).toBeDefined();
    expect(err.error.code).toBe("VALIDATION");
    expect(typeof err.error.message).toBe("string");

    expect(await prisma.waitlistEntry.count({ where: { email } })).toBe(0);
  });

  it("rejected (no-ref) response is NOT { ok: true }", async () => {
    const { body } = await callWaitlist({ email: uniq("wl-noref2") });
    expect(body).not.toHaveProperty("ok");
    expect(body).toHaveProperty("error");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — Valid newsletter POST persists a unique email idempotently.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — newsletter create + idempotent re-submit", () => {
  it("POST /api/newsletter { email } → 200 { ok: true } and persists ONE row", async () => {
    const email = uniq("nl-create");
    const before = await prisma.newsletter.count({ where: { email } });
    expect(before).toBe(0);

    const { status, body } = await callNewsletter({ email });

    expect(status).toBe(200);
    expect(body).toEqual({ ok: true });

    const rows = await prisma.newsletter.findMany({ where: { email } });
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe(email);
  });

  it("duplicate email is idempotent: still ONE row, 200 { ok: true }, no 409/500", async () => {
    const email = uniq("nl-dupe");

    const first = await callNewsletter({ email });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ ok: true });
    expect(await prisma.newsletter.count({ where: { email } })).toBe(1);

    const second = await callNewsletter({ email });
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ ok: true });
    // Idempotent: the @unique constraint conflict is swallowed, not surfaced.
    expect(second.status).not.toBe(409);
    expect(second.status).not.toBe(500);
    expect(await prisma.newsletter.count({ where: { email } })).toBe(1);
  });

  it("a third re-submit is still idempotent (no row growth)", async () => {
    const email = uniq("nl-triple");
    await callNewsletter({ email });
    await callNewsletter({ email });
    const third = await callNewsletter({ email });
    expect(third.status).toBe(200);
    expect(third.body).toEqual({ ok: true });
    expect(await prisma.newsletter.count({ where: { email } })).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — Invalid email → standard validation error (both endpoints).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — invalid email → 400 VALIDATION (standard envelope)", () => {
  const expectValidationError = (status: number, body: OkBody | ErrorEnvelope) => {
    expect(status).toBe(400);
    const err = body as ErrorEnvelope;
    expect(err.error).toBeDefined();
    expect(err.error.code).toBe("VALIDATION");
    expect(typeof err.error.message).toBe("string");
    expect(body).not.toHaveProperty("ok");
  };

  it("waitlist: malformed email → 400 VALIDATION, persists nothing", async () => {
    const before = await prisma.waitlistEntry.count({ where: { email: "not-an-email" } });
    const { status, body } = await callWaitlist({ email: "not-an-email", dropId: "d001" });
    expectValidationError(status, body);
    const after = await prisma.waitlistEntry.count({ where: { email: "not-an-email" } });
    expect(after).toBe(before);
  });

  it("waitlist: empty email → 400 VALIDATION", async () => {
    const { status, body } = await callWaitlist({ email: "", dropId: "d001" });
    expectValidationError(status, body);
  });

  it("waitlist: missing email entirely → 400 VALIDATION", async () => {
    const { status, body } = await callWaitlist({ dropId: "d001" });
    expectValidationError(status, body);
  });

  it("newsletter: malformed email → 400 VALIDATION, persists nothing", async () => {
    const before = await prisma.newsletter.count({ where: { email: "nope@" } });
    const { status, body } = await callNewsletter({ email: "nope@" });
    expectValidationError(status, body);
    const after = await prisma.newsletter.count({ where: { email: "nope@" } });
    expect(after).toBe(before);
  });

  it("newsletter: empty email → 400 VALIDATION", async () => {
    const { status, body } = await callNewsletter({ email: "" });
    expectValidationError(status, body);
  });

  it("newsletter: missing email → 400 VALIDATION", async () => {
    const { status, body } = await callNewsletter({});
    expectValidationError(status, body);
  });

  it("both endpoints reject a non-JSON body with 400 VALIDATION (no throw to 500)", async () => {
    const wl = await callWaitlist({}, { badJson: true });
    expectValidationError(wl.status, wl.body);
    const nl = await callNewsletter({}, { badJson: true });
    expectValidationError(nl.status, nl.body);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POPIA (§3.7) — store ONLY email + the reference; nothing more leaks in.
// ─────────────────────────────────────────────────────────────────────────────
describe("POPIA — only email + reference are persisted", () => {
  it("extra client-supplied fields are not persisted onto the waitlist row", async () => {
    const email = uniq("wl-popia");
    const { status } = await callWaitlist({
      email,
      dropId: "d001",
      // POPIA: these must never be stored — schema strips/ignores them.
      name: "Mallory",
      phone: "0123456789",
      marketing: true,
    } as Record<string, unknown>);
    expect(status).toBe(200);

    const row = await prisma.waitlistEntry.findFirstOrThrow({ where: { email } });
    // Only the contract columns carry data; no PII beyond email + ref.
    expect(row.email).toBe(email);
    expect(row.dropId).toBe("d001");
    expect(row.productId).toBeNull();
    expect(Object.keys(row).sort()).toEqual(
      ["createdAt", "dropId", "email", "id", "productId"].sort(),
    );
  });

  it("newsletter row stores email only (id/email/createdAt — no extra PII columns)", async () => {
    const email = uniq("nl-popia");
    await callNewsletter({ email, name: "Mallory", consent: true } as Record<string, unknown>);
    const row = await prisma.newsletter.findFirstOrThrow({ where: { email } });
    expect(Object.keys(row).sort()).toEqual(["createdAt", "email", "id"].sort());
    expect(row.email).toBe(email);
  });
});
