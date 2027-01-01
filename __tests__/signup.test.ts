// Build plan step 2: the owner sign-up steps (designs FA-plan, FA-details,
// FA-card, FA-store, FA-setup) against the test database: the draft store
// the card step opens, naming it, what shoppers and the CRM see of it, the
// terms tick, and each step's page, value by value. Every row made here
// carries a random suffix and is removed in afterAll.
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createHash } from "node:crypto";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", async (orig) => {
  const real = await orig<typeof import("@/lib/kgosi-auth")>();
  return { auth: { ...real.auth, api: { ...real.auth.api, getSession: vi.fn(async () => session.current) } } };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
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

import { prisma } from "@/lib/db";
import { auth } from "@/lib/kgosi-auth";
import { cardAdded, cardForm } from "@/lib/billing";
import { listViewerStores } from "@/lib/dashboard/stores";
import { setStoreStatus } from "@/lib/crm/stores";
import { TEST_WHO } from "./support/crm-who";
import { storeCsvRow } from "@/lib/crm/export";
import { loadStore } from "@/lib/shop/store";
import {
  acceptTerms,
  addressSlug,
  draftSlug,
  DRAFT_PREFIX,
  findDraft,
  SIGNUP_KINDS,
  longDay,
  nameStore,
  planKicker,
  setupItems,
  setupProgress,
  shortDay,
  signupPlan,
  startDraft,
  stepHref,
  siteHost,
  suggestAddress,
  takenMessage,
  termsAccepted,
  waitForCard,
} from "@/lib/signup";
import { getPlan } from "@/lib/plans";
import SignUpPage from "@/app/signup/page";
import DetailsStep from "@/app/signup/details/page";
import CardStep from "@/app/signup/card/page";
import StoreStep from "@/app/signup/store/page";
import SetupStep from "@/app/signup/setup/page";
import NewStorePage from "@/app/dashboard/new/page";
import { acceptTermsAction, choosePlanAction, nameStoreAction } from "@/app/signup/actions";
import BillingPage from "@/app/dashboard/[slug]/billing/page";
import DashboardPage from "@/app/dashboard/page";
import { cancelPlanAction } from "@/app/dashboard/actions";
import { handleItn } from "@/lib/shop/itn";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const userIds: string[] = [];
const emails: string[] = [];

async function makeUser(tag: string, opts: { name?: string; terms?: boolean } = {}) {
  const id = `su-${tag}-${SUFFIX}`;
  const name = opts.name ?? "Amahle Dube";
  await prisma.user.create({
    data: { id, email: `${id}@example.test`, name, role: "member", termsAcceptedAt: opts.terms === false ? null : new Date() },
  });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};
const html = async (el: Promise<unknown> | unknown) => renderToStaticMarkup((await el) as ReactElement);
const outcome = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "done";
  } catch (e) {
    return (e as Error).message;
  }
};
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const sp = (v: Record<string, string> = {}) => Promise.resolve(v);
const text = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const saved = { mode: process.env.PAYFAST_MODE, id: process.env.PAYFAST_MERCHANT_ID, key: process.env.PAYFAST_MERCHANT_KEY, url: process.env.BETTER_AUTH_URL };
beforeEach(() => {
  process.env.PAYFAST_MODE = "sandbox";
  process.env.PAYFAST_MERCHANT_ID = "10000100";
  process.env.PAYFAST_MERCHANT_KEY = "46f0cd694581a";
  process.env.BETTER_AUTH_URL = "https://kgosi.shop";
  signIn(null);
});

afterAll(async () => {
  for (const [k, v] of [
    ["PAYFAST_MODE", saved.mode],
    ["PAYFAST_MERCHANT_ID", saved.id],
    ["PAYFAST_MERCHANT_KEY", saved.key],
    ["BETTER_AUTH_URL", saved.url],
  ] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const members = await prisma.storeMember.findMany({ where: { userId: { in: userIds } }, select: { storeId: true } });
  const storeIds = members.map((m) => m.storeId);
  await prisma.emailOutbox.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { to: { in: emails } }] } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { slug: { contains: SUFFIX } } });
  const made = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  await prisma.session.deleteMany({ where: { userId: { in: [...userIds, ...made.map((u) => u.id)] } } });
  await prisma.account.deleteMany({ where: { userId: { in: [...userIds, ...made.map((u) => u.id)] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...userIds, ...made.map((u) => u.id)] } } });
});

