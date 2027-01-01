// Step 7: shopper accounts, separate for each store (canvas 2 GR-signup,
// GR-signup-done, GR-signin, GR-signedout, GR-forgot, GR-forgot-sent,
// GR-reset, GR-reset-done; EM-welcome, EM-shop-reset). The library, the
// server actions and the pages run against the helper's own test database;
// next/headers is a cookie jar per "browser". Every row made here carries a
// random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

type Cookie = { name: string; value: string; httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string; maxAge?: number };
const browser = vi.hoisted(() => ({ jar: new Map<string, { value: string; opts: Record<string, unknown> }>(), ip: "10.0.0.1" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)!.value } : undefined),
    set: (c: Cookie) => {
      if (c.maxAge === 0) browser.jar.delete(c.name);
      else browser.jar.set(c.name, { value: c.value, opts: c });
    },
  }),
  headers: async () => new Headers({ "x-real-ip": browser.ip }),
}));
const deferred = vi.hoisted(() => ({ on: false, work: [] as (() => Promise<void>)[] }));
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  after: (fn: () => Promise<void>) => {
    if (!deferred.on) throw new Error("outside a request");
    deferred.work.push(fn);
  },
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import * as auth from "@/lib/shop/shopper-auth";
import { recordFailure, LOCK_AFTER } from "@/lib/login-guard";
import { safeNext, signinPath, resetPath, accountPath } from "@/lib/shop/shopper-paths";
import { SHOPPER_ERRORS } from "@/lib/shop/shopper-words";
import { welcomeEmail, shopResetEmail, shopConfirmEmail, shopRegisteredEmail } from "@/lib/email/shopper-emails";
import { forgotAction, resetAction, signinAction, signOutAction, signupAction } from "@/app/[store]/account/actions";
import AccountPage from "@/app/[store]/account/page";
import SigninPage from "@/app/[store]/account/signin/page";
import SignupPage from "@/app/[store]/account/signup/page";
import WelcomePage from "@/app/[store]/account/welcome/page";
import SignedOutPage from "@/app/[store]/account/signed-out/page";
import ForgotPage from "@/app/[store]/account/forgot/page";
import ResetPage from "@/app/[store]/account/reset/page";
import ResetDonePage from "@/app/[store]/account/reset/done/page";
import { groceryFooterColumns } from "@/components/storefront/StoreShell";
import { GROCERY_SHOWN } from "@/lib/shop/grocery-shown";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
type Store = { id: string; slug: string; name: string };
let A: Store;
let B: Store;
let bakery: Store;
let held: Store;
const PASSWORD = "plenty of words here";
const NEW_PASSWORD = "another long sentence";

async function makeStore(tag: string, data: Record<string, unknown> = {}): Promise<Store> {
  const s = await prisma.store.create({ data: { slug: `sa-${tag}-${SUFFIX}`, name: `Shop ${tag} ${SUFFIX}`, kind: "Grocery", ...data, subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } } } });
  storeIds.push(s.id);
  return { id: s.id, slug: s.slug, name: s.name };
}

const params = (store: string) => Promise.resolve({ store });
const none = () => Promise.resolve({});
const hdrs = () => new Headers({ "x-real-ip": browser.ip });
const emailOf = (tag: string) => `${tag}-${SUFFIX}@example.com`;
const token = () => browser.jar.get(auth.SHOPPER_COOKIE)?.value ?? null;

async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

async function show(node: ReactNode) {
  await act(async () => {
    render(<>{node}</>);
  });
}

function signupForm(o: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
}

/** The newest confirmation token mailed to this address in this store. */
async function confirmToken(store: Store, email: string): Promise<string> {
  const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: store.id, kind: "shopper_confirm", to: email }, orderBy: { createdAt: "desc" } });
  return mail.body.match(/confirm\?token=([A-Za-z0-9_-]{43})/)![1];
}

/** Signs up and opens the confirmation link: a confirmed, signed-in shopper. */
async function makeShopper(store: Store, tag: string, password = PASSWORD) {
  browser.jar.clear();
  const res = await auth.createShopper(store.slug, { firstName: "Thandi", lastName: "Mokoena", email: emailOf(tag), password }, hdrs());
  if (!res.ok) throw new Error(JSON.stringify(res));
  const done = await auth.confirmShopper(store.slug, await confirmToken(store, emailOf(tag)));
  if (!done.ok) throw new Error("not confirmed");
  return done.shopper;
}

beforeAll(async () => {
  A = await makeStore("a");
  B = await makeStore("b");
  bakery = await makeStore("bakery", { kind: "Food" });
  held = await makeStore("held", { status: "on_hold" });
});

beforeEach(() => {
  browser.jar.clear();
  browser.ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.loginFailure.deleteMany({});
});

describe("paths and the no-open-redirect rule", () => {
  it("keeps only same-store paths", () => {
    expect(safeNext("shop", "/shop/account")).toBe("/shop/account");
    expect(safeNext("shop", "/shop")).toBe("/shop");
    expect(safeNext("shop", "/shop?x=1")).toBe("/shop?x=1");
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "/other/account", "/shopper/x", "/shop//evil.com", "/shop/../other", "/shop/%2F%2Fevil", "/shop/\tx", "javascript:alert(1)", "", 3, null, `/shop/${"x".repeat(400)}`]) {
      expect(safeNext("shop", bad)).toBeNull();
    }
    expect(signinPath("shop", "//evil.com")).toBe("/shop/account/signin");
    expect(signinPath("shop", "/shop/cart")).toBe("/shop/account/signin?next=%2Fshop%2Fcart");
    expect(resetPath("shop", "a b")).toBe("/shop/account/reset?token=a%20b");
  });

  it("sign-in never sends the shopper off the store", async () => {
    await makeShopper(A, "redirect");
    const f = signupForm({ email: emailOf("redirect"), password: PASSWORD, next: "//evil.com/x" });
    expect(await nextError(signinAction(A.slug, { errors: {} }, f))).toContain(`;${accountPath(A.slug)};`);
    const g = signupForm({ email: emailOf("redirect"), password: PASSWORD, next: `/${A.slug}/cart` });
    expect(await nextError(signinAction(A.slug, { errors: {} }, g))).toContain(`;/${A.slug}/cart;`);
    const h = signupForm({ email: emailOf("redirect"), password: PASSWORD, next: `/${B.slug}/cart` });
    expect(await nextError(signinAction(A.slug, { errors: {} }, h))).toContain(`;${accountPath(A.slug)};`);
  });
});

