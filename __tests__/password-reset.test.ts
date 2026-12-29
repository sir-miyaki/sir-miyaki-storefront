// The owner's forgot-password steps (main canvas KW-forgot, KW-forgot-sent,
// KW-reset, KW-reset-done, approved 28 Dec 2026), against the test database
// and the real Better Auth handler: the words, who may open each page, the
// token used once and for 30 minutes, the same answer for every address,
// the limits, and every other sign-in ended.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { randomBytes } from "node:crypto";

const req: { headers: Headers } = { headers: new Headers() };
vi.mock("next/headers", () => ({
  headers: async () => req.headers,
  cookies: async () => ({ get: () => undefined, set: vi.fn(), getAll: () => [] }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/signin",
}));

import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { auth, SERVER_ONLY_PATHS } from "@/lib/kgosi-auth";
import { publicUrl } from "@/lib/secret";
import { LIMITS, resetRateLimits } from "@/lib/rate-limit";
import { emailKey, recordFailure, isLocked } from "@/lib/login-guard";
import { BAD_EMAIL, cleanToken, requestReset, resetErrors, resetWithToken, tokenIsLive } from "@/lib/password-reset";
import { PASSWORD_ERRORS, TOO_LONG, TOO_MANY } from "@/lib/dashboard/security-text";
import { forgotAction } from "@/app/signin/forgot/actions";
import { resetAction } from "@/app/signin/reset/actions";
import ForgotPage from "@/app/signin/forgot/page";
import ResetPage from "@/app/signin/reset/page";
import ResetDonePage from "@/app/signin/reset/done/page";
import ResetExpiredPage from "@/app/signin/reset/expired/page";

const RUN = randomBytes(4).toString("hex");
const BASE = publicUrl();
const PASSWORD = "correct horse battery staple";
const NEW_PASSWORD = "a brand new long password";
const userIds: string[] = [];
const storeIds: string[] = [];
const NET = `10.${parseInt(RUN.slice(0, 2), 16)}.`;
let ipSeq = 0;
const nextIp = () => {
  ipSeq++;
  return `${NET}${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
};
const ipHeaders = (ip = nextIp()) => new Headers({ "x-real-ip": ip, origin: BASE });

async function owner(tag: string) {
  const id = `rst-${tag}-${RUN}`;
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, name: "Amahle Dube", role: "member" } });
  await prisma.account.create({ data: { id: `a-${id}`, accountId: id, providerId: "credential", userId: id, password: await hashPassword(PASSWORD) } });
  userIds.push(id);
  const store = await prisma.store.create({ data: { slug: `rst-${RUN}-${storeIds.length}`, name: "Kgosi demo: Streetwear", members: { create: { userId: id, role: "owner" } } } });
  storeIds.push(store.id);
  return { id, email, store };
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return auth.handler(
    new Request(`${BASE}/api/kauth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-real-ip": nextIp(), ...headers },
      body: JSON.stringify(body),
    }),
  );
}
const signIn = (email: string, password: string) => post("/sign-in/email", { email, password });

async function tokenFor(userId: string): Promise<string> {
  const row = await prisma.verification.findFirstOrThrow({ where: { value: userId, identifier: { startsWith: "reset-password:" } }, orderBy: { createdAt: "desc" } });
  return row.identifier.slice("reset-password:".length);
}

const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
const text = (m: string) =>
  m
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    return await fn();
  } catch (e) {
    return (e as Error).message;
  }
};
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const resetPage = (token?: string) => ResetPage({ searchParams: Promise.resolve(token === undefined ? {} : { token }) });

