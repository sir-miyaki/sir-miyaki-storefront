// Build plan step 4: Settings, Security (main canvas OS-security,
// OS-security-pw, OS-security-pwwrong, OS-security-pwdone, OS-2fa-setup,
// OS-2fa-codes, OS-2fa-on, OS-session-out; canvas 2 OS-2fa-off,
// OS-session-out-all; design file 3 OS-2fa-password, OS-2fa-setup-wrong,
// OS-2fa-off-wrong) and the sign-in code step (KW-2fa, KW-2fa-wrong,
// KW-2fa-backup),
// against the test database and the real Better Auth handler: the words, the
// security rules (current password needed, other sessions ended, secrets
// stored encrypted, codes once, the password to turn off, only one's own
// sessions), who may open it, and the server actions.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { randomBytes } from "node:crypto";

const req: { headers: Headers } = { headers: new Headers() };
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  headers: async () => req.headers,
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: vi.fn(),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { hashPassword, symmetricDecrypt } from "better-auth/crypto";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { prisma } from "@/lib/db";
import { auth, BACKUP_ALPHABET, backupCodes, SERVER_ONLY_PATHS } from "@/lib/kgosi-auth";
import { publicUrl } from "@/lib/secret";
import { resetRateLimits } from "@/lib/rate-limit";
import { LOCK_AFTER, emailKey } from "@/lib/login-guard";
import { claimStep, stepOf, spendTotpCode } from "@/lib/totp-step";
import {
  SETUP_MS,
  changePassword,
  checkPassword,
  confirmTwoStep,
  loadSecurity,
  newBackupCodes,
  pendingTwoStep,
  signOutOthers,
  signOutSession,
  startTwoStep,
  turnOffTwoStep,
} from "@/lib/dashboard/security";
import {
  DEVICE_LABELS,
  PASSWORD_ERRORS,
  TOO_MANY,
  WRONG_CODE,
  WRONG_OFF_PASSWORD,
  WRONG_SETUP_CODE,
  cleanCode,
  dayMonth,
  deviceFrom,
  groupBackupCode,
  groupKey,
  lastUsed,
  passwordErrors,
} from "@/lib/dashboard/security-text";
import { readSignedValue, waitingSignIn } from "@/lib/two-step-signin";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { moreSections } from "@/lib/dashboard/more";
import SecurityPage from "@/app/dashboard/[slug]/settings/security/page";
import TwoStepPage from "@/app/signin/two-step/page";
import {
  changePasswordAction,
  confirmTwoStepAction,
  newBackupCodesAction,
  signOutOthersAction,
  signOutSessionAction,
  turnOffTwoStepAction,
  twoStepPasswordAction,
} from "@/app/dashboard/[slug]/settings/security/actions";