describe("sign-up", () => {
  it("answers Check your email, makes an unconfirmed account, signs nobody in and mails the confirmation link", async () => {
    const f = signupForm({ firstName: " Thandi ", lastName: "Mokoena", email: emailOf("new").toUpperCase(), password: PASSWORD, news: "on" });
    expect(await signupAction(A.slug, { errors: {} }, f)).toEqual({ errors: {}, sentTo: emailOf("new") });
    const row = await prisma.shopper.findUniqueOrThrow({ where: { storeId_email: { storeId: A.id, email: emailOf("new") } } });
    expect(row.firstName).toBe("Thandi");
    expect(row.newsOptIn).toBe(true);
    expect(row.confirmedAt).toBeNull();
    expect(row.passwordHash).not.toContain(PASSWORD);
    expect(row.passwordHash.startsWith("$2")).toBe(true);
    expect(token()).toBeNull();
    expect(await prisma.shopperSession.count({ where: { shopperId: row.id } })).toBe(0);
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_welcome", to: emailOf("new") } })).toBe(0);
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, kind: "shopper_confirm", to: emailOf("new") } });
    expect(mail.subject).toBe(`Finish setting up your account at ${A.name}`);
    expect(mail.body).not.toContain(PASSWORD);
    const t = await confirmToken(A, emailOf("new"));
    expect(mail.body).toContain(`/${A.slug}/account/confirm?token=${t}`);
    const link = await prisma.shopperConfirmToken.findFirstOrThrow({ where: { shopperId: row.id } });
    expect(link.tokenHash).toBe(createHash("sha256").update(t).digest("hex"));
    expect(link.storeId).toBe(A.id);
    expect(link.expiresAt.getTime() - link.createdAt.getTime()).toBe(24 * 3_600_000);
  });

  it("the link confirms, signs this browser in with a store-path cookie and sends EM-welcome, once", async () => {
    await auth.createShopper(A.slug, { firstName: "Thandi", lastName: "M", email: emailOf("confirm"), password: PASSWORD }, hdrs());
    const t = await confirmToken(A, emailOf("confirm"));
    const res = await auth.confirmShopper(A.slug, t);
    expect(res.ok).toBe(true);
    const row = await prisma.shopper.findUniqueOrThrow({ where: { storeId_email: { storeId: A.id, email: emailOf("confirm") } } });
    expect(row.confirmedAt).not.toBeNull();
    const c = browser.jar.get(auth.SHOPPER_COOKIE)!;
    expect(c.opts).toMatchObject({ httpOnly: true, sameSite: "lax", path: `/${A.slug}`, secure: false });
    const session = await prisma.shopperSession.findFirstOrThrow({ where: { shopperId: row.id } });
    expect(session.tokenHash).toBe(createHash("sha256").update(c.value).digest("hex"));
    expect(session.storeId).toBe(A.id);
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, kind: "shopper_welcome", to: emailOf("confirm") } });
    expect(mail.subject).toBe(`Welcome to ${A.name}`);
    expect(mail.body).toContain("Welcome, Thandi. Your account is ready.");
    // Used once.
    browser.jar.clear();
    expect(await auth.confirmShopper(A.slug, t)).toEqual({ ok: false });
    expect(token()).toBeNull();
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_welcome", to: emailOf("confirm") } })).toBe(1);
  });

  it("the link is refused after 24 hours, in another store, or malformed", async () => {
    const now = new Date();
    await auth.createShopper(A.slug, { firstName: "T", lastName: "M", email: emailOf("late"), password: PASSWORD }, hdrs(), now);
    const t = await confirmToken(A, emailOf("late"));
    expect(await auth.confirmShopper(B.slug, t)).toEqual({ ok: false });
    for (const bad of ["x", null, 3, "a".repeat(43)]) expect(await auth.confirmShopper(A.slug, bad)).toEqual({ ok: false });
    expect(await auth.confirmShopper(`nope-${SUFFIX}`, t)).toEqual({ ok: false });
    expect(await auth.confirmShopper(A.slug, t, new Date(now.getTime() + auth.CONFIRM_TTL_MS + 1))).toEqual({ ok: false });
    // The expired link is gone; the account stays unconfirmed.
    expect(await auth.confirmShopper(A.slug, t)).toEqual({ ok: false });
    expect((await prisma.shopper.findUniqueOrThrow({ where: { storeId_email: { storeId: A.id, email: emailOf("late") } } })).confirmedAt).toBeNull();
    expect(token()).toBeNull();
  });

  it("the confirm route signs in and goes to GR-signup-done; a dead link goes to GR-signin", async () => {
    const { GET } = await import("@/app/[store]/account/confirm/route");
    const { NextRequest } = await import("next/server");
    await auth.createShopper(A.slug, { firstName: "T", lastName: "M", email: emailOf("route"), password: PASSWORD }, hdrs());
    const t = await confirmToken(A, emailOf("route"));
    const ok = await GET(new NextRequest(`https://kgosi.shop/${A.slug}/account/confirm?token=${t}`), { params: params(A.slug) });
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe(`https://kgosi.shop/${A.slug}/account/welcome`);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(token()).not.toBeNull();
    const dead = await GET(new NextRequest(`https://kgosi.shop/${A.slug}/account/confirm?token=${t}`), { params: params(A.slug) });
    expect(dead.headers.get("location")).toBe(`https://kgosi.shop/${A.slug}/account/signin`);
    const bad = await GET(new NextRequest("https://kgosi.shop/X/account/confirm"), { params: params("X/../y") });
    expect(bad.status).toBe(404);
  });

  it("an unconfirmed account can't sign in: the same wrong-details line", async () => {
    await auth.createShopper(A.slug, { firstName: "T", lastName: "M", email: emailOf("unconf"), password: PASSWORD }, hdrs());
    expect(await auth.signIn(A.slug, { email: emailOf("unconf"), password: PASSWORD }, hdrs())).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.wrongDetails } });
    expect(await auth.signIn(A.slug, { email: emailOf("unconf-ghost"), password: PASSWORD }, hdrs())).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.wrongDetails } });
    expect(token()).toBeNull();
  });

  it("signing up again with an unconfirmed email resends the confirmation and changes nothing else", async () => {
    await auth.createShopper(A.slug, { firstName: "First", lastName: "M", email: emailOf("resend"), password: PASSWORD }, hdrs());
    const first = await confirmToken(A, emailOf("resend"));
    await new Promise((r) => setTimeout(r, 5));
    const again = await auth.createShopper(A.slug, { firstName: "Second", lastName: "M", email: emailOf("resend"), password: NEW_PASSWORD }, hdrs());
    expect(again).toEqual({ ok: true, email: emailOf("resend") });
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_confirm", to: emailOf("resend") } })).toBe(2);
    const second = await confirmToken(A, emailOf("resend"));
    expect(second).not.toBe(first);
    // A new link replaces the old one.
    expect(await auth.confirmShopper(A.slug, first)).toEqual({ ok: false });
    const row = await prisma.shopper.findUniqueOrThrow({ where: { storeId_email: { storeId: A.id, email: emailOf("resend") } } });
    expect(row.firstName).toBe("First");
    expect((await auth.confirmShopper(A.slug, second)).ok).toBe(true);
    expect((await auth.signIn(A.slug, { email: emailOf("resend"), password: PASSWORD }, hdrs())).ok).toBe(true);
  });

  it("a reset link confirms an unconfirmed account too", async () => {
    await auth.createShopper(A.slug, { firstName: "T", lastName: "M", email: emailOf("reset-unconf"), password: PASSWORD }, hdrs());
    await auth.requestShopperReset(A.slug, emailOf("reset-unconf"), hdrs());
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { kind: "shopper_reset", to: emailOf("reset-unconf") } });
    const t = mail.body.match(/token=([A-Za-z0-9_-]{43})/)![1];
    expect(await auth.resetShopperPassword(A.slug, t, NEW_PASSWORD, NEW_PASSWORD, hdrs())).toEqual({ ok: true });
    browser.jar.clear();
    expect((await auth.signIn(A.slug, { email: emailOf("reset-unconf"), password: NEW_PASSWORD }, hdrs())).ok).toBe(true);
  });

  it("is Secure in production", () => {
    expect(auth.sessionCookie("s", "t", { NODE_ENV: "production" } as NodeJS.ProcessEnv).secure).toBe(true);
  });

  it("checks every field and its limit; passwords need 12 characters", async () => {
    const res = await auth.createShopper(A.slug, { firstName: "", lastName: "x".repeat(81), email: "nope", password: "short" }, hdrs());
    expect(res).toEqual({ ok: false, errors: { firstName: SHOPPER_ERRORS.name, lastName: SHOPPER_ERRORS.tooLong, email: SHOPPER_ERRORS.badEmail, password: SHOPPER_ERRORS.signupShort } });
    const long = await auth.createShopper(A.slug, { firstName: "x".repeat(81), lastName: "", email: `${"a".repeat(250)}@x.com`, password: "p".repeat(129) }, hdrs());
    expect(long).toEqual({ ok: false, errors: { firstName: SHOPPER_ERRORS.tooLong, lastName: SHOPPER_ERRORS.name, email: SHOPPER_ERRORS.tooLong, password: SHOPPER_ERRORS.tooLong } });
    expect(SHOPPER_ERRORS.signupShort).toBe("Use a password of at least 12 characters.");
    const eleven = await auth.createShopper(A.slug, { firstName: "A", lastName: "B", email: emailOf("eleven"), password: "01234567890" }, hdrs());
    expect(eleven).toEqual({ ok: false, errors: { password: SHOPPER_ERRORS.signupShort } });
    const twelve = await auth.createShopper(A.slug, { firstName: "A", lastName: "B", email: emailOf("twelve"), password: "012345678901" }, hdrs());
    expect(twelve.ok).toBe(true);
    expect(auth.resetErrors("01234567890", "01234567890")).toEqual({ next: SHOPPER_ERRORS.resetShort });
    expect(auth.resetErrors("012345678901", "012345678901")).toEqual({});
    expect(SHOPPER_ERRORS.resetShort).toBe("Use at least 12 characters.");
    const f = signupForm({ firstName: "", lastName: "", email: "", password: "" });
    expect(await signupAction(A.slug, { errors: {} }, f)).toEqual({ errors: expect.objectContaining({ firstName: SHOPPER_ERRORS.name }) });
  });

  it("one email can have a separate account in each store, but only one per store", async () => {
    await makeShopper(A, "twice");
    browser.jar.clear();
    const again = await auth.createShopper(A.slug, { firstName: "T", lastName: "M", email: emailOf("twice"), password: PASSWORD }, hdrs());
    expect(again).toEqual({ ok: true, email: emailOf("twice") });
    const other = await auth.createShopper(B.slug, { firstName: "T", lastName: "M", email: emailOf("twice"), password: NEW_PASSWORD }, hdrs());
    expect(other.ok).toBe(true);
    expect(await prisma.shopper.count({ where: { email: emailOf("twice") } })).toBe(2);
  });

  it("is refused in a store without drawn accounts, or on hold, or unknown", async () => {
    for (const slug of [bakery.slug, held.slug, `nope-${SUFFIX}`, "x".repeat(70)]) {
      const r = await auth.createShopper(slug, { firstName: "T", lastName: "M", email: emailOf("refused"), password: PASSWORD }, hdrs());
      expect(r.ok).toBe(false);
    }
    expect(await auth.accountStore(bakery.slug)).toBeNull();
  });

  it("is rate limited per IP, and caps emails to one address", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    browser.ip = `9.9.9.${SUFFIX.length}`;
    // Field errors come first and don't count.
    await auth.createShopper(A.slug, { firstName: "", lastName: "", email: "", password: "" }, hdrs());
    for (let i = 0; i < auth.SHOPPER_LIMITS.signupPerIp.limit; i++) {
      expect((await auth.createShopper(A.slug, { firstName: "T", lastName: "M", email: emailOf(`flood${i % 5}`), password: PASSWORD }, hdrs())).ok).toBe(true);
    }
    const last = await auth.createShopper(A.slug, { firstName: "T", lastName: "M", email: emailOf("flood"), password: PASSWORD }, hdrs());
    expect(last).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
    // 4 asks each for flood0..4: only 3 emails each.
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_confirm", to: emailOf("flood0") } })).toBe(auth.SHOPPER_LIMITS.signupPerEmail.limit);
  });
});

