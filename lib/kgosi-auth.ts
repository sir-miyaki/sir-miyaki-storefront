import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { prisma } from "@/lib/db";
import { clearFailures, emailKey, releaseTry, reserveTry } from "@/lib/login-guard";
import { authSecret, publicUrl, trustedOrigins } from "@/lib/secret";
import { queueOwnerConfirm } from "@/lib/email/owner-emails";
import { spendTotpCode } from "@/lib/totp-step";
import { completesSignIn, queueNewSignin, queueOwnerReset } from "@/lib/email/owner-queue";

/** The confirm link lands on /dashboard/email-confirmed, which opens the
 *  owner's Overview with TH-overview-email-confirmed's note. */
export function confirmLink(url: string): string {
  const u = new URL(url);
  u.searchParams.set("callbackURL", "/dashboard/email-confirmed");
  return u.toString();
}

// Kgosi sign-in for everyone who runs a store: the Kgosi team (role
// kgosi_admin) and store owners and staff (role member). Shoppers never need
// an account to buy.
const base = publicUrl();
const secure = base.startsWith("https://");

const SIGN_IN = "/sign-in/email";

// Settings, Security changes the password and turns two-step sign-in on and
// off through its own server actions (app/dashboard/[slug]/settings/security),
// which apply the owner's rules: the current password to change it, every
// other sign-in ended, the password again to turn two-step off, and backup
// codes shown once. So these Better Auth endpoints answer only calls from the
// server itself, never a request from a browser. The sign-in step that asks
// for the code (/two-factor/verify-totp, /two-factor/verify-backup-code)
// stays open.
export const SERVER_ONLY_PATHS = new Set([
  "/change-password",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/get-totp-uri",
  "/two-factor/generate-backup-codes",
  "/two-factor/view-backup-codes",
  "/two-factor/send-otp",
  "/two-factor/verify-otp",
  // Devices are listed and signed out only through Settings, Security's own
  // actions, which touch nothing but the owner's own other sessions.
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  // The forgot-password steps (KW-forgot, KW-reset) go only through their
  // own server actions (lib/password-reset.ts), which add per-address and
  // per-IP limits and sign the person in afterwards. The email's link
  // (GET /reset-password/<token>) stays open: it only checks the token and
  // passes it on to /signin/reset.
  "/request-password-reset",
  "/forget-password",
  "/reset-password",
]);

const VERIFY_TOTP = "/two-factor/verify-totp";

/** Whose code this is: the sign-in waiting for its code (the plugin's signed
 *  two_factor cookie), or else the signed-in person. */
async function totpUserId(ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0]): Promise<string | null> {
  const name = ctx.context.createAuthCookie("two_factor").name;
  const waiting = await ctx.getSignedCookie(name, ctx.context.secret);
  if (waiting) {
    const row = await ctx.context.internalAdapter.findVerificationValue(waiting);
    return row && new Date(row.expiresAt) > new Date() ? row.value : null;
  }
  const session = await getSessionFromCtx(ctx).catch(() => null);
  return session?.user.id ?? null;
}

/** ASVS 2.8.4: a right code whose time step was already used is refused, as
 *  a wrong code is. A right, new code claims its step here, before the plugin
 *  checks it again and signs in (lib/totp-step.ts). A wrong code goes on to
 *  the plugin, which counts it against the five tries. */
async function refuseUsedTotp(ctx: Parameters<Parameters<typeof createAuthMiddleware>[0]>[0]): Promise<void> {
  const body: unknown = ctx.body;
  const code = body && typeof body === "object" && "code" in body && typeof body.code === "string" ? body.code : "";
  const userId = await totpUserId(ctx);
  if (!userId || !code) return;
  const row = await prisma.twoFactor.findFirst({ where: { userId }, select: { id: true, secret: true } });
  if (!row) return;
  if ((await spendTotpCode(ctx.context.secretConfig, row, code)) === "used") {
    throw new APIError("UNAUTHORIZED", { message: "Invalid code", code: "INVALID_CODE" });
  }
}

/** The letters and digits a backup code is made of: no I, O, 0 or 1, which
 *  read alike. 32 of them, so each one is 5 random bits with no bias. */
export const BACKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Eight backup codes of 8 letters and digits (40 random bits each), as
 *  OS-2fa-codes draws them ("7KQ2-M4PX"), kept without the dash. */
export function backupCodes(): string[] {
  const out = new Set<string>();
  while (out.size < 8) {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    out.add(Array.from(bytes, (b) => BACKUP_ALPHABET[b % 32]).join(""));
  }
  return [...out];
}
const LOCKED = "ACCOUNT_LOCKED";

function signInEmailKey(body: unknown): string | null {
  return body && typeof body === "object" && "email" in body ? emailKey(body.email) : null;
}