const RUN = randomBytes(4).toString("hex");
const BASE = publicUrl();
const PASSWORD = "correct horse battery staple";
const NEW_PASSWORD = "a brand new long password";
const userIds: string[] = [];
const storeIds: string[] = [];
let ipSeq = 0;
const NET = `10.${parseInt(RUN.slice(0, 2), 16)}.`;
const nextIp = () => {
  ipSeq++;
  return `${NET}${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
};

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};

async function makeUser(tag: string) {
  const id = `sec-${tag}-${RUN}`;
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, name: "Amahle Dube", role: "member" } });
  await prisma.account.create({ data: { id: `a-${id}`, accountId: id, providerId: "credential", userId: id, password: await hashPassword(PASSWORD) } });
  userIds.push(id);
  return { id, email };
}

async function makeStore(owner: string) {
  const store = await prisma.store.create({
    data: {
      slug: `sec-${RUN}-${storeIds.length}`,
      name: "Kgosi demo: Streetwear",
      members: { create: { userId: owner, role: "owner" } },
      subscription: { create: { plan: "middle", status: "active", amountCents: 103500, paidUntil: new Date(Date.now() + 20 * 86_400_000) } },
    },
  });
  storeIds.push(store.id);
  return store;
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

/** The cookies a response sets, as one Cookie header. */
function cookieHeader(res: Response, prior = ""): string {
  const map = new Map(prior ? prior.split("; ").map((c) => c.split("=", 2) as [string, string]) : []);
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = pair.indexOf("=");
    const name = pair.slice(0, at);
    const value = pair.slice(at + 1);
    if (/max-age=0/i.test(line) || value === "") map.delete(name);
    else map.set(name, value);
  }
  return [...map].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function signInAs(email: string, ua = UA.iphone, password = PASSWORD) {
  const res = await post("/sign-in/email", { email, password }, { "user-agent": ua });
  return { res, cookie: cookieHeader(res) };
}

/** Act as this browser in the server actions and pages. */
function useBrowser(cookie: string, ua = UA.iphone) {
  req.headers = new Headers({ cookie, "user-agent": ua, origin: BASE });
  jar.clear();
  for (const c of cookie.split("; ").filter(Boolean)) {
    const at = c.indexOf("=");
    jar.set(c.slice(0, at), decodeURIComponent(c.slice(at + 1)));
  }
}

const html = async (el: Promise<unknown>) => renderToStaticMarkup((await el) as ReactElement);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    return await fn();
  } catch (e) {
    return (e as Error).message;
  }
};
const page = (slug: string, sp: Record<string, string> = {}) => SecurityPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(sp) });
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const totpFor = (key: string) => createOTP(new Uint8Array(base32.decode(key))).totp();
/** The code for the next 30-second step: still inside the accepted window. */
const nextStepCode = (key: string) => createOTP(new Uint8Array(base32.decode(key))).hotp(Math.floor(Date.now() / 30_000) + 1);

/** OS-2fa-password then OS-2fa-setup: the right password starts a key. */
async function begin(u: { id: string; email: string }) {
  expect(await startTwoStep(u.id, PASSWORD)).toBe("ok");
  return (await pendingTwoStep(u.id, u.email))!;
}

beforeAll(() => resetRateLimits());
beforeEach(() => useBrowser(""));
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.loginFailure.deleteMany({ where: { emailHash: { in: userIds.map((id) => emailKey(`${id}@example.test`)!) } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.rateLimit.deleteMany({ where: { key: { contains: NET } } });
});

describe("the words (security-text)", () => {
  it("checks a new password with the approved lines", () => {
    expect(passwordErrors("", "short", "short")).toEqual({ current: PASSWORD_ERRORS.wrongCurrent, next: "Use at least 12 characters." });
    expect(passwordErrors("x".repeat(129), NEW_PASSWORD, NEW_PASSWORD)).toEqual({ current: "Make this shorter." });
    expect(passwordErrors(PASSWORD, "y".repeat(129), "y".repeat(129))).toEqual({ next: "Make this shorter." });
    expect(passwordErrors(PASSWORD, PASSWORD, PASSWORD)).toEqual({ next: "Use a new password, not your current one." });
    expect(passwordErrors(PASSWORD, NEW_PASSWORD, "something else entirely")).toEqual({ again: "These don’t match. Type the new password again." });
    expect(passwordErrors(PASSWORD, NEW_PASSWORD, NEW_PASSWORD)).toEqual({});
    expect(PASSWORD_ERRORS.wrongCurrent).toBe("That isn't your current password. Try again.");
  });

  it("names devices by browser and system only", () => {
    expect(deviceFrom(UA.iphone)).toEqual({ label: "Safari on iPhone", icon: "smartphone" });
    expect(deviceFrom(UA.windows)).toEqual({ label: "Chrome on Windows", icon: "laptop" });
    expect(deviceFrom(UA.ipad)).toEqual({ label: "Safari on iPad", icon: "tablet" });
    expect(deviceFrom("Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit Chrome/120 Mobile Safari/537.36")).toEqual({ label: "Chrome on Android", icon: "smartphone" });
    expect(deviceFrom("Mozilla/5.0 (Linux; Android 14; Tab) AppleWebKit Chrome/120 Safari/537.36").icon).toBe("tablet");
    expect(deviceFrom("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Gecko/20100101 Firefox/121.0").label).toBe("Firefox on Mac");
    expect(deviceFrom("Mozilla/5.0 (X11; CrOS x86_64) Chrome/120 Safari/537.36 Edg/120").label).toBe("Edge on Chromebook");
    expect(deviceFrom("Mozilla/5.0 (X11; Linux x86_64) Chrome/120 Safari/537.36 OPR/105").label).toBe("Opera on Linux");
    expect(deviceFrom("Mozilla/5.0 (Linux; Android 14) SamsungBrowser/23 Mobile").label).toBe("Samsung Internet on Android");
    expect(deviceFrom("curl/8")).toEqual({ label: "A browser", icon: "laptop" });
    expect(deviceFrom("SomeBot Firefox/1")).toEqual({ label: "Firefox", icon: "laptop" });
    expect(deviceFrom(null).label).toBe("A browser");
    expect(deviceFrom("Mozilla/5.0 (Windows NT 10.0)").label).toBe("A browser on Windows");
    expect(DEVICE_LABELS.has("Chrome on Windows")).toBe(true);
    expect(DEVICE_LABELS.has("<script>")).toBe(false);
  });

  it("dates, groups and lines", () => {
    const now = new Date("2026-12-28T10:00:00Z");
    expect(lastUsed(now, true, now)).toBe("Now");
    expect(lastUsed(new Date("2026-12-28T07:14:00Z"), false, now)).toBe("Today, 09:14");
    expect(lastUsed(new Date("2026-12-27T22:05:00Z"), false, now)).toBe("Today, 00:05");
    expect(lastUsed(new Date("2026-12-27T08:00:00Z"), false, now)).toBe("Yesterday");
    expect(lastUsed(new Date("2026-12-26T08:00:00Z"), false, now)).toBe("2 days ago");
    expect(lastUsed(new Date("2026-12-19T08:00:00Z"), false, now)).toBe("9 days ago");
    expect(lastUsed(new Date("2026-12-29T08:00:00Z"), false, now)).toBe("Today, 10:00");
    expect(dayMonth(new Date("2026-12-02T23:00:00Z"))).toBe("3 December");
    expect(groupKey("JBSWY3DPEHPK3PXP6QRTKM2NVD4LAW7C")).toBe("JBSW Y3DP EHPK 3PXP 6QRT KM2N VD4L AW7C");
    expect(groupBackupCode("7KQ2M4PX")).toBe("7KQ2-M4PX");
    expect(cleanCode(" 482 913 ")).toBe("482913");
    expect(cleanCode("7kq2-m4px")).toBe("7KQ2M4PX");
    expect(cleanCode(42)).toBe("");
    expect(TOO_MANY).toBe("Too many tries. Wait a minute, then try again.");
    expect(WRONG_CODE).toBe("That code didn’t work. Type the code your app shows now.");
    expect(WRONG_SETUP_CODE).toBe("That code didn’t work. Type the code your app shows now. It changes every 30 seconds.");
    expect(WRONG_OFF_PASSWORD).toBe("That password isn’t right. Two-step sign-in is still on.");
  });

  it("makes eight different backup codes of 8 letters and digits", () => {
    expect(BACKUP_ALPHABET).toHaveLength(32);
    expect(BACKUP_ALPHABET).not.toMatch(/[IO01]/);
    const codes = backupCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const c of codes) expect(c).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  });

  it("puts Security in the tabs and the phone's More list", () => {
    expect(settingsTabs("s").at(-1)).toEqual({ label: "Security", href: "/dashboard/s/settings/security" });
    const settings = moreSections("s").find((s) => s.title === "Settings")!;
    expect(settings.rows.at(-1)).toEqual({ label: "Security", href: "/dashboard/s/settings/security", icon: "lock" });
  });
});

describe("Better Auth's own endpoints", () => {
  it("answers the password and two-step management endpoints only to the server", async () => {
    const u = await makeUser("http");
    const { cookie } = await signInAs(u.email);
    const other = await signInAs(u.email, UA.windows);
    const token = decodeURIComponent(other.cookie.match(/session_token=([^;.]+)/)![1]);
    const before = await prisma.session.count({ where: { userId: u.id } });
    for (const path of ["/list-sessions", "/revoke-session", "/revoke-sessions", "/revoke-other-sessions"]) {
      expect(SERVER_ONLY_PATHS.has(path), path).toBe(true);
    }
    // Each one really is a Better Auth route: from the server it answers.
    expect(Array.isArray(await auth.api.listSessions({ headers: new Headers({ cookie }) }))).toBe(true);
    for (const path of SERVER_ONLY_PATHS) {
      const res =
        path === "/list-sessions"
          ? await auth.handler(new Request(`${BASE}/api/kauth${path}`, { headers: { origin: BASE, cookie, "x-real-ip": nextIp() } }))
          : await post(path, { password: PASSWORD, currentPassword: PASSWORD, newPassword: NEW_PASSWORD, token }, { cookie });
      expect(res.status, path).toBe(404);
    }
    // The password is still the old one, and no device was signed out.
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(before);
    expect((await signInAs(u.email)).res.status).toBe(200);
  });
});

describe("changing the password (OS-security-pw)", () => {
  it("needs the current password, keeps this sign-in and ends the others", async () => {
    const u = await makeUser("pw");
    const here = await signInAs(u.email, UA.iphone);
    await signInAs(u.email, UA.windows);
    await signInAs(u.email, UA.ipad);
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(3);
    const before = (await loadSecurity(u.id, null)).passwordChangedAt!;

    const h = new Headers({ cookie: here.cookie, origin: BASE, "user-agent": UA.iphone });
    expect(await changePassword(h, "not my password at all", NEW_PASSWORD, NEW_PASSWORD)).toEqual({ ok: false, errors: { current: PASSWORD_ERRORS.wrongCurrent } });
    expect(await changePassword(h, PASSWORD, "short", "short")).toEqual({ ok: false, errors: { next: PASSWORD_ERRORS.tooShort } });
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(3);

    expect(await changePassword(h, PASSWORD, NEW_PASSWORD, NEW_PASSWORD)).toEqual({ ok: true });
    const left = await prisma.session.findMany({ where: { userId: u.id } });
    expect(left).toHaveLength(1);
    expect(left[0].userAgent).toBe(UA.iphone);
    expect((await signInAs(u.email)).res.status).toBe(401);
    expect((await signInAs(u.email, UA.iphone, NEW_PASSWORD)).res.status).toBe(200);
    expect((await loadSecurity(u.id, null)).passwordChangedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
  });

  it("passes other errors from Better Auth on", async () => {
    await expect(changePassword(new Headers(), PASSWORD, NEW_PASSWORD, NEW_PASSWORD)).rejects.toThrow();
  });
});

describe("devices (OS-session-out, OS-session-out-all)", () => {
  it("lists this device first and signs out only the owner's own other sessions", async () => {
    const u = await makeUser("dev");
    const other = await makeUser("devother");
    const here = await signInAs(u.email, UA.iphone);
    await signInAs(u.email, UA.windows);
    await signInAs(u.email, UA.ipad);
    await signInAs(other.email, UA.windows);
    const mine = await prisma.session.findMany({ where: { userId: u.id } });
    const current = mine.find((s) => s.userAgent === UA.iphone)!;
    const theirs = await prisma.session.findFirstOrThrow({ where: { userId: other.id } });
    // An expired session isn't shown.
    await prisma.session.update({ where: { id: mine.find((s) => s.userAgent === UA.ipad)!.id }, data: { expiresAt: new Date(Date.now() - 1000) } });

    const state = await loadSecurity(u.id, current.id);
    expect(state.sessions.map((s) => [s.label, s.current])).toEqual([
      ["Safari on iPhone", true],
      ["Chrome on Windows", false],
    ]);
    expect(here.cookie).toContain("session_token");

    expect(await signOutSession(u.id, current.id, theirs.id)).toBeNull();
    expect(await prisma.session.count({ where: { id: theirs.id } })).toBe(1);
    expect(await signOutSession(u.id, current.id, current.id)).toBeNull();
    expect(await signOutSession(u.id, current.id, "")).toBeNull();
    const windows = mine.find((s) => s.userAgent === UA.windows)!;
    expect(await signOutSession(u.id, current.id, windows.id)).toEqual({ label: "Chrome on Windows", icon: "laptop" });
    expect(await prisma.session.count({ where: { id: windows.id } })).toBe(0);

    await signInAs(u.email, UA.windows);
    expect(await signOutOthers(u.id, current.id)).toBe(2);
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(1);
    expect(await prisma.session.count({ where: { userId: other.id } })).toBe(1);
  });
});

describe("two-step sign-in (OS-2fa-setup, OS-2fa-backup, OS-2fa-on, OS-2fa-off, KW-2fa)", () => {
  it("sets up with a right code, stores everything encrypted, signs in with a code or a backup code once, and turns off with the password", async () => {
    const u = await makeUser("tf");
    expect((await loadSecurity(u.id, null)).twoStep).toEqual({ on: false });
    expect(await pendingTwoStep(u.id, u.email)).toBeNull();
    expect(await confirmTwoStep(u.id, "123456")).toBeNull();
    // The password comes first (OS-2fa-password).
    expect(await startTwoStep(u.id, "not my password")).toBe("wrong");
    expect(await pendingTwoStep(u.id, u.email)).toBeNull();

    const setup = (await begin(u));
    expect(setup.key).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.uri).toContain("otpauth://totp/Kgosi");
    expect(setup.uri).toContain(`secret=${setup.key}`);
    // A reload shows the same key.
    expect(await pendingTwoStep(u.id, u.email)).toEqual(setup);
    const row = await prisma.twoFactor.findFirstOrThrow({ where: { userId: u.id } });
    expect(row.verified).toBe(false);
    expect(row.secret).not.toContain(setup.key);
    // Not on until a right code.
    expect((await signInAs(u.email)).res.status).toBe(200);
    expect(await confirmTwoStep(u.id, "abc")).toBeNull();
    const wrong = String((Number(await totpFor(setup.key)) + 500_000) % 1_000_000).padStart(6, "0");
    expect(await confirmTwoStep(u.id, wrong)).toBeNull();

    const codes = (await confirmTwoStep(u.id, await totpFor(setup.key), new Date("2026-12-26T08:00:00Z")))!;
    expect(codes).toHaveLength(8);
    const stored = await prisma.twoFactor.findFirstOrThrow({ where: { userId: u.id } });
    expect(stored.verified).toBe(true);
    for (const c of codes) expect(stored.backupCodes).not.toContain(c);
    expect(JSON.parse(await symmetricDecrypt({ key: (await auth.$context).secretConfig, data: stored.backupCodes }))).toEqual(codes);
    expect(await startTwoStep(u.id, PASSWORD)).toBe("on");
    expect((await loadSecurity(u.id, null)).twoStep).toEqual({ on: true, enabledAt: new Date("2026-12-26T08:00:00Z"), codesLeft: 8 });

    // Sign-in now waits for the code: no session yet.
    const first = await signInAs(u.email);
    expect(await first.res.json()).toMatchObject({ twoFactorRedirect: true });
    expect(first.cookie).not.toContain("session_token");
    expect(first.cookie).toContain("two_factor");
    useBrowser(first.cookie);
    expect(await waitingSignIn()).toEqual({ email: u.email });
    expect(await waitingSignIn(new Date(Date.now() + 3_600_000))).toBeNull();
    expect((await post("/two-factor/verify-totp", { code: wrong }, { cookie: first.cookie })).status).toBe(401);
    // The code that turned it on was used: it can't sign in (ASVS 2.8.4).
    const reused = await post("/two-factor/verify-totp", { code: await totpFor(setup.key) }, { cookie: first.cookie });
    expect(reused.status).toBe(401);
    expect(await reused.json()).toMatchObject({ code: "INVALID_CODE" });
    const nextCode = await nextStepCode(setup.key);
    const ok = await post("/two-factor/verify-totp", { code: nextCode }, { cookie: first.cookie });
    expect(ok.status).toBe(200);
    // Nor can the code that just signed in, from another sign-in.
    const again = await signInAs(u.email);
    expect((await post("/two-factor/verify-totp", { code: nextCode }, { cookie: again.cookie })).status).toBe(401);
    expect(cookieHeader(ok, first.cookie)).toContain("session_token");

    // A backup code signs in once.
    const second = await signInAs(u.email);
    const backup = await post("/two-factor/verify-backup-code", { code: codes[0] }, { cookie: second.cookie });
    expect(backup.status).toBe(200);
    expect((await loadSecurity(u.id, null)).twoStep).toMatchObject({ codesLeft: 7 });
    const third = await signInAs(u.email);
    expect((await post("/two-factor/verify-backup-code", { code: codes[0] }, { cookie: third.cookie })).status).toBe(401);

    // New backup codes replace the old ones.
    const fresh = (await newBackupCodes(u.id))!;
    expect(fresh).not.toContain(codes[1]);
    expect((await loadSecurity(u.id, null)).twoStep).toMatchObject({ codesLeft: 8 });

    // Turning off needs the password.
    expect(await turnOffTwoStep(u.id, "wrong password here")).toBe("wrong");
    expect(await turnOffTwoStep(u.id, "")).toBe("wrong");
    expect(await turnOffTwoStep(u.id, PASSWORD)).toBe("off");
    // A right password clears the count it added to.
    expect(await prisma.loginFailure.count({ where: { emailHash: emailKey(u.email)! } })).toBe(0);
    expect(await prisma.twoFactor.count({ where: { userId: u.id } })).toBe(0);
    expect(await newBackupCodes(u.id)).toBeNull();
    expect((await signInAs(u.email)).cookie).toContain("session_token");
  });

  it("reads only cookies the auth secret signed", async () => {
    const secret = (await auth.$context).secret;
    expect(readSignedValue(undefined, secret)).toBeNull();
    expect(readSignedValue("novalue", secret)).toBeNull();
    expect(readSignedValue("abc.d2Vhaw==", secret)).toBeNull();
    expect(readSignedValue("%E0%A4%A", secret)).toBeNull();
    expect(await waitingSignIn()).toBeNull();
  });

  it("someone with no password can't turn it off", async () => {
    const id = `sec-nopw-${RUN}`;
    await prisma.user.create({ data: { id, email: `${id}@example.test`, name: "No Password" } });
    userIds.push(id);
    expect(await turnOffTwoStep(id, PASSWORD)).toBe("wrong");
    expect(await turnOffTwoStep(`no-such-${RUN}`, PASSWORD)).toBe("wrong");
    expect((await loadSecurity(id, null)).passwordChangedAt).toBeNull();
  });

  it("counts a list it can't read as no codes left", async () => {
    const u = await makeUser("broken");
    await prisma.user.update({ where: { id: u.id }, data: { twoFactorEnabled: true } });
    await prisma.twoFactor.create({ data: { id: `tf-${u.id}`, userId: u.id, secret: "x", backupCodes: "not encrypted", verified: true } });
    expect((await loadSecurity(u.id, null)).twoStep).toEqual({ on: true, enabledAt: null, codesLeft: 0 });
    await prisma.twoFactor.update({ where: { id: `tf-${u.id}` }, data: { verified: false } });
    expect(await pendingTwoStep(u.id, u.email)).toBeNull();
    expect(await confirmTwoStep(u.id, "123456")).toBeNull();
  });
});

describe("an authenticator code works once (ASVS 2.8.4)", () => {
  it("finds a code's step, refuses wrong codes, and claims each step once, in order", async () => {
    const key = base32.encode(randomBytes(20), { padding: false });
    const otp = createOTP(new Uint8Array(base32.decode(key)));
    const now = 1_800_000_000_000;
    const at = Math.floor(now / 30_000);
    expect(await stepOf(key, await otp.hotp(at), now)).toBe(at);
    expect(await stepOf(key, await otp.hotp(at - 1), now)).toBe(at - 1);
    expect(await stepOf(key, await otp.hotp(at + 1), now)).toBe(at + 1);
    expect(await stepOf(key, await otp.hotp(at + 2), now)).toBeNull();
    expect(await stepOf(key, "12345", now)).toBeNull();

    const u = await makeUser("step");
    const row = await prisma.twoFactor.create({ data: { id: `tf-${u.id}`, userId: u.id, secret: "x", backupCodes: "x", verified: true } });
    expect(await claimStep(row.id, 10)).toBe(true);
    expect(await claimStep(row.id, 10)).toBe(false);
    expect(await claimStep(row.id, 9)).toBe(false);
    expect(await claimStep(row.id, 11)).toBe(true);
    // A secret that can't be read is a wrong code, never a pass.
    expect(await spendTotpCode((await auth.$context).secretConfig, row, "123456")).toBe("wrong");
  });

  it("at setup: of two Turn on presses at once with the same code, one passes; the code then can't sign in", async () => {
    const u = await makeUser("race");
    const setup = (await begin(u));
    const code = await totpFor(setup.key);
    const results = await Promise.all([confirmTwoStep(u.id, code), confirmTwoStep(u.id, code)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const waiting = await signInAs(u.email);
    expect((await post("/two-factor/verify-totp", { code }, { cookie: waiting.cookie })).status).toBe(401);
  });

  it("at sign-in: the same code sent twice at once signs in once", async () => {
    const u = await makeUser("race2");
    const setup = (await begin(u));
    await confirmTwoStep(u.id, await totpFor(setup.key));
    const code = await nextStepCode(setup.key);
    const [a, b] = await Promise.all([signInAs(u.email), signInAs(u.email)]);
    const res = await Promise.all([
      post("/two-factor/verify-totp", { code }, { cookie: a.cookie }),
      post("/two-factor/verify-totp", { code }, { cookie: b.cookie }),
    ]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it("a backup code signs in only once", async () => {
    const u = await makeUser("bk");
    const setup = (await begin(u));
    const codes = (await confirmTwoStep(u.id, await totpFor(setup.key)))!;
    const first = await signInAs(u.email);
    expect((await post("/two-factor/verify-backup-code", { code: codes[3] }, { cookie: first.cookie })).status).toBe(200);
    const second = await signInAs(u.email);
    expect((await post("/two-factor/verify-backup-code", { code: codes[3] }, { cookie: second.cookie })).status).toBe(401);
    expect(cookieHeader(await post("/two-factor/verify-backup-code", { code: codes[3] }, { cookie: second.cookie }))).not.toContain("session_token");
  });
});

describe("Better Auth settings that keep signing out real", { timeout: 30_000 }, () => {
  it("keeps the session cookieCache off, so a signed-out device is out at once", async () => {
    const ctx = await auth.$context;
    expect((ctx.options.session as { cookieCache?: { enabled?: boolean } } | undefined)?.cookieCache?.enabled ?? false).toBe(false);
    expect(auth.options.session).not.toHaveProperty("cookieCache");
    // And in practice: a session row deleted is a signed-out browser.
    const u = await makeUser("cache");
    const { cookie } = await signInAs(u.email);
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();
    await prisma.session.deleteMany({ where: { userId: u.id } });
    expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
  });
});

describe("the page and its actions", { timeout: 30_000 }, () => {
  async function owner(tag: string) {
    const u = await makeUser(tag);
    const store = await makeStore(u.id);
    const here = await signInAs(u.email, UA.iphone);
    await signInAs(u.email, UA.windows);
    useBrowser(here.cookie);
    return { u, store, cookie: here.cookie };
  }

  it("OS-security-pw: the cards, word for word", async () => {
    const { store } = await owner("page");
    const t = text(await html(page(store.slug)));
    expect(t).toContain("Settings Security Keep your store safe.");
    expect(t).toContain("Store details Look Payments Delivery Plan Security");
    expect(t).toMatch(/Password Last changed \d+ \w+\. Change password/);
    expect(t).toContain(
      "Two-step sign-in Off. Someone who guesses or steals your password can open your store. Turn it on and each new sign-in also needs a 6-digit code from an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator. lock Turn on two-step sign-in",
    );
    expect(t).toContain("Where you're signed in Sign out anywhere you don't recognise, then change your password.");
    expect(t).toMatch(/smartphone Safari on iPhone Now This device laptop Chrome on Windows Today, \d\d:\d\d Sign out Sign out everywhere else/);
    expect(t).not.toMatch(/Johannesburg|Pretoria/);
    expect(t).not.toContain("Change password Current password");
  });

  it("opens the dialog, changes the password with the approved errors, and shows the toast", async () => {
    const { u, store } = await owner("pwpage");
    const t = text(await html(page(store.slug, { pw: "1" })));
    expect(t).toContain(
      "Change password close Current password New password At least 12 characters. New password again You stay signed in here. Other devices are signed out. Save new password Cancel",
    );
    const act = changePasswordAction.bind(null, store.slug);
    expect(await act({ errors: {} }, form({ current: "nope", next: NEW_PASSWORD, again: NEW_PASSWORD }))).toEqual({ errors: { current: PASSWORD_ERRORS.wrongCurrent } });
    expect(await act({ errors: {} }, form({ current: PASSWORD, next: NEW_PASSWORD, again: "different words here" }))).toEqual({ errors: { again: PASSWORD_ERRORS.noMatch } });
    expect(await outcome(() => act({ errors: {} }, form({ current: PASSWORD, next: NEW_PASSWORD, again: NEW_PASSWORD })))).toBe(
      `REDIRECT /dashboard/${store.slug}/settings/security?done=password`,
    );
    expect(await prisma.session.count({ where: { userId: u.id } })).toBe(1);
    // The browser now holds the new session's cookie.
    const fresh = await signInAs(u.email, UA.iphone, NEW_PASSWORD);
    useBrowser(fresh.cookie);
    expect(text(await html(page(store.slug, { done: "password" })))).toContain("check_circle Password changed");
  });

  it("signs devices out from the page", async () => {
    const { u, store } = await owner("outpage");
    const windows = await prisma.session.findFirstOrThrow({ where: { userId: u.id, userAgent: UA.windows } });
    expect(await outcome(() => signOutSessionAction(store.slug, windows.id))).toBe(`REDIRECT /dashboard/${store.slug}/settings/security?out=Chrome%20on%20Windows`);
    expect(await outcome(() => signOutSessionAction(store.slug, "nobody"))).toBe(`REDIRECT /dashboard/${store.slug}/settings/security`);
    expect(await outcome(() => signOutSessionAction(store.slug, 42 as unknown as string))).toBe(`REDIRECT /dashboard/${store.slug}/settings/security`);
    // OS-session-out: the device is gone and a note says so at the bottom.
    const one = text(await html(page(store.slug, { out: "Chrome on Windows" })));
    expect(one).toContain("Safari on iPhone Now This device check_circle Signed out of Chrome on Windows dashboard");
    expect(one).not.toContain("laptop Chrome on Windows");
    expect(text(await html(page(store.slug, { out: "<b>fake</b>" })))).not.toContain("Signed out of");

    await signInAs(u.email, UA.ipad);
    expect(await outcome(() => signOutOthersAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/security?out=all`);
    const all = text(await html(page(store.slug, { out: "all" })));
    expect(all).toContain("check_circle Signed out everywhere else Only this device is still signed in. Any other device needs your password to get back in.");
    expect(all).toContain("Safari on iPhone Now This device");
    expect(all).not.toContain("Sign out everywhere else Sign out");
    expect(all).not.toContain("Sign out everywhere else</");
  });

  it("turns two-step sign-in on and off from the page", async () => {
    const { u, store } = await owner("tfpage");
    const tab = `/dashboard/${store.slug}/settings/security`;
    // Setup needs the password first: without it, the setup link goes there.
    expect(await outcome(() => page(store.slug, { twostep: "setup" }))).toBe(`REDIRECT ${tab}?twostep=password`);
    expect(await html(page(store.slug))).toContain(`href="${tab}?twostep=password"`);

    // OS-2fa-password.
    const pw = text(await html(page(store.slug, { twostep: "password" })));
    expect(pw).toContain("Settings Security Turn on two-step sign-in. Store details");
    expect(pw).toContain(
      "First, type your password So nobody else who opens your store on this device can turn on two-step sign-in and lock you out. Your password Continue Cancel",
    );
    expect(pw).not.toContain("Where you're signed in");
    const start = twoStepPasswordAction.bind(null, store.slug);
    expect(await start({ error: null }, form({ password: "wrong password" }))).toEqual({ error: PASSWORD_ERRORS.wrongCurrent });
    expect(await pendingTwoStep(u.id, u.email)).toBeNull();
    expect(await outcome(() => start({ error: null }, form({ password: PASSWORD })))).toBe(`REDIRECT ${tab}?twostep=setup`);

    // OS-2fa-setup.
    const setupMarkup = await html(page(store.slug, { twostep: "setup" }));
    const setup = text(setupMarkup);
    const row = (await pendingTwoStep(u.id, u.email))!;
    expect(row.key).toHaveLength(32);
    expect(setup).toContain("Settings Security Turn on two-step sign-in. Store details");
    expect(setup).toContain(
      `check Scan 2 Enter code 3 Backup codes 1. Scan this with your authenticator app Can't scan it? Type this key into the app instead: ${groupKey(row.key)} 2. Type the 6-digit code it shows Code Check code Cancel`,
    );
    expect(setupMarkup).toContain('aria-label="Step 2 of 3"');
    expect(setupMarkup).toContain('aria-current="step"');
    expect(setup).not.toContain("Where you're signed in");
    // The same key on a reload.
    expect(text(await html(page(store.slug, { twostep: "setup" })))).toContain(groupKey(row.key));

    const confirm = confirmTwoStepAction.bind(null, store.slug);
    // OS-2fa-setup-wrong.
    expect(await confirm({ codes: null, error: null }, form({ code: "000000" }))).toEqual({ codes: null, error: WRONG_SETUP_CODE });
    const done = await confirm({ codes: null, error: null }, form({ code: await totpFor(row.key) }));
    expect(done.codes).toHaveLength(8);

    // OS-2fa-on, after Finish (?done=twostep).
    const onHtml = await html(page(store.slug, { done: "twostep" }));
    const on = text(onHtml);
    expect(on).toContain(
      "Two-step sign-in check_circle Two-step sign-in is on Each new sign-in asks for a code from your authenticator app. New backup codes Turn off Where you're signed in",
    );
    expect(onHtml).toContain(`href="${tab}?twostep=off"`);
    expect(on).not.toContain("See the sign-in step");
    expect(on).toContain("Sign out everywhere else check_circle Two-step sign-in is on dashboard");
    expect(text(await html(page(store.slug)))).toContain("Sign out everywhere else dashboard");
    // Setup and its password can't start again while it's on.
    expect(text(await html(page(store.slug, { twostep: "setup" })))).not.toContain("1. Scan this");
    expect(text(await html(page(store.slug, { twostep: "password" })))).not.toContain("First, type your password");
    expect(await outcome(() => start({ error: null }, form({ password: PASSWORD })))).toBe(`REDIRECT ${tab}`);

    const codes = await newBackupCodesAction(store.slug, { codes: null, error: null });
    expect(codes.codes).toHaveLength(8);

    // OS-2fa-off and OS-2fa-off-wrong.
    const off = text(await html(page(store.slug, { twostep: "off" })));
    expect(off).toContain(
      "Turn off two-step sign-in? Type your password to confirm it’s you. Signing in will need only your password again. Your backup codes stop working. Your password Turn off Keep it on",
    );
    const turnOff = turnOffTwoStepAction.bind(null, store.slug);
    expect(await turnOff({ error: null }, form({ password: "wrong password" }))).toEqual({ error: WRONG_OFF_PASSWORD });
    expect(await turnOff({ error: null }, form({ password: "x".repeat(129) }))).toEqual({ error: "Make this shorter." });
    expect(await outcome(() => turnOff({ error: null }, form({ password: PASSWORD })))).toBe(`REDIRECT ${tab}`);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).toMatchObject({ twoFactorEnabled: false });
    // The off screen and the "is on" note aren't shown when it's off.
    expect(text(await html(page(store.slug, { twostep: "off" })))).toContain("lock Turn on two-step sign-in");
    expect(text(await html(page(store.slug, { done: "twostep" })))).not.toContain("Two-step sign-in is on");
  });

  it("asks for the password again after 15 minutes", async () => {
    const u = await makeUser("stale");
    const setup = await begin(u);
    await prisma.twoFactor.updateMany({ where: { userId: u.id }, data: { startedAt: new Date(Date.now() - SETUP_MS - 1000) } });
    expect(await pendingTwoStep(u.id, u.email)).toBeNull();
    expect(await confirmTwoStep(u.id, await totpFor(setup.key))).toBeNull();
    expect((await loadSecurity(u.id, null)).twoStep).toEqual({ on: false });
  });

  it("limits tries per person", async () => {
    const { store } = await owner("limit");
    process.env.RATE_LIMIT = "on";
    try {
      const act = changePasswordAction.bind(null, store.slug);
      for (let i = 0; i < 5; i++) await act({ errors: {} }, form({ current: "x", next: "y", again: "y" }));
      expect(await act({ errors: {} }, form({ current: "x", next: "y", again: "y" }))).toEqual({ errors: { current: TOO_MANY } });
      expect(await confirmTwoStepAction(store.slug, { codes: null, error: null }, form({ code: "1" }))).toEqual({ codes: null, error: TOO_MANY });
      expect(await newBackupCodesAction(store.slug, { codes: null, error: null })).toEqual({ codes: null, error: TOO_MANY });
      expect(await turnOffTwoStepAction(store.slug, { error: null }, form({ password: "x" }))).toEqual({ error: TOO_MANY });
      expect(await twoStepPasswordAction(store.slug, { error: null }, form({ password: "x" }))).toEqual({ error: TOO_MANY });
      expect(await outcome(() => signOutSessionAction(store.slug, "x"))).toBe(`REDIRECT /dashboard/${store.slug}/settings/security?limit=1`);
      expect(await outcome(() => signOutOthersAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/security?limit=1`);
      expect(text(await html(page(store.slug, { limit: "1" })))).toContain(`error ${TOO_MANY}`);
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
    }
  });

  it("locks the turn-off password check with the sign-in account lock", async () => {
    const { u, store } = await owner("offlock");
    const turnOff = turnOffTwoStepAction.bind(null, store.slug);
    for (let i = 0; i < LOCK_AFTER; i++) {
      expect(await turnOff({ error: null }, form({ password: "wrong password" }))).toEqual({ error: WRONG_OFF_PASSWORD });
    expect(await turnOff({ error: null }, form({ password: "x".repeat(129) }))).toEqual({ error: "Make this shorter." });
    }
    // Now even the right password is refused, and so is signing in.
    expect(await turnOff({ error: null }, form({ password: PASSWORD }))).toEqual({ error: TOO_MANY });
    expect((await signInAs(u.email)).res.status).toBe(429);
    await prisma.loginFailure.deleteMany({ where: { emailHash: emailKey(u.email)! } });
  });

  it("locks the turn-on password check with the same account lock", async () => {
    const { u, store } = await owner("onlock");
    const start = twoStepPasswordAction.bind(null, store.slug);
    // A password over the limit (OS-2fa-password, "Make this shorter.").
    expect(await start({ error: null }, form({ password: "x".repeat(129) }))).toEqual({ error: "Make this shorter." });
    for (let i = 0; i < LOCK_AFTER; i++) {
      expect(await start({ error: null }, form({ password: "wrong password" }))).toEqual({ error: PASSWORD_ERRORS.wrongCurrent });
    }
    expect(await start({ error: null }, form({ password: PASSWORD }))).toEqual({ error: TOO_MANY });
    expect(await checkPassword(u.id, PASSWORD)).toBe("locked");
    expect(await pendingTwoStep(u.id, u.email)).toBeNull();
    expect((await signInAs(u.email)).res.status).toBe(429);
    await prisma.loginFailure.deleteMany({ where: { emailHash: emailKey(u.email)! } });
  });

  it("is for the store's owner only", async () => {
    const { store } = await owner("who");
    const staff = await makeUser("staff");
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    useBrowser((await signInAs(staff.email)).cookie);
    expect(await outcome(() => page(store.slug))).toBe("NOT_FOUND");
    expect(await outcome(() => signOutOthersAction(store.slug))).toBe("NOT_FOUND");
    useBrowser("");
    expect(await outcome(() => page(store.slug))).toMatch(/^REDIRECT \/signin/);
    expect(await outcome(() => signOutOthersAction("Bad Slug!"))).toMatch(/^REDIRECT \/signin/);
  });

  it("with no session id, Sign out everywhere else does nothing", async () => {
    const { u, store } = await owner("nosid");
    const real = auth.api.getSession;
    const spy = vi.spyOn(auth.api, "getSession").mockImplementation((async (a: Parameters<typeof real>[0]) => {
      const s = await real(a);
      return s ? { user: s.user } : null;
    }) as typeof real);
    try {
      expect(await outcome(() => signOutOthersAction(store.slug))).toBe(`REDIRECT /dashboard/${store.slug}/settings/security`);
      expect(await prisma.session.count({ where: { userId: u.id } })).toBe(2);
      expect(text(await html(page(store.slug)))).not.toContain("This device");
    } finally {
      spy.mockRestore();
    }
  });
});

describe("the sign-in code step (KW-2fa)", () => {
  it("shows only while a sign-in waits for its code", async () => {
    const u = await makeUser("kw");
    const key = (await begin(u)).key;
    await confirmTwoStep(u.id, await totpFor(key));
    const sp = (next?: string, use?: string) => TwoStepPage({ searchParams: Promise.resolve({ ...(next ? { next } : {}), ...(use ? { use } : {}) }) });

    useBrowser("");
    expect(await outcome(() => sp("/dashboard/x"))).toBe("REDIRECT /signin?next=%2Fdashboard%2Fx");
    const waiting = await signInAs(u.email);
    useBrowser(waiting.cookie);
    const t = text(await html(sp()));
    expect(t).toContain(`One more step Two-step sign-in is on for ${u.email}, so we need a code from your phone too.`);
    expect(t).toContain("Open your authenticator app and type the 6-digit code for Kgosi. Code Sign in arrow_forward Use a backup code instead Back to sign in");
    expect(await html(sp())).toContain('href="/signin/two-step?next=%2Fdashboard&amp;use=backup"');
    // KW-2fa-backup, where "Use a backup code instead" goes.
    const b = await html(sp(undefined, "backup"));
    expect(text(b)).toContain(
      "Type one of the backup codes you saved when you turned on two-step sign-in. Each code works once. Backup code Sign in arrow_forward Use your authenticator app instead Back to sign in",
    );
    expect(b).toContain('href="/signin/two-step?next=%2Fdashboard"');

    const ok = await post("/two-factor/verify-totp", { code: await nextStepCode(key) }, { cookie: waiting.cookie });
    useBrowser(cookieHeader(ok, waiting.cookie));
    expect(await outcome(() => sp("/dashboard/x"))).toBe("REDIRECT /dashboard/x");
  });
});

describe("step 4 owner emails (EM-owner-reset, EM-owner-password, EM-2fa-on, EM-2fa-off, EM-new-signin)", () => {
  afterAll(async () => {
    await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  });
  const mails = (storeId: string, kind: string) => prisma.emailOutbox.findMany({ where: { storeId, kind }, orderBy: { createdAt: "asc" } });

  async function ownerAt(tag: string) {
    const u = await makeUser(tag);
    const store = await makeStore(u.id);
    const here = await signInAs(u.email, UA.iphone);
    useBrowser(here.cookie);
    return { u, store };
  }

  it("emails a new device once, never the first device, a known device or a staff member", async () => {
    const { u, store } = await ownerAt("ns");
    // The very first sign-in: no email.
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
    // The same device again: no email.
    await signInAs(u.email, UA.iphone);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
    // A wrong password makes no session and no email.
    await signInAs(u.email, UA.windows, "wrong password");
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
    await signInAs(u.email, UA.windows);
    const [m] = await mails(store.id, "owner_new_signin");
    expect(m.to).toBe(u.email);
    expect(m.subject).toBe("New sign-in to your Kgosi store");
    expect(m.body).toContain("A new sign-in to your store, Amahle.");
    expect(m.body).toMatch(/Signed in on\nChrome on Windows, \d+ \w+ at \d\d:\d\d/);
    expect(m.body).toContain(`See where you’re signed in: ${BASE}/dashboard/${store.slug}/settings/security`);
    // Signed out and back in on Windows: still only one email for it.
    await prisma.session.deleteMany({ where: { userId: u.id, userAgent: UA.windows } });
    await signInAs(u.email, UA.windows);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(1);

    // Staff get none.
    const staff = await makeUser("nsstaff");
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    await signInAs(staff.email, UA.iphone);
    await signInAs(staff.email, UA.windows);
    expect(await prisma.emailOutbox.count({ where: { to: staff.email } })).toBe(0);
  });

  it("emails a password change from Settings, Security, and nothing on a refused password", async () => {
    const { store } = await ownerAt("pwm");
    const act = changePasswordAction.bind(null, store.slug);
    await act({ errors: {} }, form({ current: "nope", next: NEW_PASSWORD, again: NEW_PASSWORD }));
    await act({ errors: {} }, form({ current: PASSWORD, next: NEW_PASSWORD, again: "different words here" }));
    expect(await mails(store.id, "owner_password")).toHaveLength(0);
    await outcome(() => act({ errors: {} }, form({ current: PASSWORD, next: NEW_PASSWORD, again: NEW_PASSWORD })));
    const [m] = await mails(store.id, "owner_password");
    expect(m.subject).toBe("Your Kgosi password was changed");
    expect(m.body).toContain("Your password was changed, Amahle.");
    expect(m.body).toContain("Changed from\nSafari on iPhone");
    expect(m.body).not.toContain(NEW_PASSWORD);
    expect(m.html).not.toContain(NEW_PASSWORD);
    // The fresh session the change made isn't a new device.
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
  });

  it("emails two-step on and off, not on a wrong code or password, and doesn't call that device new", async () => {
    const { u, store } = await ownerAt("tfm");
    const row = await begin(u);
    const confirm = confirmTwoStepAction.bind(null, store.slug);
    await confirm({ codes: null, error: null }, form({ code: "000000" }));
    expect(await mails(store.id, "owner_2fa_on")).toHaveLength(0);
    const done = await confirm({ codes: null, error: null }, form({ code: await totpFor(row.key) }));
    const [on] = await mails(store.id, "owner_2fa_on");
    expect(on.subject).toBe("Two-step sign-in is on for your Kgosi account");
    expect(on.body).toContain("Two-step sign-in is on, Amahle.");
    for (const c of done.codes!) expect(on.body + on.html).not.toContain(c);
    expect(on.body + on.html).not.toContain(row.key);

    // The device that turned it on signs out and back in with its code: it
    // is a device this owner has signed in on before, so not new.
    await prisma.session.deleteMany({ where: { userId: u.id } });
    const waiting = await signInAs(u.email, UA.iphone);
    const ok = await post("/two-factor/verify-totp", { code: await nextStepCode(row.key) }, { cookie: waiting.cookie, "user-agent": UA.iphone });
    expect(ok.status).toBe(200);
    expect(await prisma.session.count({ where: { userId: u.id, userAgent: UA.iphone } })).toBe(1);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
    useBrowser(cookieHeader(ok, waiting.cookie));
    const turnOff = turnOffTwoStepAction.bind(null, store.slug);
    await turnOff({ error: null }, form({ password: "wrong password" }));
    expect(await mails(store.id, "owner_2fa_off")).toHaveLength(0);
    await outcome(() => turnOff({ error: null }, form({ password: PASSWORD })));
    const [off] = await mails(store.id, "owner_2fa_off");
    expect(off.subject).toBe("Two-step sign-in is off for your Kgosi account");
    expect(off.body).toContain("Turn it back on:");
  });

  /** An owner with two-step sign-in on, signed in on the iPhone. */
  async function twoStepOwner(tag: string) {
    const { u, store } = await ownerAt(tag);
    const row = await begin(u);
    await confirmTwoStepAction.bind(null, store.slug)({ codes: null, error: null }, form({ code: await totpFor(row.key) }));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).twoFactorEnabled).toBe(true);
    return { u, store, key: row.key };
  }

  it("sends nothing for a password alone, or a missing or wrong code, with two-step on", async () => {
    const { u, store } = await twoStepOwner("tfpw");
    // The iPhone session stays live. Windows gives the right password only.
    const waiting = await signInAs(u.email, UA.windows);
    expect(waiting.res.status).toBe(200);
    // The plugin deleted the password step's session: nothing is signed in.
    expect(await prisma.session.count({ where: { userId: u.id, userAgent: UA.windows } })).toBe(0);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
    // No code, then a wrong code: still nothing.
    expect((await post("/two-factor/verify-totp", {}, { cookie: waiting.cookie, "user-agent": UA.windows })).status).not.toBe(200);
    expect((await post("/two-factor/verify-totp", { code: "000000" }, { cookie: waiting.cookie, "user-agent": UA.windows })).status).not.toBe(200);
    expect((await post("/two-factor/verify-backup-code", { code: "AAAAAAAA" }, { cookie: waiting.cookie, "user-agent": UA.windows })).status).not.toBe(200);
    expect(await prisma.session.count({ where: { userId: u.id, userAgent: UA.windows } })).toBe(0);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
    // Windows isn't remembered as a device either, so it still counts as new.
    expect(await prisma.signinDevice.count({ where: { userId: u.id, label: "Chrome on Windows" } })).toBe(0);
  });

  it("emails the verified sign-in on a new device once, with another session live", async () => {
    const { u, store, key } = await twoStepOwner("tfnew");
    expect(await prisma.session.count({ where: { userId: u.id, userAgent: UA.iphone } })).toBeGreaterThan(0);
    const waiting = await signInAs(u.email, UA.windows);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(0);
    const ok = await post("/two-factor/verify-totp", { code: await nextStepCode(key) }, { cookie: waiting.cookie, "user-agent": UA.windows });
    expect(ok.status).toBe(200);
    const sent = await mails(store.id, "owner_new_signin");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatch(/Signed in on\nChrome on Windows/);
    // Windows signs out and back in with a backup code: no second email.
    await prisma.session.deleteMany({ where: { userId: u.id, userAgent: UA.windows } });
    const again = await signInAs(u.email, UA.windows);
    const codes = await newBackupCodesAction.bind(null, store.slug)({ codes: null, error: null });
    const back = await post("/two-factor/verify-backup-code", { code: codes.codes![0] }, { cookie: again.cookie, "user-agent": UA.windows });
    expect(back.status).toBe(200);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(1);
  });

  it("emails a new device after the owner signed out everywhere (a stored record, not live sessions)", async () => {
    const { u, store } = await ownerAt("nsall");
    await prisma.session.deleteMany({ where: { userId: u.id } });
    await signInAs(u.email, UA.ipad);
    const [m] = await mails(store.id, "owner_new_signin");
    expect(m.body).toMatch(/Signed in on\nSafari on iPad/);
    // And the very first device, signed in again with nothing live: no email.
    await prisma.session.deleteMany({ where: { userId: u.id } });
    await signInAs(u.email, UA.iphone);
    expect(await mails(store.id, "owner_new_signin")).toHaveLength(1);
  });

  it("never fails a change, a sign-in or a reset when the email can't be queued, and records no content", async () => {
    const { u, store } = await ownerAt("qfail");
    const spy = vi.spyOn(prisma.emailOutbox, "createMany").mockRejectedValue(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await outcome(() => changePasswordAction.bind(null, store.slug)({ errors: {} }, form({ current: PASSWORD, next: NEW_PASSWORD, again: NEW_PASSWORD })))).toBe(
        `REDIRECT /dashboard/${store.slug}/settings/security?done=password`,
      );
      const signed = await signInAs(u.email, UA.windows, NEW_PASSWORD);
      expect(signed.res.status).toBe(200);
      expect((await post("/request-password-reset", { email: u.email, redirectTo: `${BASE}/signin` })).status).toBe(200);
      await vi.waitFor(() => expect(err.mock.calls.some((c) => (c[1] as { kind?: string })?.kind === "owner_reset")).toBe(true));
      for (const call of err.mock.calls) {
        expect(call).toEqual(["[owner-email] not queued", { kind: expect.any(String), status: "failed" }]);
        expect(JSON.stringify(call)).not.toContain(u.email);
      }
    } finally {
      spy.mockRestore();
      err.mockRestore();
    }
  });

  it("emails a reset link (Better Auth's own, 30 minutes) to an owner only", async () => {
    const { u, store } = await ownerAt("rs");
    const res = await post("/request-password-reset", { email: u.email, redirectTo: `${BASE}/signin` });
    expect(res.status).toBe(200);
    // Queued without holding up the answer.
    await vi.waitFor(async () => expect(await mails(store.id, "owner_reset")).toHaveLength(1));
    const [m] = await mails(store.id, "owner_reset");
    expect(m.subject).toBe("Reset your Kgosi password");
    const token = (await prisma.verification.findFirstOrThrow({ where: { value: u.id, identifier: { startsWith: "reset-password:" } } }));
    const t = token.identifier.slice("reset-password:".length);
    expect(m.body).toContain(`Set a new password: ${BASE}/api/kauth/reset-password/${t}`);
    const minutes = (token.expiresAt.getTime() - token.createdAt.getTime()) / 60_000;
    expect(Math.round(minutes)).toBe(30);
    expect(m.body).not.toContain("Johannesburg");

    // A staff member, or an address with no account: same answer, no email.
    const staff = await makeUser("rsstaff");
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    expect((await post("/request-password-reset", { email: staff.email, redirectTo: `${BASE}/signin` })).status).toBe(200);
    expect((await post("/request-password-reset", { email: `nobody-${RUN}@example.test`, redirectTo: `${BASE}/signin` })).status).toBe(200);
    expect(await prisma.emailOutbox.count({ where: { to: { in: [staff.email, `nobody-${RUN}@example.test`] } } })).toBe(0);
  });
});