describe("sign-up never tells a new email from an existing one", () => {
  it("the same answer and screen, the same work before it; the existing email gets EM-shop-registered and nothing changes", async () => {
    const first = await makeShopper(A, "exists");
    const sessions = await prisma.shopperSession.count({ where: { shopperId: first.id } });
    deferred.on = true;
    deferred.work.length = 0;
    try {
      browser.jar.clear();
      const fresh = await signupAction(A.slug, { errors: {} }, signupForm({ firstName: "Lerato", lastName: "D", email: emailOf("brand-new"), password: PASSWORD }));
      const jarFresh = [...browser.jar.keys()];
      expect(deferred.work).toHaveLength(1);
      // Nothing made before the answer.
      expect(await prisma.shopper.count({ where: { storeId: A.id, email: emailOf("brand-new") } })).toBe(0);
      browser.jar.clear();
      const old = await signupAction(A.slug, { errors: {} }, signupForm({ firstName: "Lerato", lastName: "D", email: emailOf("exists"), password: NEW_PASSWORD }));
      expect(deferred.work).toHaveLength(2);
      expect(fresh).toEqual({ errors: {}, sentTo: emailOf("brand-new") });
      expect(old).toEqual({ errors: {}, sentTo: emailOf("exists") });
      expect([...browser.jar.keys()]).toEqual(jarFresh);
      expect(token()).toBeNull();
      for (const w of deferred.work) await w();
    } finally {
      deferred.on = false;
      deferred.work.length = 0;
    }
    expect(await prisma.shopper.count({ where: { storeId: A.id, email: emailOf("exists") } })).toBe(1);
    const row = await prisma.shopper.findFirstOrThrow({ where: { id: first.id } });
    expect(row.firstName).toBe("Thandi");
    expect(row.newsOptIn).toBe(false);
    expect((await auth.signIn(A.slug, { email: emailOf("exists"), password: NEW_PASSWORD }, hdrs())).ok).toBe(false);
    browser.jar.clear();
    expect(await prisma.shopperSession.count({ where: { shopperId: first.id } })).toBe(sessions);
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_confirm", to: emailOf("exists") } })).toBe(1);
    const reg = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, kind: "shopper_registered", to: emailOf("exists") } });
    expect(reg.subject).toBe(`You already have an account at ${A.name}`);
    expect(reg.html).toContain(`/${A.slug}/account/signin"`);
    expect(reg.html).toContain(`/${A.slug}/account/forgot"`);
    expect(reg.body).not.toMatch(/token=/);
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_confirm", to: emailOf("brand-new") } })).toBe(1);
    expect(await auth.getShopper(A.slug)).toBeNull();
  });

  it("drops the browser's old token at sign-up (nobody stays signed in), on both paths", async () => {
    await makeShopper(A, "rot-old");
    const oldToken = token()!;
    await auth.createShopper(A.slug, { firstName: "N", lastName: "M", email: emailOf("rot-new"), password: PASSWORD }, hdrs());
    expect(await prisma.shopperSession.count({ where: { tokenHash: auth.hashToken(oldToken) } })).toBe(0);
    await makeShopper(A, "rot-two");
    const second = token()!;
    await auth.createShopper(A.slug, { firstName: "N", lastName: "M", email: emailOf("rot-old"), password: PASSWORD }, hdrs());
    expect(await prisma.shopperSession.count({ where: { tokenHash: auth.hashToken(second) } })).toBe(0);
  });

  it("two sign-ups racing for one new email make one account", async () => {
    const store = (await auth.accountStore(A.slug))!;
    const p = { email: emailOf("race"), firstName: "R", lastName: "M", passwordHash: "x", newsOptIn: false };
    await Promise.all([auth.sendSignupEmail(store, p), auth.sendSignupEmail(store, p)]);
    expect(await prisma.shopper.count({ where: { storeId: A.id, email: emailOf("race") } })).toBe(1);
  });
});

