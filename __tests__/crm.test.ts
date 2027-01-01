// Kgosi CRM: store creation, plan changes and the admin guard on every action.
import { createHash, randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.hoisted(() => ({
  role: "member" as "member" | "kgosi_admin",
  claimOpen: false,
}));

vi.mock("@/lib/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform")>();
  const viewer = () => ({ id: "crm-test-viewer", email: "crm-viewer@example.test", name: "Viewer", role: guard.role });
  return {
    ...actual,
    requireViewer: vi.fn(async () => viewer()),
    getViewer: vi.fn(async () => viewer()),
    requireAdmin: vi.fn(async () => {
      if (guard.role !== "kgosi_admin") throw new Error("NEXT_NOT_FOUND");
      return viewer();
    }),
    adminClaimOpen: vi.fn(async () => guard.claimOpen),
    claimAdmin: vi.fn(async () => true),
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "crm-test" }), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

import { prisma } from "@/lib/db";
import * as platform from "@/lib/platform";
import * as actions from "@/app/crm/actions";
import { claimAdminAction } from "@/app/crm/claim-action";
import {
  cancelStorePlan,
  changePlan,
  createStoreForOwner,
  extendTrial,
  newOwnerClaimLink,
  setComplimentary,
  setStoreStatus,
} from "@/lib/crm/stores";
import { payloadSummary } from "@/lib/crm/queries";
import { TEST_WHO } from "./support/crm-who";
import { getPlan } from "@/lib/plans";

// Server-rendered elements hold component references (functions, and for
// next/link a module object); keep only the rendered props and text.
function toJson(el: unknown): string {
  return JSON.stringify(el, (k, v) =>
    typeof v === "function" || (k === "type" && v !== null && typeof v === "object") ? undefined : v,
  );
}

const RUN = randomBytes(3).toString("hex");
const created: string[] = [];
let n = 0;
const slug = () => `crm-${RUN}-${++n}`;

function input(over: Record<string, unknown> = {}) {
  return {
    name: "Crm Test Store",
    slug: slug(),
    kind: "Beauty",
    plan: "starter",
    ownerEmail: `Owner-${RUN}@Example.test`,
    complimentary: false,
    isDemo: false,
    ...over,
  };
}

async function makeStore(over: Record<string, unknown> = {}) {
  const res = await createStoreForOwner(input(over), TEST_WHO);
  if (!res.ok) throw new Error(JSON.stringify(res.errors));
  created.push(res.storeId);
  return res;
}

afterAll(async () => {
  await prisma.verification.deleteMany({ where: { identifier: { in: created.map((id) => `store-claim:${id}`) } } });
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: created } } });
  await prisma.store.deleteMany({ where: { id: { in: created } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: `crm-${RUN}-` } } });
});

beforeEach(() => {
  guard.role = "member";
  guard.claimOpen = false;
});

describe("createStoreForOwner", () => {
  it("rejects a reserved address", async () => {
    const res = await createStoreForOwner(input({ slug: "crm" }), TEST_WHO);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.slug).toMatch(/Kgosi page/);
  });

  it("rejects a badly formed address", async () => {
    const res = await createStoreForOwner(input({ slug: "Bad Slug!" }), TEST_WHO);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.slug).toBeTruthy();
  });

  it("makes a complimentary store on a production build served over http on this machine (the browser tests)", async () => {
    const env = process.env as Record<string, string | undefined>;
    const was = { env: env.NODE_ENV, url: env.BETTER_AUTH_URL };
    try {
      env.NODE_ENV = "production";
      env.BETTER_AUTH_URL = "http://127.0.0.1:3100";
      const res = await makeStore({ complimentary: true, kind: "Other" });
      expect(res.link.startsWith("http://127.0.0.1:3100/dashboard/claim?t=")).toBe(true);
      const sub = await prisma.storeSubscription.findFirst({ where: { storeId: res.storeId } });
      expect(sub?.complimentary).toBe(true);
      expect(sub?.status).toBe("active");
    } finally {
      env.NODE_ENV = was.env;
      if (was.url === undefined) delete env.BETTER_AUTH_URL;
      else env.BETTER_AUTH_URL = was.url;
    }
  });

  it("rejects an address another store uses", async () => {
    const first = await makeStore();
    const res = await createStoreForOwner(input({ slug: first.slug }), TEST_WHO);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.slug).toMatch(/already uses/);
    expect(await prisma.store.count({ where: { slug: first.slug } })).toBe(1);
  });

  it("rejects a bad email and an unknown plan or kind", async () => {
    const s = slug();
    const res = await createStoreForOwner(input({ slug: s, ownerEmail: "not-an-email", plan: "gold", kind: "Weapons" }), TEST_WHO);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.ownerEmail).toBeTruthy();
      expect(res.errors.plan).toBeTruthy();
      expect(res.errors.kind).toBeTruthy();
    }
    expect(await prisma.store.count({ where: { slug: s } })).toBe(0);
  });

  it("creates a store waiting for its owner, with a trial plan and a hashed claim token", async () => {
    const res = await makeStore({ plan: "pro", isDemo: true });
    const store = await prisma.store.findUniqueOrThrow({ where: { id: res.storeId }, include: { subscription: true } });
    expect(store.pendingOwnerEmail).toBe(`owner-${RUN}@example.test`);
    expect(store.isDemo).toBe(true);
    expect(store.subscription?.plan).toBe("pro");
    expect(store.subscription?.status).toBe("pending_card");
    expect(store.subscription?.amountCents).toBe(getPlan("pro").priceCents);
    expect(store.subscription?.complimentary).toBe(false);

    expect(res.link).toMatch(/\/dashboard\/claim\?t=/);
    const token = decodeURIComponent(res.link.split("?t=")[1]);
    const secret = token.slice(token.indexOf(".") + 1);
    const row = await prisma.verification.findFirstOrThrow({ where: { identifier: `store-claim:${res.storeId}` } });
    expect(row.value).not.toBe(token);
    expect(row.value).not.toBe(secret);
    expect(row.value).not.toContain(secret);
    expect(row.value).toBe(createHash("sha256").update(secret).digest("hex"));
  });

  it("a complimentary store starts with an active plan", async () => {
    const res = await makeStore({ complimentary: true });
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: res.storeId } });
    expect(sub.complimentary).toBe(true);
    expect(sub.status).toBe("active");
  });
});

