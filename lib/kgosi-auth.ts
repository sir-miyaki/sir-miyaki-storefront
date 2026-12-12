import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { authSecret, publicUrl, trustedOrigins } from "@/lib/secret";

// Kgosi sign-in for everyone who runs a store: the Kgosi team (role
// kgosi_admin) and store owners and staff (role member). Shoppers never need
// an account to buy.
const base = publicUrl();
const secure = base.startsWith("https://");

export const auth = betterAuth({
  appName: "Kgosi",
  baseURL: base,
  basePath: "/api/kauth",
  secret: authSecret(),
  trustedOrigins: trustedOrigins(base),
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  user: {
    additionalFields: {
      // Never settable from a sign-up form: only the server changes a role.
      role: { type: "string", required: false, defaultValue: "member", input: false },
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
    storage: "memory",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 3 },
    },
  },
  advanced: {
    cookiePrefix: "kgosi",
    useSecureCookies: secure,
    ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
  },
  plugins: [nextCookies()],
});

export type KgosiSession = typeof auth.$Infer.Session;