describe("forgot-password does the same work for every email", () => {
  it("answers at once and defers exactly one job, known or not", async () => {
    await makeShopper(A, "parity");
    deferred.on = true;
    deferred.work.length = 0;
    try {
      const known = await auth.requestShopperReset(A.slug, emailOf("parity"), hdrs());
      expect(deferred.work).toHaveLength(1);
      // Nothing about the account has happened before the answer.
      expect(await prisma.shopperResetToken.count({ where: { storeId: A.id, shopper: { email: emailOf("parity") } } })).toBe(0);
      const unknown = await auth.requestShopperReset(A.slug, emailOf("parity-ghost"), hdrs());
      expect(deferred.work).toHaveLength(2);
      expect(known).toEqual({ ok: true, email: emailOf("parity") });
      expect(unknown).toEqual({ ok: true, email: emailOf("parity-ghost") });
      for (const w of deferred.work) await w();
      expect(await prisma.emailOutbox.count({ where: { kind: "shopper_reset", to: emailOf("parity") } })).toBe(1);
      expect(await prisma.emailOutbox.count({ where: { kind: "shopper_reset", to: emailOf("parity-ghost") } })).toBe(0);
    } finally {
      deferred.on = false;
      deferred.work.length = 0;
    }
  });

  it("a failing deferred job is logged without details and never throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await auth.later(async () => {
      throw new Error("boom");
    });
    expect(log).toHaveBeenCalledWith("[shopper-email] not sent", { status: "failed" });
    log.mockRestore();
  });
});

describe("expired rows are deleted", () => {
  it("on use, and swept at sign-in", async () => {
    const s = await makeShopper(A, "sweep");
    const now = new Date();
    const past = new Date(now.getTime() - 60_000);
    const dead = auth.newToken();
    await prisma.shopperSession.create({ data: { tokenHash: auth.hashToken(dead), shopperId: s.id, storeId: A.id, createdAt: past, lastSeenAt: past, expiresAt: past } });
    const idle = auth.newToken();
    const longAgo = new Date(now.getTime() - auth.SESSION_IDLE_MS - 60_000);
    await prisma.shopperSession.create({ data: { tokenHash: auth.hashToken(idle), shopperId: s.id, storeId: A.id, createdAt: longAgo, lastSeenAt: longAgo, expiresAt: new Date(now.getTime() + 60_000) } });
    const link = auth.newToken();
    await prisma.shopperResetToken.create({ data: { tokenHash: auth.hashToken(link), shopperId: s.id, storeId: A.id, createdAt: past, expiresAt: past } });
    expect(await auth.resetTokenShopper(A.id, link)).toBeNull();
    expect(await prisma.shopperResetToken.count({ where: { tokenHash: auth.hashToken(link) } })).toBe(0);
    await prisma.shopperResetToken.create({ data: { tokenHash: auth.hashToken(link), shopperId: s.id, storeId: A.id, createdAt: past, expiresAt: past } });
    browser.jar.clear();
    expect((await auth.signIn(A.slug, { email: emailOf("sweep"), password: PASSWORD }, hdrs())).ok).toBe(true);
    expect(await prisma.shopperSession.count({ where: { tokenHash: { in: [auth.hashToken(dead), auth.hashToken(idle)] } } })).toBe(0);
    expect(await prisma.shopperResetToken.count({ where: { shopperId: s.id } })).toBe(0);
  });
});