describe("plan and store changes", () => {
  it("changePlan updates the plan and the monthly amount", async () => {
    const { storeId } = await makeStore();
    expect(await changePlan(storeId, "middle", TEST_WHO)).toEqual({ ok: true });
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    expect(sub.plan).toBe("middle");
    expect(sub.amountCents).toBe(103500);
    expect((await changePlan(storeId, "platinum", TEST_WHO)).ok).toBe(false);
    expect((await changePlan("no-such-store", "middle", TEST_WHO)).ok).toBe(false);
  });

  it("won't change the plan or trial once PayFast holds the card", async () => {
    const { storeId } = await makeStore();
    await prisma.storeSubscription.update({
      where: { storeId },
      data: { payfastToken: "test-token-0000-0000-000000000003", cardAddedAt: new Date(), status: "trialing" },
    });
    const before = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    expect((await changePlan(storeId, "middle", TEST_WHO)).ok).toBe(false);
    expect((await extendTrial(storeId, TEST_WHO)).ok).toBe(false);
    const after = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    expect(after.plan).toBe(before.plan);
    expect(after.trialEndsAt?.getTime()).toBe(before.trialEndsAt?.getTime());
  });

  it("extendTrial adds 7 days", async () => {
    const { storeId } = await makeStore();
    const before = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    const res = await extendTrial(storeId, TEST_WHO);
    expect(res.ok).toBe(true);
    const after = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    // The store waits for its card, so the 7 days go on top of a full trial
    // from now, which is a moment later than the one stored at creation.
    const added = after.trialEndsAt!.getTime() - before.trialEndsAt!.getTime();
    expect(added).toBeGreaterThanOrEqual(7 * 86_400_000);
    expect(added).toBeLessThan(7 * 86_400_000 + 60_000);
  });

  it("extendTrial on a store still waiting for its card adds to a full trial from today", async () => {
    const { storeId } = await makeStore();
    await prisma.storeSubscription.update({ where: { storeId }, data: { trialEndsAt: new Date(Date.now() - 3 * 86_400_000) } });
    const now = new Date();
    const res = await extendTrial(storeId, TEST_WHO, now);
    expect(res.trialEndsAt).toEqual(new Date(now.getTime() + 21 * 86_400_000));
  });

  it("puts a store on hold and reopens it", async () => {
    const { storeId } = await makeStore();
    expect(await setStoreStatus(storeId, "on_hold", TEST_WHO)).toEqual({ ok: true });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: storeId } })).status).toBe("on_hold");
    expect(await setStoreStatus(storeId, "open", TEST_WHO)).toEqual({ ok: true });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: storeId } })).status).toBe("open");
    expect((await setStoreStatus(storeId, "deleted" as never, TEST_WHO)).ok).toBe(false);
  });

  it("toggles complimentary", async () => {
    const { storeId } = await makeStore();
    await setComplimentary(storeId, true, TEST_WHO);
    let sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    expect([sub.complimentary, sub.status]).toEqual([true, "active"]);
    await setComplimentary(storeId, false, TEST_WHO);
    sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    expect([sub.complimentary, sub.status]).toEqual([false, "pending_card"]);
  });

  it("cancels the plan on behalf of the Kgosi team", async () => {
    const { storeId } = await makeStore();
    const res = await cancelStorePlan(storeId, { ...TEST_WHO, actor: { ...TEST_WHO.actor, id: "admin-1" } });
    expect(res.ok).toBe(true);
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
    expect(sub.status).toBe("cancelled");
    expect(sub.cancelledBy).toBe("kgosi:admin-1");
    expect(sub.cancelledAt).toBeInstanceOf(Date);
  });

  it("makes a new claim link only while the store has no owner", async () => {
    const { storeId } = await makeStore();
    expect((await newOwnerClaimLink(storeId, "nope", TEST_WHO)).ok).toBe(false);
    const res = await newOwnerClaimLink(storeId, `New-${RUN}@Example.test`, TEST_WHO);
    expect(res.ok).toBe(true);
    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    expect(store.pendingOwnerEmail).toBe(`new-${RUN}@example.test`);

    const user = await prisma.user.create({
      data: { id: `crm-${RUN}-u1`, email: `crm-${RUN}-owner@example.test`, name: "Owner" },
    });
    await prisma.storeMember.create({ data: { storeId, userId: user.id, role: "owner" } });
    const again = await newOwnerClaimLink(storeId, `new-${RUN}@example.test`, TEST_WHO);
    expect(again).toEqual({ ok: false, error: "This store already has an owner." });
  });

  it("reads only payment_status and amount_gross from a payload", () => {
    expect(payloadSummary({ payment_status: "COMPLETE", amount_gross: "575.00", token: "secret", email_address: "x@y" })).toEqual({
      paymentStatus: "COMPLETE",
      amountGross: "575.00",
    });
    expect(payloadSummary(null)).toEqual({ paymentStatus: null, amountGross: null });
    expect(payloadSummary(["x"])).toEqual({ paymentStatus: null, amountGross: null });
  });
});