describe("the sign-up's small parts", () => {
  it("names the steps' plan, days and addresses as the designs do", () => {
    expect(signupPlan(undefined).id).toBe("middle");
    expect(signupPlan("starter").id).toBe("starter");
    expect(signupPlan("pro").id).toBe("middle");
    expect(signupPlan("<script>").id).toBe("middle");
    expect(planKicker(getPlan("middle"))).toBe("Middle plan · 14 days free");
    expect(stepHref(3, getPlan("starter"))).toBe("/signup/card?plan=starter");
    expect(stepHref(4)).toBe("/signup/store");
    const day = new Date("2026-12-30T22:30:00Z"); // 31 December in South Africa
    expect(longDay(day)).toBe("31 December");
    expect(shortDay(day)).toBe("31 Dec");
    // Sign-up uses the same 7 kinds as Store details (approved 28 Dec).
    expect([...SIGNUP_KINDS]).toEqual(["Clothes and shoes", "Groceries", "Bakery and food", "Beauty", "Home and décor", "Gifts", "Something else"]);
  });

  it("names the site's host from its address, or kgosi.shop when that can't be read", () => {
    expect(siteHost()).toBe("kgosi.shop");
    process.env.BETTER_AUTH_URL = "https://shop.example.test:8443";
    expect(siteHost()).toBe("shop.example.test:8443");
    process.env.BETTER_AUTH_URL = "not a url";
    expect(siteHost()).toBe("kgosi.shop");
  });

  it("makes draft addresses that are valid, random and never an owner's own", () => {
    const a = draftSlug();
    expect(a).toMatch(/^new-[a-z0-9]{10}$/);
    expect(draftSlug()).not.toBe(a);
    expect(addressSlug("kgosi.shop/streetwear", "kgosi.shop")).toBe("streetwear");
    expect(addressSlug("https://KGOSI.shop/Streetwear/", "kgosi.shop")).toBe("streetwear");
    expect(addressSlug(" streetwear ", "kgosi.shop")).toBe("streetwear");
    expect(takenMessage("kgosi.shop", "streetwear-amahle")).toBe("Another store already uses this address. Try kgosi.shop/streetwear-amahle.");
    expect(takenMessage("kgosi.shop", null)).toBe("Another store already uses this address. Try another.");
  });

  it("suggests the address with the owner's first name, then a number, that nobody uses", async () => {
    const owner = await makeUser("suggest");
    const base = `sg-${SUFFIX}`;
    await prisma.store.create({ data: { slug: base, name: "Taken", members: { create: { userId: owner.id, role: "owner" } } } });
    expect(await suggestAddress(base, "Amahle Dube")).toBe(`${base}-amahle`);
    await prisma.store.create({ data: { slug: `${base}-amahle`, name: "Taken too", members: { create: { userId: owner.id, role: "owner" } } } });
    expect(await suggestAddress(base, "Amahle Dube")).toBe(`${base}-2`);
    expect(await suggestAddress(`${base}-amahle`, "Amahle")).toBe(`${base}-amahle-2`);
  });

  it("lists the setting-up lines from the store itself", () => {
    const named = { slug: "streetwear", status: "open", colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4", fontPairing: "classic" };
    const items = setupItems(named, true, true);
    expect(items.map((i) => i.label)).toEqual([
      "Making your web address",
      "Setting up your shop pages",
      "Adding the shared layout and your colours",
      "Getting your dashboard ready",
    ]);
    expect(items.every((i) => i.done)).toBe(true);
    expect(setupProgress(items)).toBe(100);
    const draft = setupItems({ ...named, slug: `${DRAFT_PREFIX}abcdefghij`, status: "setup" }, true, false);
    expect(draft.map((i) => i.done)).toEqual([false, false, true, false]);
    expect(setupProgress(draft)).toBe(25);
    expect(setupProgress([])).toBe(100);
  });
});

describe("the terms box", () => {
  it("is kept with the account only when the sign-up form says it was ticked", async () => {
    const ticked = `su-ticked-${SUFFIX}@example.test`;
    const unticked = `su-unticked-${SUFFIX}@example.test`;
    emails.push(ticked, unticked);
    const before = Date.now();
    await auth.api.signUpEmail({ body: { name: "Ticked", email: ticked, password: "a long enough password 1", acceptTerms: true } as never });
    await auth.api.signUpEmail({ body: { name: "Unticked", email: unticked, password: "a long enough password 1" } });
    const a = await prisma.user.findUniqueOrThrow({ where: { email: ticked } });
    const b = await prisma.user.findUniqueOrThrow({ where: { email: unticked } });
    expect(a.termsAcceptedAt!.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(b.termsAcceptedAt).toBeNull();
    // A date sent by the caller is refused, and no account is made.
    const forged = `su-forged-${SUFFIX}@example.test`;
    emails.push(forged);
    expect(
      await outcome(() =>
        auth.api.signUpEmail({ body: { name: "F", email: forged, password: "a long enough password 1", termsAcceptedAt: "2001-01-01" } as never }),
      ),
    ).toMatch(/termsAcceptedAt is not allowed/);
    expect(await prisma.user.findUnique({ where: { email: forged } })).toBeNull();
  });

  it("refuses a password under 12 characters, as the design asks", async () => {
    const email = `su-short-${SUFFIX}@example.test`;
    emails.push(email);
    expect(await outcome(() => auth.api.signUpEmail({ body: { name: "S", email, password: "elevenchars" } }))).toMatch(/short/i);
  });

  it("keeps the first time a signed-in person ticks it", async () => {
    const u = await makeUser("late", { terms: false });
    expect(await termsAccepted(u.id)).toBe(false);
    await acceptTerms(u.id, new Date("2026-12-25T10:00:00Z"));
    await acceptTerms(u.id, new Date("2026-12-26T10:00:00Z"));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).termsAcceptedAt?.toISOString()).toBe("2026-12-25T10:00:00.000Z");
    expect(await termsAccepted(u.id)).toBe(true);
  });

  it("from the details step: an unticked box comes back to the step, a ticked one goes to the card", async () => {
    const u = await makeUser("tickstep", { terms: false });
    signIn(u);
    expect(await outcome(() => acceptTermsAction(form({ plan: "starter" })))).toBe("REDIRECT /signup/details?plan=starter&terms=needed");
    expect(await termsAccepted(u.id)).toBe(false);
    expect(await outcome(() => acceptTermsAction(form({ plan: "starter", acceptTerms: "yes" })))).toBe("REDIRECT /signup/card?plan=starter");
    expect(await termsAccepted(u.id)).toBe(true);
    signIn(null);
    expect(await outcome(() => acceptTermsAction(form({ plan: "starter", acceptTerms: "yes" })))).toMatch(/^REDIRECT \/signin\?next=/);
  });
});