describe("sessions are separate for each store", () => {
  it("a session from store A is refused on store B", async () => {
    await makeShopper(A, "iso");
    const t = token()!;
    expect((await auth.getShopper(A.slug))?.email).toBe(emailOf("iso"));
    expect(await auth.getShopper(B.slug)).toBeNull();
    expect(await auth.shopperForToken(B.id, t)).toBeNull();
    expect(await nextError(auth.requireShopper(B.slug, `/${B.slug}/cart`))).toContain(`;/${B.slug}/account/signin?next=%2F${B.slug}%2Fcart;`);
  });

  it("a row tampered to another store is refused too", async () => {
    const s = await makeShopper(A, "tamper");
    const t = token()!;
    await prisma.shopperSession.updateMany({ where: { shopperId: s.id }, data: { storeId: B.id } });
    expect(await auth.shopperForToken(B.id, t)).toBeNull();
    expect(await auth.shopperForToken(A.id, t)).toBeNull();
  });

  it("an owner's Better Auth session is not a shopper session", async () => {
    const user = await prisma.user.create({ data: { id: `u-${SUFFIX}`, name: "Owner", email: emailOf("owner") } });
    const ownerToken = randomBytes(32).toString("base64url");
    await prisma.session.create({ data: { id: `s-${SUFFIX}`, token: ownerToken, userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) } });
    browser.jar.set("better-auth.session_token", { value: ownerToken, opts: {} });
    expect(await auth.getShopper(A.slug)).toBeNull();
    browser.jar.set(auth.SHOPPER_COOKIE, { value: ownerToken, opts: {} });
    expect(await auth.getShopper(A.slug)).toBeNull();
    // And the shopper's own token is no Better Auth session.
    await makeShopper(A, "notowner");
    expect(await prisma.session.findUnique({ where: { token: token()! } })).toBeNull();
    await prisma.user.delete({ where: { id: user.id } });
  });

  it("refuses junk, ends after 30 days, and after 7 idle days", async () => {
    expect(await auth.shopperForToken(A.id, null)).toBeNull();
    expect(await auth.shopperForToken(A.id, "short")).toBeNull();
    expect(await auth.shopperForToken(A.id, auth.newToken())).toBeNull();
    const s = await makeShopper(A, "age");
    const t = token()!;
    const now = Date.now();
    // Seen 6 minutes ago: still good, and touched.
    await prisma.shopperSession.updateMany({ where: { shopperId: s.id }, data: { lastSeenAt: new Date(now - 6 * 60_000) } });
    expect(await auth.shopperForToken(A.id, t, new Date(now))).not.toBeNull();
    const touched = await prisma.shopperSession.findFirstOrThrow({ where: { shopperId: s.id } });
    expect(touched.lastSeenAt.getTime()).toBe(now);
    expect(await auth.shopperForToken(A.id, t, new Date(now + auth.SESSION_IDLE_MS + 1))).toBeNull();
    expect(await prisma.shopperSession.count({ where: { shopperId: s.id } })).toBe(0);
    const u = await makeShopper(A, "old");
    const t2 = token()!;
    await prisma.shopperSession.updateMany({ where: { shopperId: u.id }, data: { expiresAt: new Date(now - 1) } });
    expect(await auth.shopperForToken(A.id, t2)).toBeNull();
  });

  it("sign-out deletes this session and the cookie, and opens GR-signedout", async () => {
    const s = await makeShopper(A, "out");
    expect(await nextError(signOutAction(A.slug))).toContain(`;/${A.slug}/account/signed-out;`);
    expect(token()).toBeNull();
    expect(await prisma.shopperSession.count({ where: { shopperId: s.id } })).toBe(0);
    await auth.signOut("../bad slug");
    await auth.signOut(A.slug);
    await auth.endShopperSessions(s.id);
  });
});

describe("sign-in", () => {
  it("signs in with a new token each time", async () => {
    const s = await makeShopper(A, "in");
    const first = token()!;
    const res = await auth.signIn(A.slug, { email: ` ${emailOf("in").toUpperCase()} `, password: PASSWORD }, hdrs());
    expect(res.ok).toBe(true);
    expect(token()).not.toBe(first);
    expect(await auth.shopperForToken(A.id, first)).toBeNull();
    expect(await prisma.shopperSession.count({ where: { shopperId: s.id } })).toBe(1);
  });

  it("answers the same for an unknown email and a wrong password", async () => {
    await makeShopper(A, "same");
    browser.jar.clear();
    const wrong = await auth.signIn(A.slug, { email: emailOf("same"), password: "not the password" }, hdrs());
    const unknown = await auth.signIn(A.slug, { email: emailOf("nobody"), password: "not the password" }, hdrs());
    const otherStore = await auth.signIn(B.slug, { email: emailOf("same"), password: PASSWORD }, hdrs());
    const empty = await auth.signIn(A.slug, { email: "", password: "" }, hdrs());
    const closed = await auth.signIn(bakery.slug, { email: emailOf("same"), password: PASSWORD }, hdrs());
    for (const r of [wrong, unknown, otherStore, empty, closed]) expect(r).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.wrongDetails } });
    expect(SHOPPER_ERRORS.wrongDetails).toBe("Wrong email or password. Check them and try again.");
    expect(token()).toBeNull();
    expect(await auth.signIn(A.slug, { email: "e".repeat(255), password: "x" }, hdrs())).toEqual({ ok: false, errors: { email: SHOPPER_ERRORS.tooLong } });
    expect(await auth.signIn(A.slug, { email: "e@x.co", password: "x".repeat(129) }, hdrs())).toEqual({ ok: false, errors: { password: SHOPPER_ERRORS.tooLong } });
    const f = signupForm({ email: emailOf("same"), password: "nope" });
    expect(await signinAction(A.slug, { errors: {} }, f)).toEqual({ errors: { form: SHOPPER_ERRORS.wrongDetails } });
  });

  it("locks an email after ten wrong tries, even with the right password, in that store only", async () => {
    const s = await makeShopper(A, "lock");
    await makeShopper(B, "lock");
    browser.jar.clear();
    const key = auth.shopperLoginKey(A.id, emailOf("lock"));
    for (let i = 0; i < LOCK_AFTER; i++) await recordFailure(key);
    expect(await auth.shopperLocked(A.id, emailOf("lock"))).toBe(true);
    expect(await auth.signIn(A.slug, { email: emailOf("lock"), password: PASSWORD }, hdrs())).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
    expect((await auth.signIn(B.slug, { email: emailOf("lock"), password: PASSWORD }, hdrs())).ok).toBe(true);
    // A new password (here through a reset) ends the lock.
    await auth.setShopperPassword(s, NEW_PASSWORD, A.slug);
    expect(await auth.shopperLocked(A.id, emailOf("lock"))).toBe(false);
  });

  it("counts wrong tries and clears them on success", async () => {
    await makeShopper(A, "count");
    browser.jar.clear();
    await auth.signIn(A.slug, { email: emailOf("count"), password: "wrong one" }, hdrs());
    const key = auth.shopperLoginKey(A.id, emailOf("count"));
    expect(await prisma.loginFailure.count({ where: { emailHash: key } })).toBe(1);
    await auth.signIn(A.slug, { email: emailOf("count"), password: PASSWORD }, hdrs());
    expect(await prisma.loginFailure.count({ where: { emailHash: key } })).toBe(0);
  });

  it("is rate limited per IP and per store", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    browser.ip = `8.8.${SUFFIX.length}.1`;
    let last;
    for (let i = 0; i <= auth.SHOPPER_LIMITS.signinPerIp.limit; i++) last = await auth.signIn(A.slug, { email: emailOf(`ip${i}`), password: "x" }, hdrs());
    expect(last).toEqual({ ok: false, errors: { form: SHOPPER_ERRORS.tooMany } });
  });
});