describe("server actions", () => {
  function fd(values: Record<string, string>) {
    const f = new FormData();
    for (const [k, v] of Object.entries(values)) f.set(k, v);
    return f;
  }

  it("every \"use server\" file under app/crm is covered here", () => {
    const root = path.resolve(__dirname, "../app/crm");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = path.join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name) && /^\s*["']use server["']/.test(readFileSync(p, "utf8"))) files.push(path.relative(root, p));
      }
    };
    walk(root);
    // security/ and support/ actions are covered in __tests__/crm-support.test.tsx, stores/bulk/ in __tests__/crm-tags.test.tsx.
    expect(files.sort()).toEqual(["actions.ts", "alerts/actions.ts", "claim-action.ts", "security/actions.ts", "stores/[id]/actions.ts", "stores/bulk/actions.ts", "support/actions.ts"]);
  });

  it("every exported action refuses a non-admin before touching the database", async () => {
    const { storeId } = await makeStore();
    const snapshot = async () => {
      const s = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, include: { subscription: true } });
      const v = await prisma.verification.findFirst({ where: { identifier: `store-claim:${storeId}` } });
      return JSON.stringify({ s, v, count: await prisma.store.count({ where: { slug: { startsWith: `crm-${RUN}-` } } }) });
    };
    const before = await snapshot();
    const cases: Record<string, () => Promise<unknown>> = {
      createStoreAction: () =>
        actions.createStoreAction({ status: "idle" }, fd({ name: "Sneaky", slug: slug(), kind: "Other", plan: "starter", ownerEmail: "a@b.test" })),
      changePlanAction: () => actions.changePlanAction(fd({ storeId, plan: "pro" })),
      extendTrialAction: () => actions.extendTrialAction(fd({ storeId })),
      setComplimentaryAction: () => actions.setComplimentaryAction(fd({ storeId, complimentary: "true" })),
      setStoreStatusAction: () => actions.setStoreStatusAction(fd({ storeId, status: "on_hold" })),
      cancelPlanAction: () => actions.cancelPlanAction(fd({ storeId, confirm: "on" })),
      newClaimLinkAction: () => actions.newClaimLinkAction({ status: "idle" }, fd({ storeId, email: "evil@example.test" })),
    };
    expect(Object.keys(actions).sort()).toEqual(Object.keys(cases).sort());
    guard.role = "member";
    for (const [name, run] of Object.entries(cases)) {
      vi.mocked(platform.requireAdmin).mockClear();
      await expect(run(), name).rejects.toThrow("NEXT_NOT_FOUND");
      expect(platform.requireAdmin, name).toHaveBeenCalledTimes(1);
    }
    expect(await snapshot()).toBe(before);
  });

  it("an admin's action goes through and redirects back to the store", async () => {
    const { storeId } = await makeStore();
    guard.role = "kgosi_admin";
    await expect(actions.changePlanAction(fd({ storeId, plan: "middle" }))).rejects.toThrow(`NEXT_REDIRECT:/crm/stores/${storeId}/manage?done=plan`);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } })).plan).toBe("middle");
    await expect(actions.extendTrialAction(fd({ storeId: "../../etc" }))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(actions.cancelPlanAction(fd({ storeId }))).rejects.toThrow(`?error=confirm`);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } })).status).not.toBe("cancelled");
  });

  it("createStoreAction returns the claim link to the form, not in a redirect", async () => {
    guard.role = "kgosi_admin";
    const s = slug();
    const state = await actions.createStoreAction(
      { status: "idle" },
      fd({ name: "Kgosi demo: Beauty", slug: s, kind: "Beauty", plan: "middle", ownerEmail: `crm-${RUN}-a@example.test`, complimentary: "on" }),
    );
    expect(state.status).toBe("created");
    if (state.status === "created") {
      created.push(state.storeId);
      expect(state.link).toContain("/dashboard/claim?t=");
    }
    const bad = await actions.createStoreAction({ status: "idle" }, fd({ name: "x", slug: "api", kind: "Beauty", plan: "starter", ownerEmail: "bad" }));
    expect(bad.status).toBe("error");
  });

  it("claimAdminAction only claims while the staging claim is open", async () => {
    guard.claimOpen = false;
    await expect(claimAdminAction()).rejects.toThrow("NEXT_REDIRECT:/crm");
    expect(platform.claimAdmin).not.toHaveBeenCalled();
    guard.claimOpen = true;
    await expect(claimAdminAction()).rejects.toThrow("NEXT_REDIRECT:/crm");
    expect(platform.claimAdmin).toHaveBeenCalledTimes(1);
  });
});