describe("the draft store", () => {
  it("is opened once per person, follows the plan until the card is on, then keeps PayFast's plan", async () => {
    const u = await makeUser("draft");
    const first = await startDraft(u.id, getPlan("starter"));
    if (!first.ok) throw new Error("no draft");
    expect(first.store.status).toBe("setup");
    expect(first.store.name).toBe("");
    expect(first.store.slug.startsWith(DRAFT_PREFIX)).toBe(true);
    expect(first.subscription).toMatchObject({ plan: "starter", amountCents: 57500, status: "pending_card" });

    // Loading a page with another plan changes nothing.
    const loaded = await startDraft(u.id, getPlan("middle"));
    if (!loaded.ok) throw new Error("no draft");
    expect(loaded.store.id).toBe(first.store.id);
    expect(loaded.subscription).toMatchObject({ plan: "starter", amountCents: 57500 });
    // The plan step's own form does.
    const again = await startDraft(u.id, getPlan("middle"), { changePlan: true });
    if (!again.ok) throw new Error("no draft");
    expect(again.store.id).toBe(first.store.id);
    expect(again.subscription).toMatchObject({ plan: "middle", amountCents: 103500 });
    expect(await prisma.storeMember.count({ where: { userId: u.id } })).toBe(1);

    await prisma.storeSubscription.update({ where: { storeId: first.store.id }, data: { cardAddedAt: new Date(), status: "trialing" } });
    const kept = await startDraft(u.id, getPlan("starter"), { changePlan: true });
    if (!kept.ok) throw new Error("no draft");
    expect(kept.subscription.plan).toBe("middle");
  });

  it("isn't opened past the most stores one person may own", async () => {
    const u = await makeUser("cap");
    for (const n of [1, 2, 3]) {
      await prisma.store.create({ data: { slug: `cap${n}-${SUFFIX}`, name: `Cap ${n}`, members: { create: { userId: u.id, role: "owner" } } } });
    }
    expect(await startDraft(u.id, getPlan("starter"))).toEqual({ ok: false, reason: "too_many" });
  });

  it("is hidden from shoppers and the owner's list, and its dashboard goes back to the sign-up", async () => {
    const u = await makeUser("hidden");
    const d = await startDraft(u.id, getPlan("starter"));
    if (!d.ok) throw new Error("no draft");
    expect(await loadStore(d.store.slug)).toBeNull();
    expect((await listViewerStores(u)).map((s) => s.store.id)).not.toContain(d.store.id);
    const { requireStoreAccess } = await import("@/lib/platform");
    signIn(u);
    expect(await outcome(() => requireStoreAccess(d.store.slug))).toBe("REDIRECT /signup/store");
  });

  it("can't be opened or held from the CRM", async () => {
    const u = await makeUser("crm");
    const d = await startDraft(u.id, getPlan("starter"));
    if (!d.ok) throw new Error("no draft");
    expect(await setStoreStatus(d.store.id, "open", TEST_WHO)).toEqual({ ok: false, error: "Unknown store." });
    expect((await prisma.store.findUniqueOrThrow({ where: { id: d.store.id } })).status).toBe("setup");
  });

  it("is opened once even when the card step loads twice at the same moment", async () => {
    const u = await makeUser("race");
    const [a, b] = await Promise.all([startDraft(u.id, getPlan("starter")), startDraft(u.id, getPlan("starter"))]);
    if (!a.ok || !b.ok) throw new Error("no draft");
    expect(a.store.id).toBe(b.store.id);
    expect(await prisma.storeMember.count({ where: { userId: u.id } })).toBe(1);
  });

  it("gets a plan if its plan row is missing", async () => {
    const u = await makeUser("noplan");
    const store = await prisma.store.create({
      data: { slug: `np-${SUFFIX}`, name: "", status: "setup", members: { create: { userId: u.id, role: "owner" } } },
    });
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    expect(d.store.id).toBe(store.id);
    expect(d.subscription).toMatchObject({ plan: "middle", status: "pending_card" });
  });

  it("shows as setting up in the CRM's export", () => {
    const row = storeCsvRow({
      name: "",
      slug: `${DRAFT_PREFIX}abcdefghij`,
      kind: "Something else",
      isDemo: false,
      status: "setup",
      members: [],
      pendingOwnerEmail: null,
      subscription: null,
      _count: { products: 0 },
      createdAt: new Date("2026-12-25T10:00:00Z"),
    } as unknown as Parameters<typeof storeCsvRow>[0]);
    expect(row[4]).toBe("Setting up");
  });

  it("gets PayFast's card form back to the sign-up steps, without a store name", async () => {
    const u = await makeUser("form");
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    const f = cardForm(d.store, d.subscription, u.email);
    const fields = Object.fromEntries(f!.fields);
    expect(fields.return_url).toBe("https://kgosi.shop/signup/store");
    expect(fields.cancel_url).toBe("https://kgosi.shop/signup/card?plan=middle");
    expect(fields.item_name).toBe("Kgosi Middle plan");
    expect(fields.m_payment_id).toBe(`s_${d.store.id}`);
    expect(fields.amount).toBe("0.00");
    // A named store still goes back to its own plan page, as before.
    const named = cardForm({ ...d.store, status: "open", name: "Streetwear", slug: "streetwear" }, d.subscription, u.email);
    expect(Object.fromEntries(named!.fields).return_url).toBe("https://kgosi.shop/dashboard/streetwear/billing?card=done");
    expect(Object.fromEntries(named!.fields).item_name).toBe("Kgosi Middle plan for Streetwear");
  });

  it("starts the trial when PayFast confirms the card, with emails that work before the store is named", async () => {
    const u = await makeUser("card");
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    await cardAdded(d.store.id, "tok-1");
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } });
    expect(sub).toMatchObject({ status: "trialing", payfastToken: "tok-1" });
    const mails = await prisma.emailOutbox.findMany({ where: { storeId: d.store.id }, orderBy: { kind: "asc" } });
    expect(mails.map((m) => m.kind)).toEqual(["trial_reminder", "trial_terms"]);
    expect(mails.find((m) => m.kind === "trial_terms")!.subject).toBe("Your Kgosi free trial for your store");
    expect(mails.every((m) => m.body.includes("https://kgosi.shop/dashboard\n") || m.body.endsWith("https://kgosi.shop/dashboard"))).toBe(true);
    expect(mails.some((m) => m.body.includes(d.store.slug))).toBe(false);
  });
});