describe("forgot and reset", () => {
  async function linkFor(store: Store, tag: string): Promise<string> {
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: store.id, kind: "shopper_reset", to: emailOf(tag) }, orderBy: { createdAt: "desc" } });
    const m = mail.body.match(/token=([A-Za-z0-9_-]{43})/);
    return m![1];
  }

  it("reads as sent for every email, and emails only a real account in this store", async () => {
    await makeShopper(A, "forgot");
    const known = await forgotAction(A.slug, { sentTo: null, error: null }, signupForm({ email: emailOf("forgot") }));
    const unknown = await forgotAction(A.slug, { sentTo: null, error: null }, signupForm({ email: emailOf("ghost") }));
    const elsewhere = await forgotAction(B.slug, { sentTo: null, error: null }, signupForm({ email: emailOf("forgot") }));
    const closed = await forgotAction(bakery.slug, { sentTo: null, error: null }, signupForm({ email: emailOf("forgot") }));
    expect(known).toEqual({ sentTo: emailOf("forgot"), error: null });
    expect(unknown).toEqual({ sentTo: emailOf("ghost"), error: null });
    expect(elsewhere.sentTo).toBe(emailOf("forgot"));
    expect(closed.sentTo).toBe(emailOf("forgot"));
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_reset", to: emailOf("ghost") } })).toBe(0);
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_reset", storeId: B.id, to: emailOf("forgot") } })).toBe(0);
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: A.id, kind: "shopper_reset", to: emailOf("forgot") } });
    expect(mail.subject).toBe(`Reset your password for ${A.name}`);
    expect(mail.body).toContain(`Someone asked to reset the password for ${emailOf("forgot")} at ${A.name}. If it was you, set a new one below. The link works for 30 minutes and only once.`);
    // Only the hash is stored.
    const t = await linkFor(A, "forgot");
    const row = await prisma.shopperResetToken.findFirstOrThrow({ where: { storeId: A.id, shopper: { email: emailOf("forgot") } } });
    expect(row.tokenHash).toBe(auth.hashToken(t));
    expect(row.tokenHash).not.toBe(t);
    expect(await forgotAction(A.slug, { sentTo: null, error: null }, signupForm({ email: "bad" }))).toEqual({ sentTo: null, error: SHOPPER_ERRORS.badEmail });
    expect(await auth.requestShopperReset(A.slug, `${"a".repeat(260)}@x.co`, hdrs())).toEqual({ ok: false, error: SHOPPER_ERRORS.tooLong });
  });

  it("caps emails per address and limits per IP", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    await makeShopper(A, "cap");
    browser.ip = `7.7.${SUFFIX.length}.7`;
    for (let i = 0; i < 5; i++) expect((await auth.requestShopperReset(A.slug, emailOf("cap"), hdrs())).ok).toBe(true);
    expect(await prisma.emailOutbox.count({ where: { kind: "shopper_reset", to: emailOf("cap") } })).toBe(auth.SHOPPER_LIMITS.forgotPerEmail.limit);
    let last;
    for (let i = 0; i < auth.SHOPPER_LIMITS.forgotPerIp.limit; i++) last = await auth.requestShopperReset(A.slug, emailOf("cap"), hdrs());
    expect(last).toEqual({ ok: false, error: SHOPPER_ERRORS.tooMany });
  });

  it("a link works once, ends every session and signs this browser in", async () => {
    const s = await makeShopper(A, "reset");
    const phone = token()!;
    await auth.requestShopperReset(A.slug, emailOf("reset"), hdrs());
    const t = await linkFor(A, "reset");
    expect(await auth.resetTokenShopper(A.id, t)).not.toBeNull();
    browser.jar.clear();
    expect(await resetAction(A.slug, { errors: {} }, signupForm({ token: t, next: "short", again: "short" }))).toEqual({ errors: { next: SHOPPER_ERRORS.resetShort } });
    expect(await resetAction(A.slug, { errors: {} }, signupForm({ token: t, next: NEW_PASSWORD, again: "different words" }))).toEqual({ errors: { again: SHOPPER_ERRORS.noMatch } });
    expect(await resetAction(A.slug, { errors: {} }, signupForm({ token: t, next: "x".repeat(129), again: "" }))).toEqual({ errors: { next: SHOPPER_ERRORS.tooLong } });
    expect(await nextError(resetAction(A.slug, { errors: {} }, signupForm({ token: t, next: NEW_PASSWORD, again: NEW_PASSWORD })))).toContain(`;/${A.slug}/account/reset/done;`);
    expect(await auth.shopperForToken(A.id, phone)).toBeNull();
    expect((await auth.getShopper(A.slug))?.id).toBe(s.id);
    expect(await prisma.shopperSession.count({ where: { shopperId: s.id } })).toBe(1);
    // Used once.
    expect(await auth.resetTokenShopper(A.id, t)).toBeNull();
    expect(await nextError(resetAction(A.slug, { errors: {} }, signupForm({ token: t, next: NEW_PASSWORD, again: NEW_PASSWORD })))).toContain(`;/${A.slug}/account/forgot;`);
    browser.jar.clear();
    expect((await auth.signIn(A.slug, { email: emailOf("reset"), password: PASSWORD }, hdrs())).ok).toBe(false);
    expect((await auth.signIn(A.slug, { email: emailOf("reset"), password: NEW_PASSWORD }, hdrs())).ok).toBe(true);
  });

  it("a link expires after 30 minutes, belongs to its store, and a newer one replaces it", async () => {
    await makeShopper(A, "expire");
    const now = new Date();
    await auth.requestShopperReset(A.slug, emailOf("expire"), hdrs(), now);
    const t = await linkFor(A, "expire");
    expect(await auth.resetTokenShopper(A.id, t, new Date(now.getTime() + auth.RESET_TTL_MS - 1000))).not.toBeNull();
    expect(await auth.resetTokenShopper(A.id, t, new Date(now.getTime() + auth.RESET_TTL_MS + 1))).toBeNull();
    expect(await auth.resetShopperPassword(A.slug, t, NEW_PASSWORD, NEW_PASSWORD, hdrs(), new Date(now.getTime() + auth.RESET_TTL_MS + 1))).toEqual({ ok: false, expired: true });
    expect(await auth.resetTokenShopper(B.id, t)).toBeNull();
    expect(await auth.resetShopperPassword(B.slug, t, NEW_PASSWORD, NEW_PASSWORD, hdrs())).toEqual({ ok: false, expired: true });
    expect(await auth.resetTokenShopper(A.id, "not-a-token")).toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    await auth.requestShopperReset(A.slug, emailOf("expire"), hdrs());
    const t2 = await linkFor(A, "expire");
    expect(t2).not.toBe(t);
    expect(await auth.resetTokenShopper(A.id, t)).toBeNull();
    expect(await auth.resetTokenShopper(A.id, t2)).not.toBeNull();
  });

  it("limits Save new password per IP", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    browser.ip = `6.6.${SUFFIX.length}.6`;
    let last;
    for (let i = 0; i <= auth.SHOPPER_LIMITS.resetPerIp.limit; i++) last = await auth.resetShopperPassword(A.slug, "x", NEW_PASSWORD, NEW_PASSWORD, hdrs());
    expect(last).toEqual({ ok: false, errors: { next: SHOPPER_ERRORS.tooMany } });
  });

  it("Save new password is limited per store too, from many IPs", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const C = await makeStore("resetcap");
    let last;
    for (let i = 0; i <= auth.SHOPPER_LIMITS.resetPerStore.limit; i++) {
      browser.ip = `5.${i % 250}.${Math.floor(i / 250)}.${SUFFIX.length}`;
      last = await auth.resetShopperPassword(C.slug, "x", NEW_PASSWORD, NEW_PASSWORD, hdrs());
    }
    expect(last).toEqual({ ok: false, errors: { next: SHOPPER_ERRORS.tooMany } });
    browser.ip = "5.250.250.250";
    expect(await auth.resetShopperPassword(A.slug, "x", NEW_PASSWORD, NEW_PASSWORD, hdrs())).toEqual({ ok: false, expired: true });
  });
});