describe("pages", () => {
  it("a member gets a 404 on every CRM page when the staging claim is closed", async () => {
    guard.role = "member";
    guard.claimOpen = false;
    const pages = await Promise.all([
      import("@/app/crm/page"),
      import("@/app/crm/stores/new/page"),
      import("@/app/crm/stores/[id]/manage/page"),
      import("@/app/crm/emails/page"),
      import("@/app/crm/emails/[id]/page"),
      import("@/app/crm/payments/page"),
      import("@/app/crm/users/page"),
    ]);
    const props = { params: Promise.resolve({ id: "abc123" }), searchParams: Promise.resolve({}) };
    for (const mod of pages) {
      await expect((mod.default as (p: typeof props) => Promise<unknown>)(props)).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("a member sees the set-up card while the staging claim is open", async () => {
    guard.role = "member";
    guard.claimOpen = true;
    const { default: CrmHome } = await import("@/app/crm/page");
    const el = await CrmHome({ searchParams: Promise.resolve({}) });
    expect(toJson(el)).toContain("Set up the Kgosi team account");
  });

  it("an admin sees the stores page", async () => {
    guard.role = "kgosi_admin";
    const { storeId } = await makeStore();
    const { default: CrmStores } = await import("@/app/crm/stores/page");
    const el = await CrmStores({ searchParams: Promise.resolve({}) });
    const json = toJson(el);
    expect(json).toContain(`/crm/stores/${storeId}`);
    expect(json).toContain("Invite sent");
  });
});

describe("store detail page", () => {
  it("shows emails and payment notifications without printing payload secrets", async () => {
    guard.role = "kgosi_admin";
    const { storeId } = await makeStore();
    await prisma.emailOutbox.create({ data: { to: "o@example.test", subject: `Hello ${RUN}`, body: "<b>hi</b>", kind: "trial_terms", storeId } });
    const ev = await prisma.paymentEvent.create({
      data: { kind: "subscription", refId: `s_${storeId}`, valid: true, payload: { payment_status: "COMPLETE", amount_gross: "575.00", token: `tok-${RUN}` } },
    });
    try {
      const { default: Page } = await import("@/app/crm/stores/[id]/manage/page");
      const el = await Page({ params: Promise.resolve({ id: storeId }), searchParams: Promise.resolve({ done: "<script>" }) });
      const json = toJson(el);
      expect(json).toContain(`Hello ${RUN}`);
      expect(json).toContain("COMPLETE");
      expect(json).toContain("575.00");
      expect(json).not.toContain(`tok-${RUN}`);
      expect(json).not.toContain("<script>");
    } finally {
      await prisma.paymentEvent.delete({ where: { id: ev.id } });
    }
  });
});