describe("naming the store", () => {
  it("checks each field and names, addresses and opens the draft", async () => {
    const u = await makeUser("name");
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    const bad = await nameStore(u, { name: "", address: "kgosi.shop/A B", kind: "Sweets" }, "kgosi.shop");
    expect(bad).toMatchObject({ ok: false, message: "Please fix the marked fields." });
    if (bad.ok) throw new Error("named");
    expect(Object.keys(bad.errors ?? {}).sort()).toEqual(["address", "kind", "name"]);
    expect(bad.values).toMatchObject({ address: "kgosi.shop/A B" });
    const draftAddress = await nameStore(u, { name: "Mine", address: `kgosi.shop/${DRAFT_PREFIX}mine`, kind: "Bakery and food" }, "kgosi.shop");
    expect(draftAddress.ok ? "" : draftAddress.errors?.address).toBe("Pick an address of your own.");

    const slug = `nm-${SUFFIX}`;
    for (const page of ["new", "claim", "dashboard", "crm"]) {
      const res = await nameStore(u, { name: "Mine", address: `kgosi.shop/${page}`, kind: "Bakery and food" }, "kgosi.shop");
      expect(res.ok ? "" : res.errors?.address, page).toBe("That address is taken by a Kgosi page. Try another.");
    }
    expect(await nameStore(u, { name: "Streetwear by Amahle", address: `kgosi.shop/${slug}`, kind: "Clothes and shoes" }, "kgosi.shop")).toEqual({ ok: true, slug });
    const store = await prisma.store.findUniqueOrThrow({ where: { id: d.store.id } });
    expect(store).toMatchObject({ name: "Streetwear by Amahle", slug, kind: "Clothes and shoes", status: "open" });
    expect(await findDraft(u.id)).toBeNull();
    // The draft is gone, so a second try starts again.
    expect(await nameStore(u, { name: "Again", address: `kgosi.shop/${slug}-x`, kind: "Bakery and food" }, "kgosi.shop")).toMatchObject({
      ok: false,
      message: "Your sign-up has moved on. Start again from the plan.",
    });
  });

  it("takes only the 7 kinds Store details uses; an older kind is refused", async () => {
    const u = await makeUser("kinds");
    await startDraft(u.id, getPlan("starter"));
    const res = await nameStore(u, { name: "Old", address: `kgosi.shop/old-${SUFFIX}`, kind: "Clothing" }, "kgosi.shop");
    expect(res).toMatchObject({ ok: false, errors: { kind: "Pick what your store sells." } });
  });

  it("says when another store uses the address, with one to try", async () => {
    const other = await makeUser("other");
    const slug = `tk-${SUFFIX}`;
    await prisma.store.create({ data: { slug, name: "Other", members: { create: { userId: other.id, role: "owner" } } } });
    const u = await makeUser("taker", { name: "Amahle Dube" });
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    const res = await nameStore(u, { name: "Streetwear", address: `kgosi.shop/${slug}`, kind: "Clothes and shoes" }, "kgosi.shop");
    expect(res.ok ? "" : res.errors?.address).toBe(`Another store already uses this address. Try kgosi.shop/${slug}-amahle.`);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: d.store.id } })).status).toBe("setup");
  });

  it("goes on to setting up, from the step's own action", async () => {
    const u = await makeUser("act");
    await startDraft(u.id, getPlan("starter"));
    signIn(u);
    const slug = `ac-${SUFFIX}`;
    expect(await outcome(() => nameStoreAction({}, form({ name: "Act", address: `kgosi.shop/${slug}`, kind: "Home and décor" })))).toBe(
      `REDIRECT /signup/setup?store=${slug}`,
    );
    const fail = await nameStoreAction({}, form({ name: "", address: "x", kind: "Home and décor" }));
    expect(fail.ok).toBe(false);
  });
});

