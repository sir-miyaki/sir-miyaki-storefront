/**
 * Spec 0009 — Auth & account API (Backend).
 *
 * Adversarial acceptance suite for registration, login, session, and the
 * authenticated account read:
 *   POST /api/auth/register { name, email, password }
 *       → 201 + public Customer + httpOnly session cookie (sm_session);
 *         password bcrypt-hashed (never plaintext, never returned);
 *         duplicate email → 409 EMAIL_TAKEN.
 *   POST /api/auth/login    { email, password }
 *       → 200 + public Customer + Set-Cookie sm_session;
 *         wrong password OR unknown email → identical generic 401
 *         INVALID_CREDENTIALS (no user enumeration).
 *   POST /api/auth/logout   → clears the session cookie.
 *   GET  /api/account (auth) → 200 Customer with orders[] + addresses[]
 *         (BACKEND.md §1 shapes); unauthenticated/post-logout → 401.
 *
 * Mechanics:
 *   - register/login set the session via `res.cookies` on the NextResponse, so
 *     the minted token is readable from the Set-Cookie header.
 *   - account/logout resolve the session through `cookies()` (next/headers),
 *     which has no request context under Vitest — so we mock next/headers with
 *     a controllable cookie store. `withSession(token)` primes that store, then
 *     we drive the handler and read what it would set back.
 *
 * Shared-DB safe: each test registers under a UNIQUE email keyed to its name,
 * so the suite never collides with seed data or with parallel runs. The seeded
 * demo customer (mia@example.com) has a PLACEHOLDER hash by design, so we never
 * log in as the seed user — we register fresh users for every happy path.
 *
 * Source-of-truth cross-checks (read-only):
 *   BACKEND.md §1 (Customer/Address/Order), §2 (auth + account contract),
 *   §3.7 (POPIA — passwords hashed, card data never stored, access surface).
 *   lib/auth.ts (SESSION_COOKIE, JWT), lib/customer.ts (customerSelect omits
 *   passwordHash), lib/schemas.ts (LoginSchema/RegisterSchema).
 *
 * Test files only — never edits implementation.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

// ── Mock next/headers cookies() with a controllable store ─────────────────────
// account + logout read the session via getSessionCustomerId()/clearSessionCookie
// → cookies() from next/headers. There's no request scope under Vitest, so we
// install a tiny in-memory store. `__setSessionToken` primes the sm_session
// value a subsequent handler call will observe.
let currentSessionToken: string | undefined;
vi.mock("next/headers", () => {
  return {
    cookies: async () => ({
      get: (name: string) =>
        name === "sm_session" && currentSessionToken !== undefined
          ? { name, value: currentSessionToken }
          : undefined,
    }),
  };
});

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE } from "@/lib/auth";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as account } from "@/app/api/account/route";

const DB_URL = process.env.DATABASE_URL || "";

interface CustomerBody {
  id: string;
  name: string;
  email: string;
  memberSince: string;
  addresses: unknown[];
  orders: unknown[];
}
interface ErrorEnvelope {
  error: { code: string; message: string; details?: unknown };
}

// ── Request helper: a NextRequest carrying a JSON (or deliberately bad) body ──
function makeReq(url: string, body: unknown, opts?: { badJson?: boolean }): NextRequest {
  const raw = opts?.badJson
    ? "}{ not json"
    : typeof body === "string"
      ? body
      : JSON.stringify(body);
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw,
  });
}

/**
 * Pull the sm_session token value out of a register/login response's
 * Set-Cookie header (the cookie set via res.cookies). Returns undefined if the
 * cookie is absent or expired (maxAge 0 / empty value).
 */
function sessionTokenFrom(res: { headers: Headers }): string | undefined {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return undefined;
  // Multiple cookies may be comma-joined; isolate any sm_session= segment.
  const segments = setCookie.split(/,(?=[^ ;]+=)/);
  const seg = segments.find((s) => s.trim().startsWith(`${SESSION_COOKIE}=`));
  if (!seg) return undefined;
  const value = seg.split(";")[0].split("=").slice(1).join("=").trim();
  return value.length > 0 ? value : undefined;
}