beforeEach(() => {
  resetRateLimits();
  req.headers = ipHeaders();
});
afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.loginFailure.deleteMany({ where: { emailHash: { in: userIds.map((id) => emailKey(`${id}@example.test`)!) } } });
  await prisma.verification.deleteMany({ where: { value: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.rateLimit.deleteMany({ where: { key: { contains: NET } } });
});

describe("KW-forgot and KW-forgot-sent", () => {
  it("draws the form with the approved words", async () => {
    const t = text(await html(ForgotPage()));
    expect(t).toContain("Kgosi Forgot your password Type the email you signed up with. We'll send a link to set a new password.");
    expect(t).toContain("Email");
    expect(t).toContain("Send reset link");
    expect(t).toContain("Back to sign in");
    const m = await html(ForgotPage());
    expect(m).toContain('placeholder="you@email.com"');
    expect(m).toContain('href="/signin"');
  });

  it("sends a signed-in person to the dashboard", async () => {
    const o = await owner("in");
    const res = await signIn(o.email, PASSWORD);
    req.headers = new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), "x-real-ip": nextIp() });
    expect(await outcome(() => ForgotPage())).toBe("REDIRECT /dashboard");
    const done = text(await html(ResetDonePage()));
    expect(done).toContain("Kgosi Password changed You're signed in. To keep your account safe, we signed you out on your other devices.");
    expect(done).toContain("Go to your dashboard");
  });

  it("gives the same answer for an owner, a staff member and an address with no account, and emails only the owner", async () => {
    const o = await owner("same");
    const staffId = `rst-staff-${RUN}`;
    await prisma.user.create({ data: { id: staffId, email: `${staffId}@example.test`, name: "Sipho" } });
    userIds.push(staffId);
    await prisma.storeMember.create({ data: { storeId: o.store.id, userId: staffId, role: "staff" } });
    const nobody = `nobody-${RUN}@example.test`;
    const answers = await Promise.all([o.email, `${staffId}@example.test`, nobody].map((email) => forgotAction({ sentTo: null, error: null }, form({ email: ` ${email.toUpperCase()} ` }))));
    expect(answers).toEqual([
      { sentTo: o.email, error: null },
      { sentTo: `${staffId}@example.test`, error: null },
      { sentTo: nobody, error: null },
    ]);
    await vi.waitFor(async () => expect(await prisma.emailOutbox.count({ where: { storeId: o.store.id, kind: "owner_reset" } })).toBe(1));
    expect(await prisma.emailOutbox.count({ where: { to: { in: [`${staffId}@example.test`, nobody] } } })).toBe(0);
    const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: o.store.id, kind: "owner_reset" } });
    // EM-owner-reset's link goes through Better Auth to KW-reset.
    expect(mail.body).toContain(`${BASE}/api/kauth/reset-password/${await tokenFor(o.id)}?callbackURL=${encodeURIComponent(`${BASE}/signin/reset`)}`);
  });

  it("checks the address, and counts asks per address and per IP", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    expect(await forgotAction({ sentTo: null, error: null }, form({ email: "not an email" }))).toEqual({ sentTo: null, error: BAD_EMAIL });
    expect(await requestReset(`${"a".repeat(260)}@x.co`, ipHeaders())).toEqual({ ok: false, error: TOO_LONG });
    expect(await requestReset(undefined, ipHeaders())).toEqual({ ok: false, error: BAD_EMAIL });

    const o = await owner("lim");
    for (let i = 0; i < LIMITS.resetPerEmail.limit + 2; i++) expect(await requestReset(o.email, ipHeaders())).toEqual({ ok: true, email: o.email });
    await vi.waitFor(async () => expect(await prisma.emailOutbox.count({ where: { storeId: o.store.id, kind: "owner_reset" } })).toBe(LIMITS.resetPerEmail.limit));

    const ip = nextIp();
    let last;
    for (let i = 0; i <= LIMITS.resetRequest.limit; i++) last = await requestReset(`x${i}-${RUN}@example.test`, ipHeaders(ip));
    expect(last).toEqual({ ok: false, error: TOO_MANY });
    vi.unstubAllEnvs();
  });

  it("never shows a failure to send", async () => {
    const spy = vi.spyOn(auth.api, "requestPasswordReset").mockRejectedValueOnce(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await requestReset(`fail-${RUN}@example.test`, ipHeaders())).toEqual({ ok: true, email: `fail-${RUN}@example.test` });
      expect(err).toHaveBeenCalledWith("[password-reset] request failed", { status: "failed" });
    } finally {
      spy.mockRestore();
      err.mockRestore();
    }
  });

  it("answers the browser only through these steps: Better Auth's own endpoints are closed, the email's link stays open", async () => {
    for (const p of ["/request-password-reset", "/reset-password"]) expect(SERVER_ONLY_PATHS.has(p)).toBe(true);
    const o = await owner("http");
    expect((await post("/request-password-reset", { email: o.email, redirectTo: `${BASE}/signin/reset` })).status).toBe(404);
    expect((await post("/reset-password", { token: "x".repeat(24), newPassword: NEW_PASSWORD })).status).toBe(404);
    await requestReset(o.email, ipHeaders());
    const token = await tokenFor(o.id);
    const res = await auth.handler(new Request(`${BASE}/api/kauth/reset-password/${token}?callbackURL=${encodeURIComponent(`${BASE}/signin/reset`)}`, { headers: { "x-real-ip": nextIp() } }));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${BASE}/signin/reset?token=${token}`);
  });
});

describe("KW-reset and KW-reset-done", () => {
  it("draws the form for a live token, and sends any other visit to KW-forgot", async () => {
    const o = await owner("page");
    await requestReset(o.email, ipHeaders());
    const token = await tokenFor(o.id);
    const m = await html(resetPage(token));
    const t = text(m);
    expect(t).toContain("Kgosi Set a new password Use at least 12 characters. A short sentence you'll remember works well.");
    expect(t).toContain("New password Type it again Save new password");
    expect(m).toContain(`name="token" value="${token}"`);
    expect(m.match(/type="password"/g)).toHaveLength(2);
    for (const bad of [undefined, "", "../etc", "x".repeat(24)]) expect(await outcome(() => resetPage(bad))).toBe("REDIRECT /signin/reset/expired");
    // Past its 30 minutes.
    await prisma.verification.updateMany({ where: { identifier: `reset-password:${token}` }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await outcome(() => resetPage(token))).toBe("REDIRECT /signin/reset/expired");
    expect(await tokenIsLive(null)).toBeNull();
  });

  it("draws KW-reset-expired word for word, with Send a new link into KW-forgot (approved 29 Dec)", () => {
    const m = renderToStaticMarkup(ResetExpiredPage());
    expect(text(m)).toContain("Kgosi This link has expired A reset link works for 30 minutes and only once. Ask for a new one and use it straight away. Send a new link");
    expect(m).toContain('href="/signin/forgot"');
    expect(m).not.toContain("Open the email");
  });

  it("checks the new password with the approved lines", async () => {
    expect(resetErrors("short", "short")).toEqual({ next: PASSWORD_ERRORS.tooShort });
    expect(resetErrors("x".repeat(129), "")).toEqual({ next: TOO_LONG });
    expect(resetErrors(NEW_PASSWORD, "something else")).toEqual({ again: PASSWORD_ERRORS.noMatch });
    expect(await resetAction({ errors: {} }, form({ token: "t", next: NEW_PASSWORD, again: "nope" }))).toEqual({ errors: { again: PASSWORD_ERRORS.noMatch } });
    expect(await resetAction({ errors: {} }, new FormData())).toEqual({ errors: { next: PASSWORD_ERRORS.tooShort } });
    expect(cleanToken(42)).toBeNull();
  });

  it("saves the password once, ends every other sign-in, unlocks the account and signs in here", async () => {
    const o = await owner("flow");
    expect((await signIn(o.email, PASSWORD)).status).toBe(200);
    expect((await signIn(o.email, PASSWORD)).status).toBe(200);
    const old = await prisma.session.findMany({ where: { userId: o.id }, select: { id: true } });
    expect(old).toHaveLength(2);
    const key = emailKey(o.email)!;
    for (let i = 0; i < 10; i++) await recordFailure(key);
    expect(await isLocked(key)).toBe(true);

    await requestReset(o.email, ipHeaders());
    const token = await tokenFor(o.id);
    expect(await outcome(() => resetAction({ errors: {} }, form({ token, next: NEW_PASSWORD, again: NEW_PASSWORD })))).toBe("REDIRECT /signin/reset/done");

    const now = await prisma.session.findMany({ where: { userId: o.id }, select: { id: true } });
    expect(now).toHaveLength(1);
    expect(old.map((s) => s.id)).not.toContain(now[0].id);
    expect(await isLocked(key)).toBe(false);
    expect((await signIn(o.email, PASSWORD)).status).toBe(401);
    expect((await signIn(o.email, NEW_PASSWORD)).status).toBe(200);

    // The same link again: used up.
    expect(await prisma.verification.count({ where: { identifier: `reset-password:${token}` } })).toBe(0);
    expect(await outcome(() => resetAction({ errors: {} }, form({ token, next: "another long password!", again: "another long password!" })))).toBe("REDIRECT /signin/reset/expired");
    expect((await signIn(o.email, "another long password!")).status).toBe(401);
  });

  it("asks for the code next when two-step sign-in is on", async () => {
    const o = await owner("2fa");
    await prisma.user.update({ where: { id: o.id }, data: { twoFactorEnabled: true } });
    await prisma.twoFactor.create({ data: { id: `tf-${o.id}`, userId: o.id, secret: "x", backupCodes: "x", verified: true } });
    await requestReset(o.email, ipHeaders());
    const token = await tokenFor(o.id);
    expect(await outcome(() => resetAction({ errors: {} }, form({ token, next: NEW_PASSWORD, again: NEW_PASSWORD })))).toBe(
      `REDIRECT /signin/two-step?next=${encodeURIComponent("/signin/reset/done")}`,
    );
    expect(await prisma.session.count({ where: { userId: o.id } })).toBe(0);
  });

  it("counts saves per IP, and treats a token Better Auth refuses as used", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const ip = nextIp();
    let last;
    for (let i = 0; i <= LIMITS.resetPassword.limit; i++) last = await resetWithToken("y".repeat(24), NEW_PASSWORD, NEW_PASSWORD, ipHeaders(ip));
    expect(last).toEqual({ ok: false, errors: { next: TOO_MANY } });
    vi.unstubAllEnvs();
    resetRateLimits();

    const o = await owner("race");
    await requestReset(o.email, ipHeaders());
    const token = await tokenFor(o.id);
    const spy = vi.spyOn(auth.api, "resetPassword").mockRejectedValueOnce(Object.assign(new (await import("better-auth/api")).APIError("BAD_REQUEST"), {}));
    try {
      expect(await resetWithToken(token, NEW_PASSWORD, NEW_PASSWORD, ipHeaders())).toEqual({ ok: false, expired: true });
    } finally {
      spy.mockRestore();
    }
    const boom = vi.spyOn(auth.api, "resetPassword").mockRejectedValueOnce(new Error("db down"));
    try {
      await expect(resetWithToken(token, NEW_PASSWORD, NEW_PASSWORD, ipHeaders())).rejects.toThrow("db down");
    } finally {
      boom.mockRestore();
    }
  });

  it("sends a signed-out visit to the done page to sign in", async () => {
    expect(await outcome(() => ResetDonePage())).toBe("REDIRECT /signin");
  });
});