describe("the step pages", () => {
  it("1, plan: three plans as drawn, Middle picked, Pro coming soon, then details or the card", async () => {
    const markup = await html(SignUpPage({ searchParams: sp() }));
    const t = text(markup);
    expect(t).toContain("Already have a store? Sign in");
    expect(t).toContain("Start your free trial Pick a plan Free for 14 days. Your card is charged on day 15 unless you cancel before then.");
    expect(t).toContain("Starter R575 a month For one person running a small brand.");
    expect(t).toContain("Middle R1,035 a month For a brand with a small team.");
    expect(t).toContain("Pro R1,725 a month For a busy store with a bigger team. Coming soon.");
    expect(t).toContain("You keep all of your sales. Kgosi only charges for the plan.");
    expect(markup).toMatch(/<input type="radio" class="[^"]+" name="plan" checked="" value="middle"\/>/);
    expect(markup).toMatch(/<input type="radio" disabled="" class="[^"]+" name="plan" value="pro"\/>/);
    expect(markup.match(/type="radio"/g)).toHaveLength(3);
    expect(markup).toContain('action="/signup/details"');
    expect(markup).toContain('aria-label="Step 1 of 5"');
    const u = await makeUser("p1");
    signIn(u);
    // Signed in, the plan step's own action keeps the plan on the draft store.
    const signedIn = await html(SignUpPage({ searchParams: sp({ plan: "starter" }) }));
    expect(signedIn).not.toContain('action="/signup/details"');
    expect(signedIn).toContain('action="javascript:throw');
  });

  it("2, details: the account form for a visitor; signed in, the terms box or straight to the card", async () => {
    const t = text(await html(DetailsStep({ searchParams: sp({ plan: "starter" }) })));
    expect(t).toContain("Plan Starter plan · 14 days free Your details You sign in with this email. We send your receipts here too.");
    const noTerms = await makeUser("p2a", { terms: false });
    signIn(noTerms);
    const tickOnly = await html(DetailsStep({ searchParams: sp({ plan: "starter", terms: "needed" }) }));
    expect(text(tickOnly)).toContain("Tick the box to agree to the Kgosi terms and privacy policy.");
    expect(tickOnly).toContain('name="plan" value="starter"');
    const done = await makeUser("p2b");
    signIn(done);
    expect(await outcome(() => DetailsStep({ searchParams: sp({ plan: "starter" }) }))).toBe("REDIRECT /signup/card?plan=starter");
  });

  it("3, card: PayFast's form for the draft, with the price and the first charge day", async () => {
    expect(await outcome(() => CardStep({ searchParams: sp({ plan: "middle" }) }))).toBe("REDIRECT /signup/details?plan=middle");
    const noTerms = await makeUser("p3a", { terms: false });
    signIn(noTerms);
    expect(await outcome(() => CardStep({ searchParams: sp({ plan: "middle" }) }))).toBe("REDIRECT /signup/details?plan=middle");

    const u = await makeUser("p3");
    signIn(u);
    const markup = await html(CardStep({ searchParams: sp({ plan: "middle" }) }));
    const draft = await findDraft(u.id);
    const day = draft!.subscription!.trialEndsAt!;
    const t = text(markup);
    expect(t).toContain("Your plan Middle plan · 14 days free Add your card");
    expect(markup).toContain('href="/signup?plan=middle"');
    expect(t).toContain(
      `You add your card on PayFast's own page Kgosi never sees or keeps your card number. PayFast keeps it safe and charges R1,035 on ${longDay(day)}, unless you cancel before then.`,
    );
    expect(t).toContain(`Today R0 From ${shortDay(day)} R1,035 a month`);
    expect(t).toContain("Go to PayFast");
    expect(t).toContain("PayFast sends you back here once your card is added.");
    expect(markup).toContain('action="https://sandbox.payfast.co.za/eng/process"');
    expect(markup).toContain(`name="m_payment_id" value="s_${draft!.id}"`);

    process.env.PAYFAST_MODE = "off";
    const off = text(await html(CardStep({ searchParams: sp({ plan: "middle" }) })));
    expect(off).toContain("Adding a card isn’t switched on yet.");
    expect(off).not.toContain("test site");

    await prisma.storeSubscription.update({ where: { storeId: draft!.id }, data: { cardAddedAt: new Date(), status: "trialing" } });
    expect(await outcome(() => CardStep({ searchParams: sp({ plan: "middle" }) }))).toBe("REDIRECT /signup/store");
  });

  it("3, card: says when the person already owns as many stores as they may", async () => {
    const u = await makeUser("p3cap");
    for (const n of [1, 2, 3]) {
      await prisma.store.create({ data: { slug: `pc${n}-${SUFFIX}`, name: `P ${n}`, members: { create: { userId: u.id, role: "owner" } } } });
    }
    signIn(u);
    expect(text(await html(CardStep({ searchParams: sp() })))).toContain("You can own up to 3 stores. Ask the Kgosi team if you need more.");
  });

  it("4, store: the banner only once PayFast has confirmed the card; signed out, sign in first", async () => {
    expect(await outcome(() => StoreStep())).toBe(`REDIRECT /signin?next=${encodeURIComponent("/signup/store")}`);
    const u = await makeUser("p4");
    signIn(u);
    expect(await outcome(() => StoreStep())).toBe("REDIRECT /signup");
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    const before = text(await html(StoreStep()));
    expect(before).not.toContain("Card added on PayFast");
    expect(before).toContain("Almost there Name your store Shoppers see this name and web address.");
    await cardAdded(d.store.id, "tok-4");
    const after = await html(StoreStep());
    const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } });
    expect(text(after)).toContain(`Card added on PayFast Your trial has started. Nothing is charged until ${longDay(sub.trialEndsAt!)}.`);
    expect(after).toContain('role="status"');
  }, 30_000);

  it("5, setting up: each line done, then on to the dashboard", async () => {
    const u = await makeUser("p5");
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    const slug = `p5-${SUFFIX}`;
    await nameStore(u, { name: "Five", address: slug, kind: "Bakery and food" }, "kgosi.shop");
    signIn(u);
    const markup = await html(SetupStep({ searchParams: sp({ store: slug }) }));
    const t = text(markup);
    expect(t).toContain("One moment Setting up your store This takes about a minute. You can keep this page open.");
    expect(t).toContain(
      "check_circle Making your web address (done) check_circle Setting up your shop pages (done) check_circle Adding the shared layout and your colours (done) check_circle Getting your dashboard ready (done)",
    );
    expect(markup).toContain('aria-valuenow="100"');
    expect(markup).toContain(`href="/dashboard/${slug}?welcome=1"`);
    expect(await outcome(() => SetupStep({ searchParams: sp({ store: "../x" }) }))).toBe("NOT_FOUND");
    const stranger = await makeUser("p5x");
    signIn(stranger);
    expect(await outcome(() => SetupStep({ searchParams: sp({ store: slug }) }))).toBe("NOT_FOUND");
    // Staff of the store aren't shown its owner's setting-up screen.
    const staff = await makeUser("p5s");
    const store = await prisma.store.findUniqueOrThrow({ where: { slug } });
    await prisma.storeMember.create({ data: { storeId: store.id, userId: staff.id, role: "staff" } });
    signIn(staff);
    expect(await outcome(() => SetupStep({ searchParams: sp({ store: slug }) }))).toBe("NOT_FOUND");
    // Signed out: sign in, then back to this same page.
    signIn(null);
    expect(await outcome(() => SetupStep({ searchParams: sp({ store: slug }) }))).toBe(
      `REDIRECT /signin?next=${encodeURIComponent(`/signup/setup?store=${slug}`)}`,
    );
    expect(await outcome(() => SetupStep({ searchParams: sp() }))).toBe("NOT_FOUND");
  });

  it("the old new-store page opens the plan step", async () => {
    expect(await outcome(() => NewStorePage({ searchParams: sp({ plan: "starter" }) }))).toBe("REDIRECT /signup?plan=starter");
  });
});