describe("the emails, words as drawn", () => {
  it("EM-welcome", () => {
    const e = welcomeEmail({ storeName: "Kgosi demo: Grocery", firstName: "Thandi", email: "you@email.com", shopUrl: "https://kgosi.shop/g" }, "https://kgosi.shop");
    expect(e.subject).toBe("Welcome to Kgosi demo: Grocery");
    for (const line of [
      "Your account",
      "Welcome, Thandi. Your account is ready.",
      "You made an account with Kgosi demo: Grocery using you@email.com. Sign in with this email and your password to see your orders, track them and use your saved addresses.",
      "Start shopping",
      "Didn’t make this account? Reply to this email and the store will close it.",
      "You get this email because you made an account with Kgosi demo: Grocery. This account only works in this store. Store runs on Kgosi.",
    ]) expect(e.text).toContain(line);
    expect(e.html).toContain("https://kgosi.shop/g");
  });

  it("EM-shop-reset", () => {
    const e = shopResetEmail({ storeName: "Kgosi demo: Grocery", email: "you@email.com", resetUrl: "https://kgosi.shop/g/account/reset?token=abc" }, "https://kgosi.shop");
    expect(e.subject).toBe("Reset your password for Kgosi demo: Grocery");
    for (const line of [
      "Set a new password",
      "Someone asked to reset the password for you@email.com at Kgosi demo: Grocery. If it was you, set a new one below. The link works for 30 minutes and only once.",
      "Didn’t ask for this? Ignore this email. Your password stays the same.",
      "This account only works in this store. Store runs on Kgosi.",
    ]) expect(e.text).toContain(line);
  });
});

describe("the new emails (approved in principle 29 Dec)", () => {
  it("EM-shop-confirm", () => {
    const e = shopConfirmEmail({ storeName: "Kgosi demo: Grocery", email: "you@email.com", confirmUrl: "https://kgosi.shop/g/account/confirm?token=abc" }, "https://kgosi.shop");
    expect(e.subject).toBe("Finish setting up your account at Kgosi demo: Grocery");
    for (const line of [
      "Your account",
      "Finish setting up your account",
      "Someone made an account for you@email.com at Kgosi demo: Grocery. If it was you, confirm your email below. The link works for 24 hours and only once.",
      "Confirm my email",
      "Didn’t make this account? Ignore this email. Nothing is set up without it.",
      "This account only works in this store. Store runs on Kgosi.",
    ]) expect(e.text).toContain(line);
    expect(e.html).toContain("https://kgosi.shop/g/account/confirm?token=abc");
  });

  it("EM-shop-registered", () => {
    const e = shopRegisteredEmail({ storeName: "Kgosi demo: Grocery", email: "you@email.com", signinUrl: "https://kgosi.shop/g/account/signin", resetUrl: "https://kgosi.shop/g/account/forgot" }, "https://kgosi.shop");
    expect(e.subject).toBe("You already have an account at Kgosi demo: Grocery");
    for (const line of [
      "You already have an account",
      "Someone tried to make an account for you@email.com at Kgosi demo: Grocery. This email already has one here, so nothing changed. Sign in, or reset your password if you’ve forgotten it.",
      "Sign in",
      "Reset password",
      "Didn’t try this? Ignore this email. Your account stays the same.",
    ]) expect(e.text).toContain(line);
    expect(e.html).toContain("https://kgosi.shop/g/account/signin");
    expect(e.html).toContain("https://kgosi.shop/g/account/forgot");
  });
});