/** True when the response Set-Cookie expires sm_session (logout). */
function sessionCleared(res: { headers: Headers }): boolean {
  const setCookie = res.headers.get("set-cookie") || "";
  const seg = setCookie
    .split(/,(?=[^ ;]+=)/)
    .find((s) => s.trim().startsWith(`${SESSION_COOKIE}=`));
  if (!seg) return false;
  const value = seg.split(";")[0].split("=").slice(1).join("=").trim();
  const maxAgeZero = /Max-Age=0(?:;|$)/i.test(seg);
  return value.length === 0 || maxAgeZero;
}

async function callRegister(body: unknown, opts?: { badJson?: boolean }) {
  const res = await register(makeReq("http://test.local/api/auth/register", body, opts));
  return { res, status: res.status, body: (await res.json()) as CustomerBody | ErrorEnvelope };
}
async function callLogin(body: unknown, opts?: { badJson?: boolean }) {
  const res = await login(makeReq("http://test.local/api/auth/login", body, opts));
  return { res, status: res.status, body: (await res.json()) as CustomerBody | ErrorEnvelope };
}
async function callLogout() {
  const res = await logout();
  return { res, status: res.status, body: await res.json() };
}
/** Drive GET /api/account with the given session token primed in the store. */
async function callAccount(token: string | undefined) {
  currentSessionToken = token;
  const res = await account();
  currentSessionToken = undefined;
  return { res, status: res.status, body: (await res.json()) as CustomerBody | ErrorEnvelope };
}

// Per-test unique email — keeps the shared test DB collision-free.
function uniq(tag: string) {
  return `0009-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@spectest.local`;
}
const PASSWORD = "correct-horse-battery";

// Track created customer ids for cleanup.
const createdCustomerIds: string[] = [];

beforeAll(async () => {
  if (!/sir_miyaki_test/.test(DB_URL)) {
    throw new Error(
      `Refusing to run: DATABASE_URL must target the test DB (sir_miyaki_test). Got: ${DB_URL}`,
    );
  }
  await prisma.$connect();
});

afterAll(async () => {
  // Best-effort cleanup of customers this suite created (orders/addresses cascade).
  if (createdCustomerIds.length) {
    await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } }).catch(() => {});
  }
  await prisma.$disconnect();
});

/** Assert a body is the public Customer shape and carries no password material. */
function expectPublicCustomer(body: CustomerBody | ErrorEnvelope): asserts body is CustomerBody {
  const c = body as unknown as Record<string, unknown>;
  expect(typeof c.id).toBe("string");
  expect(typeof c.name).toBe("string");
  expect(typeof c.email).toBe("string");
  expect(typeof c.memberSince).toBe("string");
  expect(Array.isArray(c.addresses)).toBe(true);
  expect(Array.isArray(c.orders)).toBe(true);
  // No password material under ANY of the common key names.
  expect(c).not.toHaveProperty("passwordHash");
  expect(c).not.toHaveProperty("password");
  expect(c).not.toHaveProperty("hash");
}

/** Deep scan: assert no key named password/passwordHash anywhere in a value. */
function assertNoPasswordAnywhere(value: unknown) {
  const json = JSON.stringify(value ?? null);
  expect(json).not.toMatch(/passwordHash/i);
  expect(json).not.toMatch(/"password"/i);
}