export const auth = betterAuth({
  appName: "Kgosi",
  baseURL: base,
  basePath: "/api/kauth",
  secret: authSecret(),
  trustedOrigins: trustedOrigins(base),
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    // The approved sign-up page (FA-details) asks for at least 12.
    minPasswordLength: 12,
    maxPasswordLength: 128,
    autoSignIn: true,
    // EM-owner-reset: "The link works for 30 minutes and only once." Better
    // Auth makes the token, keeps it for 30 minutes and deletes it when it is
    // used. Only a store owner gets the email (lib/email/owner-queue.ts). The
    // answer to the request is the same either way, so it tells nobody
    // whether an address has an account: the email is queued without waiting
    // for it (the extra lookup adds no time to the answer), and a queue
    // failure never shows.
    resetPasswordTokenExpiresIn: 30 * 60,
    // KW-reset-done: "we signed you out on your other devices".
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      void queueOwnerReset(user.id, url).catch(() => undefined);
    },
  },
  // EM-owner-confirm: Better Auth signs the link (HS256 with AUTH_SECRET) and
  // it runs out after 24 hours; once the email is confirmed the same link
  // changes nothing more. It doesn't block sign-up or sign-in.
  emailVerification: {
    sendOnSignUp: true,
    expiresIn: 60 * 60 * 24,
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) => {
      await queueOwnerConfirm(user, confirmLink(url));
    },
  },
  user: {
    additionalFields: {
      // Never settable from a sign-up form: only the server changes a role.
      role: { type: "string", required: false, defaultValue: "member", input: false },
      // Set below, only from the sign-up form's own tick box: never from a
      // field a caller can name.
      termsAcceptedAt: { type: "date", required: false, input: false },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // EM-new-signin: only a session that completes a sign-in. That is
        // the password step for someone without two-step sign-in, or the code
        // step for someone with it. With two-step on, the password step's
        // session is deleted by the two-factor plugin while the code is
        // pending, so it is no sign-in: nothing goes out on a password alone,
        // or on a missing or wrong code. Never one from a password change.
        after: async (session, ctx) => {
          // A sign-in never fails because its email couldn't be queued.
          if (!(await completesSignIn(ctx?.path, session.userId).catch(() => false))) return;
          await queueNewSignin(session).catch(() => undefined);
        },
      },
    },
    user: {
      create: {
        // The sign-up form (FA-details) sends acceptTerms: true only when its
        // "I agree to the Kgosi terms and privacy policy" box is ticked. The
        // time is the server's own, so it can't be back-dated.
        before: async (user, ctx) => {
          const body: unknown = ctx?.body;
          const ticked = !!body && typeof body === "object" && (body as { acceptTerms?: unknown }).acceptTerms === true;
          return { data: { ...user, termsAcceptedAt: ticked ? new Date() : null } };
        },
      },
    },
  },
  session: {
    // No cookieCache: every request checks the session row, so a device signed
    // out from Settings, Security is out at once (a test keeps it off).
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    // Kept in Postgres, so a restart or a second app container doesn't reset
    // the count (table kgosi_rate_limit).
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 3 },
      "/reset-password/*": { window: 60, max: 10 },
    },
  },
  // Per-account lock on top of the per-IP limits above (lib/login-guard.ts).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (SERVER_ONLY_PATHS.has(ctx.path) && ctx.request) throw new APIError("NOT_FOUND");
      if (ctx.path === VERIFY_TOTP) return refuseUsedTotp(ctx);
      if (ctx.path !== SIGN_IN) return;
      const key = signInEmailKey(ctx.body);
      if (!key) return;
      // If the count can't be checked in time, answer as if locked.
      const allowed = await reserveTry(key).catch(() => false);
      if (!allowed) throw new APIError("TOO_MANY_REQUESTS", { message: "Too many tries.", code: LOCKED });
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== SIGN_IN) return;
      const key = signInEmailKey(ctx.body);
      if (!key) return;
      const returned = ctx.context.returned;
      if (!isAPIError(returned)) {
        await clearFailures(key);
        return;
      }
      // A wrong password keeps the place it took as a failure. Any other
      // answer from Better Auth (a malformed email, a password over the length
      // limit) gives its place back. A locked try never gets here: Better Auth
      // skips these hooks when the one above refuses.
      if (returned.statusCode === 401) return;
      await releaseTry(key);
    }),
  },
  advanced: {
    cookiePrefix: "kgosi",
    useSecureCookies: secure,
    // Traefik sets X-Real-Ip to the address it saw. X-Forwarded-For is left
    // out on purpose: its first entry is whatever the caller typed, so it
    // would let anyone pick a fresh address for every try.
    ipAddress: { ipAddressHeaders: ["x-real-ip"] },
  },
  plugins: [
    // Two-step sign-in (OS-2fa-*, KW-2fa): an authenticator app's 6-digit
    // code, or one of eight backup codes, after the password. The secret and
    // the codes are stored encrypted with the auth secret. No "trust this
    // device" (not drawn), so every new sign-in asks. Backup codes are
    // encrypted, not hashed, on purpose: OS-2fa-on shows how many are left,
    // which needs the list read back. They are random 8-digit codes, used
    // once, behind the password and the five-tries limit.
    twoFactor({
      issuer: "Kgosi",
      backupCodeOptions: { storeBackupCodes: "encrypted", customBackupCodesGenerate: backupCodes },
    }),
    nextCookies(),
  ],
});

export type KgosiSession = typeof auth.$Infer.Session;
