import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { clearFailures, emailKey, releaseTry, reserveTry } from "@/lib/login-guard";
import { authSecret, publicUrl, trustedOrigins } from "@/lib/secret";
import { queueOwnerConfirm } from "@/lib/email/owner-emails";

/** The confirm link lands on the owner's store list once it's done. */
export function confirmLink(url: string): string {
  const u = new URL(url);
  u.searchParams.set("callbackURL", "/dashboard");
  return u.toString();
}

// Kgosi sign-in for everyone who runs a store: the Kgosi team (role
// kgosi_admin) and store owners and staff (role member). Shoppers never need
// an account to buy.
const base = publicUrl();
const secure = base.startsWith("https://");

const SIGN_IN = "/sign-in/email";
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
    },
  },
  // Per-account lock on top of the per-IP limits above (lib/login-guard.ts).
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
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
  plugins: [nextCookies()],
});

export type KgosiSession = typeof auth.$Infer.Session;