describe("the pages, words as drawn", () => {
  const has = (t: string) => expect(screen.getAllByText((_c, el) => el?.textContent === t).length).toBeGreaterThan(0);

  it("GR-signin", async () => {
    await show(await SigninPage({ params: params(A.slug), searchParams: Promise.resolve({ next: `/${A.slug}/cart` }) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
    has("Your account");
    has(`See your orders and save your delivery details. Your account here is for ${A.name} only.`);
    expect(screen.getByLabelText("Email").getAttribute("placeholder")).toBe("you@email.com");
    expect(screen.getByLabelText("Password").getAttribute("placeholder")).toBe("Your password");
    expect(screen.getByRole("link", { name: "Forgot your password?" }).getAttribute("href")).toBe(`/${A.slug}/account/forgot`);
    expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href")).toBe(`/${A.slug}/account/signup`);
    has("New here? Create an account");
    expect((document.querySelector('input[name="next"]') as HTMLInputElement).value).toBe(`/${A.slug}/cart`);
    expect(screen.getByRole("button", { name: /Sign in/ })).toBeTruthy();
  });

  it("GR-signup", async () => {
    await show(await SignupPage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create an account");
    has(`Check out faster, follow your orders and keep your delivery addresses. Your account here is for ${A.name} only.`);
    for (const l of ["First name", "Last name", "Email", "Password"]) expect(screen.getByLabelText(l)).toBeTruthy();
    expect((screen.getByLabelText("First name") as HTMLInputElement).placeholder).toBe("Thandi");
    expect((screen.getByLabelText("Last name") as HTMLInputElement).placeholder).toBe("Mokoena");
    has("At least 12 characters. A short sentence works well.");
    has(`Send me news and offers from ${A.name}. You can stop these any time.`);
    has("By creating an account you agree to this store’s terms and privacy notice.");
    expect(screen.getByRole("link", { name: "terms" }).getAttribute("href")).toBe("/terms");
    expect(screen.getByRole("link", { name: "privacy notice" }).getAttribute("href")).toBe("/privacy");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(`/${A.slug}/account/signin`);
    expect(screen.getByText("Create account", { selector: "span" }).getAttribute("aria-current")).toBe("page");
  });

  it("Check your email to finish, in place after Create account (new, in GR-forgot-sent's style)", async () => {
    await show(await SignupPage({ params: params(A.slug) }));
    (screen.getByLabelText("First name") as HTMLInputElement).value = "Thandi";
    (screen.getByLabelText("Last name") as HTMLInputElement).value = "M";
    (screen.getByLabelText("Email") as HTMLInputElement).value = emailOf("checkpage");
    const pw = screen.getByLabelText("Password") as HTMLInputElement;
    pw.value = PASSWORD;
    await act(async () => {
      pw.form!.requestSubmit();
    });
    await screen.findByText("Check your email to finish");
    has("Your account");
    has(`We've sent a link to ${emailOf("checkpage")}. Open it to finish setting up your account.`);
    expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe(`/${A.slug}/account/signin`);
    expect(document.querySelector("section")!.className).not.toContain("splitWide");
  });

  it("GR-signup-done, after the confirmation link; GR-signin without a session", async () => {
    expect(await nextError(WelcomePage({ params: params(A.slug) }))).toContain("account/signin?next=");
    await makeShopper(A, "welcome");
    await show(await WelcomePage({ params: params(A.slug) }));
    has("Account created");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome, Thandi");
    has(`You’re signed in as ${emailOf("welcome")}.`);
    has("Your account is ready. Next time, sign in with your email and password to see your orders and use your saved addresses.");
    expect(screen.getByRole("link", { name: /Start shopping/ }).getAttribute("href")).toBe(`/${A.slug}/aisles`);
    expect(screen.getByRole("link", { name: "Go to your account" }).getAttribute("href")).toBe(`/${A.slug}/account`);
  });

  it("GR-signedout", async () => {
    await show(await SignedOutPage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("You’re signed out");
    has("Signed out");
    has("Your bag stays on this device. Sign in again to see your orders and saved addresses.");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(`/${A.slug}/account/signin`);
    expect(screen.getByRole("link", { name: /Keep shopping/ }).getAttribute("href")).toBe(`/${A.slug}/aisles`);
  });

  it("GR-forgot, then GR-forgot-sent in place", async () => {
    await show(await ForgotPage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Forgot your password");
    has("Type the email you signed up with. We'll send a link to set a new password.");
    expect(screen.getByRole("button", { name: /Send reset link/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe(`/${A.slug}/account/signin`);
    const box = screen.getByLabelText("Email") as HTMLInputElement;
    box.value = emailOf("sentpage");
    await act(async () => {
      box.form!.requestSubmit();
    });
    await screen.findByText("Check your email");
    has(`If there's an account for ${emailOf("sentpage")}, a link to set a new password is on its way. It works for 30 minutes and only once.`);
    has("Can't see it? Look in spam, or wait a minute and send it again. For your safety we don't say whether an email has an account.");
    expect(screen.getByRole("button", { name: "Send it again" })).toBeTruthy();
  });

  it("GR-reset with a live link; a dead link goes to GR-forgot", async () => {
    expect(await nextError(ResetPage({ params: params(A.slug), searchParams: Promise.resolve({ token: "dead" }) }))).toContain(`;/${A.slug}/account/forgot;`);
    expect(await nextError(ResetPage({ params: params(A.slug), searchParams: Promise.resolve({}) }))).toContain(`;/${A.slug}/account/forgot;`);
    await makeShopper(A, "resetpage");
    await auth.requestShopperReset(A.slug, emailOf("resetpage"), hdrs());
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { kind: "shopper_reset", to: emailOf("resetpage") } });
    const t = mail.body.match(/token=([A-Za-z0-9_-]{43})/)![1];
    await show(await ResetPage({ params: params(A.slug), searchParams: Promise.resolve({ token: t }) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Set a new password");
    has("Use at least 12 characters. A short sentence you'll remember works well.");
    expect(screen.getByLabelText("New password")).toBeTruthy();
    expect(screen.getByLabelText("Type it again")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Save new password/ })).toBeTruthy();
  });

  it("GR-reset-done", async () => {
    expect(await nextError(ResetDonePage({ params: params(A.slug) }))).toContain("account/signin");
    await makeShopper(A, "donepage");
    await show(await ResetDonePage({ params: params(A.slug) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Password changed");
    has("You're signed in. To keep your account safe, we signed you out on your other devices.");
    expect(screen.getByRole("link", { name: /Go to your account/ }).getAttribute("href")).toBe(`/${A.slug}/account`);
  });

  it("the account page sends a signed-out browser to sign-in; other kinds 404; a store on hold draws nothing", async () => {
    expect(await nextError(AccountPage({ params: params(A.slug) }))).toContain(`;/${A.slug}/account/signin?next=`);
    expect(await nextError(SigninPage({ params: params(bakery.slug), searchParams: none() }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    for (const page of [AccountPage, SignupPage, WelcomePage, SignedOutPage, ForgotPage, ResetDonePage]) {
      expect(await page({ params: params(held.slug) })).toBeNull();
    }
    expect(await SigninPage({ params: params(held.slug), searchParams: none() })).toBeNull();
    expect(await ResetPage({ params: params(held.slug), searchParams: none() })).toBeNull();
  });
});

describe("the header and footer link to the account", () => {
  it("turns the footer's Account on for Grocery stores", () => {
    expect(GROCERY_SHOWN.footerAccount).toBe(true);
    const cols = groceryFooterColumns("g", { email: null, whatsapp: null, instagram: null, facebook: null }, true, false, GROCERY_SHOWN);
    expect(cols.find((c) => c.heading === "Brand")?.items).toContainEqual({ label: "Account", href: "/g/account" });
  });

  it("the StoreShell gives a Grocery store the account icon", () => {
    const src = readFileSync(path.join(process.cwd(), "components/storefront/StoreShell.tsx"), "utf8");
    expect(src).toContain("account: showCart && (grocery || shelf) ? accountPath(slug) : null");
  });
});

describe("the drawn sizes", () => {
  const css = readFileSync(path.join(process.cwd(), "components/storefront/account/Account.module.css"), "utf8");
  it("matches the drawings at 1440 and 390", () => {
    for (const v of [
      "grid-template-columns: 1fr 1fr;\n  gap: 64px;\n  padding: 72px var(--gutter);\n  max-width: 1100px;",
      "font-size: 64px;\n  line-height: 0.95;",
      "height: 46px;\n  padding: 0 14px;",
      "height: 52px; padding: 0 28px; font-size: 13px; width: 100%;",
      ".mast { padding: 56px var(--gutter) 32px;",
      ".split { grid-template-columns: 1fr; gap: 28px; padding: 40px var(--gutter); }",
      ".disp { font-size: 44px; }",
      ".splitWide { gap: 32px; }",
      ".disp40 { font-size: 40px; }",
      ".mast { padding: 40px var(--gutter) 32px; }",
      "padding: 18px 20px;",
      ".tabPad { padding: 12px 0; min-height: 0; }",
    ]) expect(css).toContain(v);
  });
});