// ─────────────────────────────────────────────────────────────────────────────
// AC1 — Register creates a customer with a HASHED password (never plaintext);
//        duplicate email rejected. Also sets a session cookie.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — register: hashed password, session cookie, duplicate rejected", () => {
  it("POST /api/auth/register → 201 public Customer + httpOnly sm_session cookie", async () => {
    const email = uniq("reg-ok");
    const name = "Reg Tester";
    const { res, status, body } = await callRegister({ name, email, password: PASSWORD });

    expect(status).toBe(201);
    expectPublicCustomer(body);
    expect(body.email).toBe(email.toLowerCase());
    expect(body.name).toBe(name);
    expect(body.addresses).toEqual([]);
    expect(body.orders).toEqual([]);
    createdCustomerIds.push(body.id);

    // A session was minted and set as an httpOnly cookie.
    const setCookie = res.headers.get("set-cookie") || "";
    expect(setCookie).toMatch(new RegExp(`${SESSION_COOKIE}=`));
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(sessionTokenFrom(res)).toBeTruthy();
  });

  it("stores a bcrypt hash, NOT the plaintext password, in the DB", async () => {
    const email = uniq("reg-hash");
    const { status, body } = await callRegister({ name: "Hash Check", email, password: PASSWORD });
    expect(status).toBe(201);
    expectPublicCustomer(body);
    createdCustomerIds.push(body.id);

    const row = await prisma.customer.findUniqueOrThrow({
      where: { email: email.toLowerCase() },
      select: { passwordHash: true },
    });
    // Never the plaintext; a bcrypt hash ($2a/$2b/$2y$...).
    expect(row.passwordHash).not.toBe(PASSWORD);
    expect(row.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$/);
  });

  it("the register RESPONSE BODY never contains the password or its hash", async () => {
    const email = uniq("reg-noleak");
    const { body } = await callRegister({ name: "No Leak", email, password: PASSWORD });
    expectPublicCustomer(body);
    createdCustomerIds.push(body.id);
    assertNoPasswordAnywhere(body);
  });

  it("duplicate email → 409 EMAIL_TAKEN (no second customer created)", async () => {
    const email = uniq("reg-dupe");
    const first = await callRegister({ name: "First", email, password: PASSWORD });
    expect(first.status).toBe(201);
    expectPublicCustomer(first.body);
    createdCustomerIds.push(first.body.id);

    const second = await callRegister({ name: "Second", email, password: "another-password" });
    expect(second.status).toBe(409);
    const err = second.body as ErrorEnvelope;
    expect(err.error.code).toBe("EMAIL_TAKEN");
    expect(typeof err.error.message).toBe("string");
    expect(second.body).not.toHaveProperty("id");

    // Exactly one customer with that email.
    expect(await prisma.customer.count({ where: { email: email.toLowerCase() } })).toBe(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 (negative) — invalid register input → 400 VALIDATION.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — register input validation → 400 VALIDATION", () => {
  it("missing name → 400 VALIDATION", async () => {
    const { status, body } = await callRegister({ email: uniq("reg-noname"), password: PASSWORD });
    expect(status).toBe(400);
    expect((body as ErrorEnvelope).error.code).toBe("VALIDATION");
  });

  it("malformed email → 400 VALIDATION, persists nothing", async () => {
    const before = await prisma.customer.count({ where: { email: "not-an-email" } });
    const { status, body } = await callRegister({ name: "X", email: "not-an-email", password: PASSWORD });
    expect(status).toBe(400);
    expect((body as ErrorEnvelope).error.code).toBe("VALIDATION");
    expect(await prisma.customer.count({ where: { email: "not-an-email" } })).toBe(before);
  });

  it("too-short password (< 8 chars) → 400 VALIDATION", async () => {
    const { status, body } = await callRegister({ name: "X", email: uniq("reg-shortpw"), password: "short" });
    expect(status).toBe(400);
    expect((body as ErrorEnvelope).error.code).toBe("VALIDATION");
  });

  it("non-JSON body → 400 VALIDATION (no throw to 500)", async () => {
    const { status, body } = await callRegister({}, { badJson: true });
    expect(status).toBe(400);
    expect((body as ErrorEnvelope).error.code).toBe("VALIDATION");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — Login sets a session cookie; wrong password → generic 401; unknown
//        email → the SAME generic 401 (no user enumeration).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — login: correct credentials set a session; bad credentials → generic 401", () => {
  it("login with correct password → 200 public Customer + sm_session cookie", async () => {
    const email = uniq("login-ok");
    const reg = await callRegister({ name: "Login OK", email, password: PASSWORD });
    expect(reg.status).toBe(201);
    createdCustomerIds.push((reg.body as CustomerBody).id);

    const { res, status, body } = await callLogin({ email, password: PASSWORD });
    expect(status).toBe(200);
    expectPublicCustomer(body);
    expect(body.email).toBe(email.toLowerCase());

    const setCookie = res.headers.get("set-cookie") || "";
    expect(setCookie).toMatch(new RegExp(`${SESSION_COOKIE}=`));
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(sessionTokenFrom(res)).toBeTruthy();
  });

  it("login is case-insensitive on email (registered lower, login mixed) → 200", async () => {
    const email = uniq("login-case");
    const reg = await callRegister({ name: "Case", email, password: PASSWORD });
    createdCustomerIds.push((reg.body as CustomerBody).id);

    const { status } = await callLogin({ email: email.toUpperCase(), password: PASSWORD });
    expect(status).toBe(200);
  });

  it("wrong password → generic 401 INVALID_CREDENTIALS (no session cookie)", async () => {
    const email = uniq("login-wrongpw");
    const reg = await callRegister({ name: "Wrong PW", email, password: PASSWORD });
    createdCustomerIds.push((reg.body as CustomerBody).id);

    const { res, status, body } = await callLogin({ email, password: "totally-wrong-password" });
    expect(status).toBe(401);
    const err = body as ErrorEnvelope;
    expect(err.error.code).toBe("INVALID_CREDENTIALS");
    expect(sessionTokenFrom(res)).toBeFalsy();
  });

  it("unknown email → IDENTICAL generic 401 (no user enumeration)", async () => {
    const { status, body } = await callLogin({
      email: uniq("login-unknown"),
      password: PASSWORD,
    });
    expect(status).toBe(401);
    expect((body as ErrorEnvelope).error.code).toBe("INVALID_CREDENTIALS");
  });

  it("wrong-password and unknown-email responses are INDISTINGUISHABLE (status + code + message)", async () => {
    const email = uniq("login-enum");
    const reg = await callRegister({ name: "Enum", email, password: PASSWORD });
    createdCustomerIds.push((reg.body as CustomerBody).id);

    const wrongPw = await callLogin({ email, password: "nope-nope-nope" });
    const unknown = await callLogin({ email: uniq("login-enum-missing"), password: "nope-nope-nope" });

    expect(wrongPw.status).toBe(unknown.status);
    expect(wrongPw.status).toBe(401);
    const a = wrongPw.body as ErrorEnvelope;
    const b = unknown.body as ErrorEnvelope;
    expect(a.error.code).toBe(b.error.code);
    expect(a.error.message).toBe(b.error.message);
  });

  it("login error response carries no password material", async () => {
    const { body } = await callLogin({ email: uniq("login-noleak"), password: PASSWORD });
    assertNoPasswordAnywhere(body);
  });

  it("invalid login input (missing password) → 400 VALIDATION", async () => {
    const { status, body } = await callLogin({ email: uniq("login-nopw") });
    expect(status).toBe(400);
    expect((body as ErrorEnvelope).error.code).toBe("VALIDATION");
  });

  it("non-JSON login body → 400 VALIDATION", async () => {
    const { status, body } = await callLogin({}, { badJson: true });
    expect(status).toBe(400);
    expect((body as ErrorEnvelope).error.code).toBe("VALIDATION");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — GET /api/account returns the signed-in Customer with orders + addresses;
//        401 when not signed in.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — GET /api/account: authed returns Customer + orders + addresses; else 401", () => {
  it("unauthenticated (no session) → 401 UNAUTHENTICATED", async () => {
    const { status, body } = await callAccount(undefined);
    expect(status).toBe(401);
    expect((body as ErrorEnvelope).error.code).toBe("UNAUTHENTICATED");
    expect(body).not.toHaveProperty("id");
  });

  it("garbage/forged session token → 401 UNAUTHENTICATED (not a 500/200)", async () => {
    const { status, body } = await callAccount("not-a-real-jwt.token.value");
    expect(status).toBe(401);
    expect((body as ErrorEnvelope).error.code).toBe("UNAUTHENTICATED");
  });

  it("authed → 200 the SIGNED-IN Customer (matches the registered identity)", async () => {
    const email = uniq("acct-self");
    const reg = await callRegister({ name: "Account Self", email, password: PASSWORD });
    expect(reg.status).toBe(201);
    const regBody = reg.body as CustomerBody;
    createdCustomerIds.push(regBody.id);
    const token = sessionTokenFrom(reg.res)!;
    expect(token).toBeTruthy();

    const { status, body } = await callAccount(token);
    expect(status).toBe(200);
    expectPublicCustomer(body);
    expect(body.id).toBe(regBody.id);
    expect(body.email).toBe(email.toLowerCase());
    expect(body.name).toBe("Account Self");
    expect(Array.isArray(body.orders)).toBe(true);
    expect(Array.isArray(body.addresses)).toBe(true);
  });

  it("authed → returns the customer's addresses[] (BACKEND.md §1 Address shape)", async () => {
    const email = uniq("acct-addr");
    const reg = await callRegister({ name: "Has Address", email, password: PASSWORD });
    const regBody = reg.body as CustomerBody;
    createdCustomerIds.push(regBody.id);
    const token = sessionTokenFrom(reg.res)!;

    await prisma.address.create({
      data: {
        label: "Home",
        line1: "12 Juta Street",
        cityLine: "Braamfontein, Johannesburg, 2001",
        isDefault: true,
        customerId: regBody.id,
      },
    });

    const { status, body } = await callAccount(token);
    expect(status).toBe(200);
    expectPublicCustomer(body);
    expect(body.addresses).toHaveLength(1);
    const addr = body.addresses[0] as Record<string, unknown>;
    expect(addr.label).toBe("Home");
    expect(addr.line1).toBe("12 Juta Street");
    expect(addr.cityLine).toBe("Braamfontein, Johannesburg, 2001");
    expect(addr.isDefault).toBe(true);
    // No FK / internal columns leaked into the public Address.
    expect(addr).not.toHaveProperty("customerId");
  });

  it("authed → returns the customer's orders[] (BACKEND.md §1 Order shape, items snapshot)", async () => {
    const email = uniq("acct-order");
    const reg = await callRegister({ name: "Has Order", email, password: PASSWORD });
    const regBody = reg.body as CustomerBody;
    createdCustomerIds.push(regBody.id);
    const token = sessionTokenFrom(reg.res)!;

    const orderId = `SM-0009-${Date.now()}`;
    await prisma.order.create({
      data: {
        id: orderId,
        contactEmail: email.toLowerCase(),
        contactPhone: "0820000000",
        shipFirst: "Has",
        shipLast: "Order",
        shipAddr: "12 Juta Street",
        shipCity: "Johannesburg",
        shipCode: "2001",
        shipProvince: "Gauteng",
        deliveryId: "standard",
        deliveryLabel: "Standard — The Courier Guy",
        deliveryNote: "2–4 working days",
        deliveryPrice: 0,
        subtotal: 1850,
        shipping: 0,
        total: 1850,
        status: "confirmed",
        customerId: regBody.id,
        items: {
          create: [
            { name: "Shadow Cell Hoodie", size: "M", qty: 1, price: 1850, image: "img.jpg", productId: "p1" },
          ],
        },
      },
    });

    const { status, body } = await callAccount(token);
    expect(status).toBe(200);
    expectPublicCustomer(body);
    expect(body.orders).toHaveLength(1);
    const order = body.orders[0] as Record<string, unknown>;
    expect(order.id).toBe(orderId);
    expect(order.status).toBe("confirmed");
    expect(order.subtotal).toBe(1850);
    expect(order.shipping).toBe(0);
    expect(order.total).toBe(1850);
    // Nested contract shapes.
    expect(order.contact).toEqual({ email: email.toLowerCase(), phone: "0820000000" });
    expect(order.ship).toMatchObject({
      first: "Has",
      last: "Order",
      addr: "12 Juta Street",
      city: "Johannesburg",
      code: "2001",
      province: "Gauteng",
    });
    expect(order.delivery).toMatchObject({ id: "standard", price: 0 });
    expect(Array.isArray(order.items)).toBe(true);
    const item = (order.items as Record<string, unknown>[])[0];
    expect(item).toMatchObject({ id: "p1", name: "Shadow Cell Hoodie", size: "M", qty: 1, price: 1850 });
    expect(typeof order.createdAt).toBe("string");
  });

  it("account response never contains the password or its hash", async () => {
    const email = uniq("acct-noleak");
    const reg = await callRegister({ name: "No Leak Acct", email, password: PASSWORD });
    const regBody = reg.body as CustomerBody;
    createdCustomerIds.push(regBody.id);
    const token = sessionTokenFrom(reg.res)!;

    const { body } = await callAccount(token);
    assertNoPasswordAnywhere(body);
    expect(body).not.toHaveProperty("passwordHash");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2/AC3 (session lifecycle) — logout clears the session; account then 401.
// ─────────────────────────────────────────────────────────────────────────────
describe("Session lifecycle — register → account → logout → account 401", () => {
  it("logout responds and EXPIRES the sm_session cookie", async () => {
    const { res, status, body } = await callLogout();
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true });
    expect(sessionCleared(res)).toBe(true);
  });

  it("full journey: registered session reads account; after logout the cookie is gone → 401", async () => {
    const email = uniq("lifecycle");
    const reg = await callRegister({ name: "Lifecycle", email, password: PASSWORD });
    expect(reg.status).toBe(201);
    const regBody = reg.body as CustomerBody;
    createdCustomerIds.push(regBody.id);
    const token = sessionTokenFrom(reg.res)!;
    expect(token).toBeTruthy();

    // Authed account read works with the registered session.
    const authed = await callAccount(token);
    expect(authed.status).toBe(200);
    expect((authed.body as CustomerBody).id).toBe(regBody.id);

    // Logout expires the cookie; a browser would then send no token.
    const out = await callLogout();
    expect(sessionCleared(out.res)).toBe(true);

    // With no session token, account is 401 (the post-logout state).
    const after = await callAccount(undefined);
    expect(after.status).toBe(401);
    expect((after.body as ErrorEnvelope).error.code).toBe("UNAUTHENTICATED");
  });

  it("login after register also yields a session that reads account", async () => {
    const email = uniq("login-then-acct");
    const reg = await callRegister({ name: "Login Then Acct", email, password: PASSWORD });
    createdCustomerIds.push((reg.body as CustomerBody).id);

    const li = await callLogin({ email, password: PASSWORD });
    expect(li.status).toBe(200);
    const token = sessionTokenFrom(li.res)!;
    expect(token).toBeTruthy();

    const { status, body } = await callAccount(token);
    expect(status).toBe(200);
    expect((body as CustomerBody).email).toBe(email.toLowerCase());
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC4 — Passwords never returned in ANY response (register, login, account).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC4 — passwordHash never serialized in ANY response body", () => {
  it("register, login, and account responses are all free of password material", async () => {
    const email = uniq("ac4-allroutes");
    const reg = await callRegister({ name: "AC4", email, password: PASSWORD });
    expect(reg.status).toBe(201);
    const regBody = reg.body as CustomerBody;
    createdCustomerIds.push(regBody.id);
    assertNoPasswordAnywhere(regBody);

    const li = await callLogin({ email, password: PASSWORD });
    assertNoPasswordAnywhere(li.body);
    const token = sessionTokenFrom(li.res)!;

    const acct = await callAccount(token);
    assertNoPasswordAnywhere(acct.body);
  });
});