describe("the review's fixes", () => {
  it("PayFast's form names its plan, and the card goes on for that plan even if another tab changed it", async () => {
    const u = await makeUser("tabs");
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    const sent = Object.fromEntries(cardForm(d.store, d.subscription, u.email)!.fields);
    expect(sent.custom_str1).toBe("middle");
    // Another tab picks Starter on the plan step, after the Middle form went to PayFast.
    await startDraft(u.id, getPlan("starter"), { changePlan: true });
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } })).plan).toBe("starter");
    await cardAdded(d.store.id, "tok-tabs", undefined, sent.custom_str1);
    expect(await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } })).toMatchObject({
      plan: "middle",
      amountCents: 103500,
      status: "trialing",
    });
    // A plan name that isn't one of Kgosi's is ignored.
    const v = await makeUser("tabs2");
    const e = await startDraft(v.id, getPlan("starter"));
    if (!e.ok) throw new Error("no draft");
    await cardAdded(e.store.id, "tok-tabs2", undefined, "<pro>");
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: e.store.id } })).plan).toBe("starter");
  });

  it("step 2 done-check: a sign-up runs end to end on mocked, signed PayFast notices", async () => {
    const savedPass = process.env.PAYFAST_PASSPHRASE;
    process.env.PAYFAST_PASSPHRASE = "platform-test-pass";
    try {
      const valid = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));
      const u = await makeUser("itn", { name: "Lerato Mokoena" });
      const d = await startDraft(u.id, getPlan("middle"));
      if (!d.ok) throw new Error("no draft");
      const sent = Object.fromEntries(cardForm(d.store, d.subscription, u.email)!.fields);
      // Another tab switches to Starter after the Middle form went to PayFast.
      await startDraft(u.id, getPlan("starter"), { changePlan: true });
      const pfPayment = String(7_000_000_000 + Math.floor(Math.random() * 1e9));
      const notice = (amount: string, status = "COMPLETE", pass = "platform-test-pass"): Array<[string, string]> => {
        const pairs: Array<[string, string]> = [
          ["m_payment_id", sent.m_payment_id],
          ["pf_payment_id", pfPayment],
          ["payment_status", status],
          ["item_name", sent.item_name],
          ["amount_gross", amount],
          ["custom_str1", sent.custom_str1],
          ["merchant_id", "10000100"],
          ["token", "test-token-0000-0000-000000000099"],
        ];
        const base = pairs.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%20/g, "+")}`).join("&");
        const sig = createHash("md5").update(`${base}&passphrase=${encodeURIComponent(pass).replace(/%20/g, "+")}`).digest("hex");
        return [...pairs, ["signature", sig]];
      };
      // Nothing changes on a bad signature or a charge before the card is on file.
      expect(await handleItn(notice("0.00", "COMPLETE", "wrong-pass"), { fetcher: valid })).toMatchObject({ valid: false });
      expect(await handleItn(notice("1035.00"), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });
      expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } })).cardAddedAt).toBeNull();
      // PayFast's R0 notice puts the card on for the plan its form named.
      expect(await handleItn(notice("0.00"), { fetcher: valid })).toMatchObject({ kind: "subscription", valid: true, applied: "card_added" });
      expect(await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } })).toMatchObject({
        plan: "middle",
        amountCents: 103500,
        status: "trialing",
      });
      expect(await waitForCard(d.store.id, { tries: 1, everyMs: 0 })).not.toBeNull();
      // Still hidden from shoppers until it has a name.
      expect(await loadStore(d.store.slug)).toBeNull();
      signIn(u);
      const named = await nameStore(u, { name: "Lerato Goods", address: `kgosi.shop/lerato-${SUFFIX}`, kind: "Clothes and shoes" }, "kgosi.shop");
      expect(named).toMatchObject({ ok: true });
      expect(await loadStore(`lerato-${SUFFIX}`)).not.toBeNull();
      // Day 15: the R1,035 charge is kept once; a Starter-sized charge is refused.
      expect(await handleItn(notice("575.00"), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });
      expect(await handleItn(notice("1035.00"), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
      expect(await handleItn(notice("1035.00"), { fetcher: valid })).toMatchObject({ valid: true, applied: "charge_succeeded" });
      const payments = await prisma.planPayment.findMany({ where: { storeId: d.store.id } });
      expect(payments).toHaveLength(1);
      expect(payments[0]).toMatchObject({ plan: "middle", amountCents: 103500, pfPaymentId: pfPayment });
      await prisma.planPayment.deleteMany({ where: { storeId: d.store.id } });
    } finally {
      if (savedPass === undefined) delete process.env.PAYFAST_PASSPHRASE;
      else process.env.PAYFAST_PASSPHRASE = savedPass;
    }
  });

  it("starts afresh after a plan cancelled before any card went on", async () => {
    const u = await makeUser("fresh");
    const d = await startDraft(u.id, getPlan("starter"));
    if (!d.ok) throw new Error("no draft");
    await prisma.storeSubscription.update({ where: { storeId: d.store.id }, data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "payfast" } });
    const again = await startDraft(u.id, getPlan("middle"));
    if (!again.ok) throw new Error("no draft");
    expect(again.store.id).toBe(d.store.id);
    expect(again.subscription).toMatchObject({ status: "pending_card", plan: "middle", cancelledAt: null, cancelledBy: null });
  });

  it("the plan step's own form keeps the plan, after the terms", async () => {
    const u = await makeUser("choose", { terms: false });
    signIn(u);
    expect(await outcome(() => choosePlanAction(form({ plan: "starter" })))).toBe("REDIRECT /signup/details?plan=starter");
    await acceptTerms(u.id);
    expect(await outcome(() => choosePlanAction(form({ plan: "starter" })))).toBe("REDIRECT /signup/card?plan=starter");
    expect((await findDraft(u.id))!.subscription!.plan).toBe("starter");
    expect(await outcome(() => choosePlanAction(form({ plan: "middle" })))).toBe("REDIRECT /signup/card?plan=middle");
    expect((await findDraft(u.id))!.subscription!.plan).toBe("middle");
    // Loading the card step with another plan doesn't change it.
    await html(CardStep({ searchParams: sp({ plan: "starter" }) }));
    expect((await findDraft(u.id))!.subscription!.plan).toBe("middle");
    signIn(null);
    expect(await outcome(() => choosePlanAction(form({ plan: "middle" })))).toMatch(/^REDIRECT \/signin\?next=/);
  });

  it("going back to the card step after naming a store doesn't open another draft", async () => {
    const u = await makeUser("backtrack");
    await startDraft(u.id, getPlan("starter"));
    await nameStore(u, { name: "Back", address: `bk-${SUFFIX}`, kind: "Bakery and food" }, "kgosi.shop");
    signIn(u);
    expect(await outcome(() => CardStep({ searchParams: sp({ plan: "starter" }) }))).toBe("REDIRECT /signup?plan=starter");
    expect(await findDraft(u.id)).toBeNull();
    expect(await prisma.storeMember.count({ where: { userId: u.id } })).toBe(1);
  });

  it("the card step's back link goes to the plan", async () => {
    const u = await makeUser("backlink");
    signIn(u);
    expect(await html(CardStep({ searchParams: sp({ plan: "middle" }) }))).toContain('href="/signup?plan=middle"');
  });

  it("an owner whose card is on can find the unnamed store and cancel before the first charge", async () => {
    // Cancelling asks PayFast to stop the subscription. Never reach the real
    // PayFast from a test: a slow answer there timed this test out on CI.
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
    onTestFinished(() => fetchSpy.mockRestore());
    const u = await makeUser("cancel");
    const d = await startDraft(u.id, getPlan("middle"));
    if (!d.ok) throw new Error("no draft");
    signIn(u);
    // No card yet: not listed.
    expect(text(await html(DashboardPage()))).not.toContain("Not named yet");
    await cardAdded(d.store.id, "tok-cancel");
    const list = text(await html(DashboardPage()));
    // As drawn in SU-stores-p, word for word.
    const end = (await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } })).trialEndsAt!;
    expect(list).toContain(`Not named yet hourglass_top Free trial Middle plan · Free trial ends ${longDay(end)} Finish sign-up Plan and card`);
    const markup = await html(DashboardPage());
    expect(markup).toContain('<a href="/signup/store">Not named yet</a>');
    expect(markup).toMatch(/<a class="[^"]*btn[^"]*" href="\/signup\/store">Finish sign-up<\/a>/);
    expect(markup).toMatch(new RegExp(`<a href="/dashboard/${d.store.slug}/billing" class="[^"]*">Plan and card</a>`));
    expect((await listViewerStores(u)).map((s) => s.store.id)).toContain(d.store.id);
    // Its plan page opens, and cancelling works.
    expect(text(await html(BillingPage({ params: Promise.resolve({ slug: d.store.slug }), searchParams: sp() })))).toContain("Cancel");
    const f = form({ confirm: "on" });
    expect(await outcome(() => cancelPlanAction(d.store.slug, f))).toMatch(new RegExp(`^REDIRECT /dashboard/${d.store.slug}/billing\\?step=done`));
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: d.store.id } })).status).toBe("cancelled");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe("https://api.payfast.co.za/subscriptions/tok-cancel/cancel?testing=true");
    // Only the free trial is drawn (SU-stores-p): a cancelled one keeps the list's own badge, with no hourglass.
    const after = text(await html(DashboardPage()));
    expect(after).toContain("Not named yet Cancelled Middle plan ·");
    expect(after).not.toContain("hourglass_top");
    expect(after).not.toContain("Free trial ends");
  });

  it("waits a moment for PayFast's notice, and stops as soon as it lands", async () => {
    const u = await makeUser("wait");
    const d = await startDraft(u.id, getPlan("starter"));
    if (!d.ok) throw new Error("no draft");
    const started = Date.now();
    expect((await waitForCard(d.store.id, { tries: 2, everyMs: 10 }))!.cardAddedAt).toBeNull();
    setTimeout(() => void cardAdded(d.store.id, "tok-wait"), 50);
    const sub = await waitForCard(d.store.id, { tries: 50, everyMs: 20 });
    expect(sub!.cardAddedAt).not.toBeNull();
    expect(Date.now() - started).toBeLessThan(900);
    expect(await waitForCard("no-such-store", { tries: 3, everyMs: 1 })).toBeNull();
  });

  it("refuses a second tab naming the store, and an address taken at the same moment", async () => {
    const u = await makeUser("twotabs");
    const d = await startDraft(u.id, getPlan("starter"));
    if (!d.ok) throw new Error("no draft");
    // The other tab named it between the lookup and the update.
    const orig = prisma.store.updateMany.bind(prisma.store);
    (prisma.store as unknown as { updateMany: unknown }).updateMany = async () => ({ count: 0 });
    try {
      expect(await nameStore(u, { name: "Two", address: `tt-${SUFFIX}`, kind: "Bakery and food" }, "kgosi.shop")).toMatchObject({
        ok: false,
        message: "Your sign-up has moved on. Start again from the plan.",
      });
      (prisma.store as unknown as { updateMany: unknown }).updateMany = async () => {
        const { Prisma } = await import("@prisma/client");
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
      };
      const raced = await nameStore(u, { name: "Two", address: `tt-${SUFFIX}`, kind: "Bakery and food" }, "kgosi.shop");
      expect(raced.ok ? "" : raced.errors?.address).toMatch(/^Another store already uses this address\. Try kgosi\.shop\/tt-/);
      (prisma.store as unknown as { updateMany: unknown }).updateMany = async () => {
        throw new Error("db down");
      };
      await expect(nameStore(u, { name: "Two", address: `tt-${SUFFIX}`, kind: "Bakery and food" }, "kgosi.shop")).rejects.toThrow("db down");
    } finally {
      (prisma.store as unknown as { updateMany: unknown }).updateMany = orig;
    }
  });
});
