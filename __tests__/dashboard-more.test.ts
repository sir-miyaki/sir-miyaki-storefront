// More owner-dashboard checks: every server action's paths, the plan and
// billing rules in lib/billing, and the edge cases of the lib/dashboard
// helpers (races, retries, validation). Runs against the shared test DB;
// every row made here carries a random suffix and is removed in afterAll.
import { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };

vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { prisma } from "@/lib/db";
import type { Viewer } from "@/lib/platform";
import { REFUND_DAYS, TRIAL_DAYS } from "@/lib/plans";
import type { Fetcher } from "@/lib/payfast";
import {
  cancelPlan,
  cardAdded,
  cardForm,
  chargeSucceeded,
  awaitingCard,
  formatDay,
  newSubscriptionData,
  REMINDER_DAYS_BEFORE,
  openUntil,
  restartTrialIfStale,
  sastDate,
  shownTrialEnd,
  storeTakesOrders,
  trialEndsAt,
  trialTerms,
  TRIAL_GRACE_DAYS,
} from "@/lib/billing";
import { getOrder, listOrders, orderBadge, storeCounts } from "@/lib/dashboard/orders";
import { createProduct, parseProduct, uniqueProductSlug, updateProduct } from "@/lib/dashboard/products";
import { parseSettings, payoutSummary, settingsView, updateSettings } from "@/lib/dashboard/settings";
import { createStore, listViewerStores, openPlans, subscriptionBadge } from "@/lib/dashboard/stores";
import {
  cancelPlanAction,
  createStoreAction,
  deleteProductAction,
  fulfilOrderAction,
  saveProductAction,
  saveSettingsAction,
  setProductActiveAction,
} from "@/app/dashboard/actions";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const DAY = 86_400_000;
const userIds: string[] = [];
const storeIds: string[] = [];

// PayFast env vars some tests switch on; restored after every test.
const ENV_KEYS = ["PAYFAST_MODE", "PAYFAST_MERCHANT_ID", "PAYFAST_MERCHANT_KEY", "PAYFAST_PASSPHRASE", "PAYFAST_TRIAL_MODE"];
const savedEnv: Record<string, string | undefined> = {};
for (const k of ENV_KEYS) savedEnv[k] = process.env[k];

function payfastOn(mode = "sandbox") {
  process.env.PAYFAST_MODE = mode;
  process.env.PAYFAST_MERCHANT_ID = "10000100";
  process.env.PAYFAST_MERCHANT_KEY = "46f0cd694581a";
}

async function makeUser(tag: string, role = "member"): Promise<Viewer> {
  const id = `dmo-${tag}-${SUFFIX}`;
  const email = `dmo-${tag}-${SUFFIX}@example.test`;
  await prisma.user.create({ data: { id, email, name: `Dmo ${tag}`, role } });
  userIds.push(id);
  return { id, email, name: `Dmo ${tag}`, role: role === "kgosi_admin" ? "kgosi_admin" : "member" };
}

function signIn(v: Viewer | null) {
  session.current = v ? { user: { id: v.id, email: v.email, name: v.name, role: v.role } } : null;
}

const slug = (tag: string) => `dmo-${tag}-${SUFFIX}`;

/** A store owned by `owner`, with a plan row unless sub is null. */
async function makeStore(
  tag: string,
  owner: Viewer,
  sub: null | Partial<{ plan: string; status: string; amountCents: number; trialEndsAt: Date | null; cardAddedAt: Date | null; payfastToken: string | null; complimentary: boolean }> = {},
) {
  const store = await prisma.store.create({
    data: {
      slug: slug(tag),
      name: `Dmo ${tag}`,
      members: { create: { userId: owner.id, role: "owner" } },
      subscription: sub
        ? {
            create: {
              plan: sub.plan ?? "starter",
              status: sub.status ?? "pending_card",
              amountCents: sub.amountCents ?? 57500,
              trialEndsAt: sub.trialEndsAt === undefined ? new Date(Date.now() + TRIAL_DAYS * DAY) : sub.trialEndsAt,
              cardAddedAt: sub.cardAddedAt ?? null,
              payfastToken: sub.payfastToken ?? null,
              complimentary: sub.complimentary ?? false,
            },
          }
        : undefined,
    },
    include: { subscription: true },
  });
  storeIds.push(store.id);
  return store;
}

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

function formOf(values: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

/** Swaps one method on a Prisma client or delegate for the duration of fn. */
async function withPatched<T>(obj: object, key: string, impl: (...args: never[]) => unknown, fn: () => Promise<T>): Promise<T> {
  const target = obj as Record<string, unknown>;
  const orig = target[key];
  target[key] = impl;
  try {
    return await fn();
  } finally {
    target[key] = orig;
  }
}

const p2002 = () => new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });

let owner: Viewer;
let other: Viewer;

beforeAll(async () => {
  owner = await makeUser("owner");
  other = await makeUser("other");
});

beforeEach(() => signIn(null));

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

afterAll(async () => {
  // Stores the actions created are found by slug too.
  const extra = await prisma.store.findMany({ where: { slug: { startsWith: "dmo-", endsWith: SUFFIX } }, select: { id: true } });
  const ids = [...new Set([...storeIds, ...extra.map((s) => s.id)])];
  // Children first: emails, order lines, orders, products, plans, members, then stores and users.
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.storeOrderLine.deleteMany({ where: { order: { storeId: { in: ids } } } });
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.storeProduct.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.storeSubscription.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.storeMember.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.store.deleteMany({ where: { id: { in: ids } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

// ------------------------------------------------------------- actions --

describe("createStoreAction", () => {
  it("sends a signed-out visitor to sign in", async () => {
    expect(await nextError(createStoreAction({}, formOf({})))).toMatch(/\/signin\?next=%2Fdashboard%2Fnew/);
  });

  it("hands back what is wrong, keeping what was typed", async () => {
    const maker = await makeUser("maker");
    signIn(maker);
    const res = await createStoreAction({}, formOf({ name: "", slug: "Bad Slug", kind: "Crafts", plan: "starter" }));
    expect(res.ok).toBe(false);
    expect(Object.keys(res.errors ?? {}).sort()).toEqual(["name", "slug"]);
    expect(res.values?.slug).toBe("Bad Slug");
  });

  it("opens the store and goes to the card step", async () => {
    const maker = await makeUser("maker2");
    signIn(maker);
    const form = formOf({ name: "Made here", slug: slug("made"), kind: "Food", plan: "middle" });
    expect(await nextError(createStoreAction({}, form))).toMatch(new RegExp(`REDIRECT.*/dashboard/${slug("made")}/billing;`));
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: slug("made") }, include: { subscription: true, members: true } });
    expect(store.subscription?.plan).toBe("middle");
    expect(store.members.map((m) => [m.userId, m.role])).toEqual([[maker.id, "owner"]]);
  });
});

describe("product actions", () => {
  let storeSlug: string;
  let productId: string;

  beforeAll(async () => {
    const store = await makeStore("prod", owner);
    storeSlug = store.slug;
    productId = (await prisma.storeProduct.create({ data: { storeId: store.id, slug: "mug", name: "Mug", priceCents: 5000 } })).id;
  });

  it("hands bad input back without saving", async () => {
    signIn(owner);
    const res = await saveProductAction(storeSlug, null, {}, formOf({ name: "", price: "0.5" }));
    expect(res.ok).toBe(false);
    expect(res.errors).toMatchObject({ name: expect.any(String), price: expect.any(String) });
  });

  it("saves changes to an existing product", async () => {
    signIn(owner);
    const form = formOf({ name: "Big mug", price: "75", stock: "3", active: "on" });
    expect(await nextError(saveProductAction(storeSlug, productId, {}, form))).toMatch(new RegExp(`/dashboard/${storeSlug}/products\\?saved=1`));
    expect(await prisma.storeProduct.findUniqueOrThrow({ where: { id: productId } })).toMatchObject({ name: "Big mug", priceCents: 7500, stock: 3 });
  });

  it("hides and shows a product, then opens it again", async () => {
    signIn(owner);
    expect(await nextError(setProductActiveAction(storeSlug, productId, false))).toMatch(new RegExp(`/products/${productId};`));
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productId } })).active).toBe(false);
    await nextError(setProductActiveAction(storeSlug, productId, true));
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productId } })).active).toBe(true);
  });

  it("treats a junk slug or id as nothing", async () => {
    signIn(owner);
    // A slug that isn't one is cleaned to "-", which no store has.
    expect(await nextError(setProductActiveAction("Not A Slug!", productId, false))).toMatch(/404/);
    // A junk id is cleaned to "-": nothing changes, it just redirects.
    expect(await nextError(setProductActiveAction(storeSlug, "id with spaces", false))).toMatch(/\/products\/-;/);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productId } })).active).toBe(true);
  });

  it("asks to confirm a delete, then deletes", async () => {
    signIn(owner);
    expect(await nextError(deleteProductAction(storeSlug, productId, new FormData()))).toMatch(/\?delete=confirm/);
    expect(await prisma.storeProduct.findUnique({ where: { id: productId } })).not.toBeNull();
    expect(await nextError(deleteProductAction(storeSlug, productId, formOf({ confirm: "on" })))).toMatch(/\/products\?deleted=1/);
    expect(await prisma.storeProduct.findUnique({ where: { id: productId } })).toBeNull();
  });

  it("keeps other people out", async () => {
    signIn(other);
    expect(await nextError(deleteProductAction(storeSlug, "x", formOf({ confirm: "on" })))).toMatch(/404/);
    signIn(null);
    expect(await nextError(setProductActiveAction(storeSlug, "x", true))).toMatch(/REDIRECT/);
  });
});

describe("fulfilOrderAction", () => {
  it("fulfils a paid order and refuses anything else", async () => {
    const store = await makeStore("ful", owner);
    const base = { storeId: store.id, email: "a@example.test", name: "A", subtotalCents: 100, totalCents: 100 };
    const paid = `KG-FP${SUFFIX}`.toUpperCase();
    const wait = `KG-FW${SUFFIX}`.toUpperCase();
    await prisma.storeOrder.createMany({ data: [{ ...base, reference: paid, status: "paid" }, { ...base, reference: wait }] });
    signIn(owner);
    expect(await nextError(fulfilOrderAction(store.slug, paid))).toMatch(new RegExp(`/orders/${paid}\\?fulfilled=1`));
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { reference: paid } })).status).toBe("fulfilled");
    expect(await nextError(fulfilOrderAction(store.slug, wait))).toMatch(/\?fulfil=refused/);
    expect(await nextError(fulfilOrderAction(store.slug, "bad ref!"))).toMatch(/\/orders\/-\?fulfil=refused/);
  });
});

describe("saveSettingsAction", () => {
  const good = {
    name: "Dmo settings",
    kind: "Home",
    colorPrimary: "#1F4D3A",
    colorAccent: "#B8954F",
    colorBackground: "#F3EEE4",
    fontPairing: "classic",
    payfastPassphrase: "do not echo",
  };

  it("hands errors back without echoing the passphrase, then saves", async () => {
    const store = await makeStore("set", owner);
    signIn(owner);
    const bad = await saveSettingsAction(store.slug, {}, formOf({ ...good, name: "" }));
    expect(bad.ok).toBe(false);
    expect(bad.errors?.name).toBeTruthy();
    expect(bad.values).not.toHaveProperty("payfastPassphrase");
    const ok = await saveSettingsAction(store.slug, {}, formOf(good));
    expect(ok).toEqual({ ok: true, message: "Settings saved." });
    const row = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(row.name).toBe("Dmo settings");
    expect(row.payfastPassphrase).toBeTruthy();
    expect(row.payfastPassphrase).not.toContain("do not echo");
  });
});

describe("cancelPlanAction", () => {
  it("cancels a plan with no PayFast subscription (pf=1)", async () => {
    const store = await makeStore("can-plain", owner);
    signIn(owner);
    expect(await nextError(cancelPlanAction(store.slug, formOf({ confirm: "on" })))).toMatch(/cancelled=1&pf=1/);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } })).status).toBe("cancelled");
  });

  it("flags pf=0 when PayFast doesn't confirm the cancel", async () => {
    payfastOn();
    const fetchStub = vi.fn<Fetcher>(async () => ({ ok: false, text: async () => "" }));
    vi.stubGlobal("fetch", fetchStub);
    const store = await makeStore("can-pf", owner, { status: "trialing", cardAddedAt: new Date(), payfastToken: "fake-pf-token" });
    signIn(owner);
    expect(await nextError(cancelPlanAction(store.slug, formOf({ confirm: "on" })))).toMatch(/cancelled=1&pf=0/);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(String(fetchStub.mock.calls[0][0])).toContain("/subscriptions/fake-pf-token/cancel?testing=true");
  });

  it("says it failed when the store has no plan", async () => {
    const store = await makeStore("can-none", owner, null);
    signIn(owner);
    expect(await nextError(cancelPlanAction(store.slug, formOf({ confirm: "on" })))).toMatch(/\?cancel=failed/);
  });
});

// ------------------------------------------------------------- billing --

describe("billing rules", () => {
  const sub = (over: Record<string, unknown> = {}) =>
    ({
      id: "s",
      storeId: "x",
      plan: "starter",
      status: "trialing",
      amountCents: 57500,
      trialEndsAt: new Date(Date.now() + 5 * DAY),
      cardAddedAt: null,
      payfastToken: null,
      cancelledAt: null,
      cancelledBy: null,
      complimentary: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...over,
    }) as Parameters<typeof storeTakesOrders>[1] & object;

  it("counts the trial from creation when no end date is stored", () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    expect(trialEndsAt({ trialEndsAt: null, createdAt }).toISOString()).toBe("2026-01-15T00:00:00.000Z");
    const set = new Date("2026-03-03T10:00:00Z");
    expect(trialEndsAt({ trialEndsAt: set, createdAt })).toBe(set);
  });

  it("gives PayFast's billing date in South African time", () => {
    expect(sastDate(new Date("2026-12-12T21:59:00Z"))).toBe("2026-12-12");
    expect(sastDate(new Date("2026-12-12T22:00:00Z"))).toBe("2026-12-13");
    expect(formatDay(new Date("2026-12-12T22:30:00Z"))).toBe("13 December 2026");
  });

  it("only takes orders while the store is open and its plan is live", () => {
    const open = { status: "open" };
    const now = new Date();
    expect(storeTakesOrders({ status: "on_hold" }, sub({ status: "active" }))).toBe(false);
    expect(storeTakesOrders(open, null)).toBe(false);
    expect(storeTakesOrders(open, sub({ status: "pending_card", complimentary: true }))).toBe(true);
    expect(storeTakesOrders(open, sub({ status: "active" }))).toBe(true);
    expect(storeTakesOrders(open, sub({ status: "pending_card" }))).toBe(false);
    // A trial whose charge hasn't come through gets a few days' grace.
    const ended = (days: number) => new Date(now.getTime() - days * DAY);
    expect(storeTakesOrders(open, sub({ status: "trialing", trialEndsAt: ended(TRIAL_GRACE_DAYS - 1) }), now)).toBe(true);
    expect(storeTakesOrders(open, sub({ status: "trialing", trialEndsAt: ended(TRIAL_GRACE_DAYS + 1) }), now)).toBe(false);
    // A cancelled plan with a card on file stays open until its trial ends.
    const carded = new Date(now.getTime() - 3 * DAY);
    expect(storeTakesOrders(open, sub({ status: "cancelled", cardAddedAt: carded, trialEndsAt: new Date(now.getTime() + DAY) }), now)).toBe(true);
    expect(storeTakesOrders(open, sub({ status: "cancelled", cardAddedAt: carded, trialEndsAt: ended(1) }), now)).toBe(false);
    // One that never had a card never opens, so cancelling can't buy a free trial.
    expect(storeTakesOrders(open, sub({ status: "cancelled", trialEndsAt: new Date(now.getTime() + 13 * DAY) }), now)).toBe(false);
  });

  it("shows a plan waiting for its card a full trial from today, and others as stored", () => {
    const now = new Date("2026-12-12T08:00:00Z");
    const full = new Date(now.getTime() + TRIAL_DAYS * DAY);
    const old = new Date(now.getTime() - 2 * DAY);
    const later = new Date(full.getTime() + DAY);
    expect(shownTrialEnd(sub({ status: "pending_card", trialEndsAt: old }), now)).toEqual(full);
    expect(shownTrialEnd(sub({ status: "pending_card", trialEndsAt: later }), now)).toEqual(later);
    expect(shownTrialEnd(sub({ status: "trialing", cardAddedAt: now, trialEndsAt: old }), now)).toEqual(old);
    expect(shownTrialEnd(sub({ status: "pending_card", complimentary: true, trialEndsAt: old }), now)).toEqual(old);
    expect(awaitingCard(sub({ status: "pending_card" }))).toBe(true);
    expect(awaitingCard(sub({ status: "pending_card", cardAddedAt: now }))).toBe(false);
  });

  it("spells out the trial terms, with the reminder a week before the charge", () => {
    const end = new Date("2027-01-20T10:00:00Z");
    const lines = trialTerms({ plan: "middle", amountCents: 103500, trialEndsAt: end, createdAt: new Date() });
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe(`Your ${TRIAL_DAYS}-day free trial ends on 20 January 2027. Kgosi takes no cut of your sales, during the trial or after it.`);
    expect(lines[1]).toContain("charged R1,035 for the Middle plan on 20 January 2027");
    expect(lines[2]).toBe(`We'll email you a reminder with a cancel link on 13 January 2027.`);
    expect(lines[3]).toContain(`within ${REFUND_DAYS} days`);
    expect(REMINDER_DAYS_BEFORE).toBe(7);
  });

  it("starts a new store's plan waiting for a card", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(newSubscriptionData("middle", now)).toEqual({
      plan: "middle",
      status: "pending_card",
      amountCents: 103500,
      trialEndsAt: new Date("2026-12-15T00:00:00Z"),
    });
    // Unknown plans fall back to Starter.
    expect(newSubscriptionData("gold", now).plan).toBe("starter");
  });
});

describe("cardForm", () => {
  const store = { id: "store1", slug: "my-shop", name: "My shop" };
  const s = {
    id: "s",
    storeId: "store1",
    plan: "starter",
    status: "pending_card",
    amountCents: 57500,
    trialEndsAt: new Date("2027-01-20T10:00:00Z"),
    cardAddedAt: null,
    payfastToken: null,
    cancelledAt: null,
    cancelledBy: null,
    complimentary: false,
    paidUntil: null,
    planEndHeldAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("is null while PayFast is off or has no account", () => {
    delete process.env.PAYFAST_MODE;
    expect(cardForm(store, s, "a@example.test")).toBeNull();
    process.env.PAYFAST_MODE = "sandbox";
    delete process.env.PAYFAST_MERCHANT_ID;
    expect(cardForm(store, s, "a@example.test")).toBeNull();
  });

  it("sets up a subscription charged from the day the trial ends", () => {
    payfastOn("live");
    const form = cardForm(store, s, "a@example.test")!;
    expect(form.action).toBe("https://www.payfast.co.za/eng/process");
    const f = Object.fromEntries(form.fields);
    expect(f).toMatchObject({
      amount: "0.00",
      subscription_type: "1",
      billing_date: "2027-01-20",
      recurring_amount: "575.00",
      frequency: "3",
      cycles: "0",
      m_payment_id: "s_store1",
      email_address: "a@example.test",
      item_name: "Kgosi Starter plan for My shop",
      item_description: "Free trial, then R575 a month",
    });
    expect(f.cancel_url).toMatch(/\/dashboard\/my-shop\/billing\?card=cancelled$/);
  });

  it("asks only for a card token in tokenization mode", () => {
    payfastOn();
    process.env.PAYFAST_TRIAL_MODE = "tokenization";
    const f = Object.fromEntries(cardForm(store, s, "a@example.test")!.fields);
    expect(f.subscription_type).toBe("2");
    expect(f).not.toHaveProperty("billing_date");
    expect(f).not.toHaveProperty("recurring_amount");
  });
});

describe("cardAdded", () => {
  it("does nothing for an unknown store or a card already on file", async () => {
    await cardAdded(`missing-${SUFFIX}`, "tok");
    const store = await makeStore("ca-done", owner, { status: "trialing", cardAddedAt: new Date("2026-01-01") });
    await cardAdded(store.id, "other-token");
    const row = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(row.payfastToken).toBeNull();
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id } })).toBe(0);
  });

  it("starts the trial and queues the terms and the reminder for each owner", async () => {
    const coOwner = await makeUser("co");
    const end = new Date(Date.now() + 14 * DAY);
    const store = await makeStore("ca-new", owner, { trialEndsAt: end });
    await prisma.storeMember.create({ data: { storeId: store.id, userId: coOwner.id, role: "owner" } });
    await cardAdded(store.id, "tok-new-1");
    const row = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(row).toMatchObject({ status: "trialing", payfastToken: "tok-new-1" });
    expect(row.cardAddedAt).toBeInstanceOf(Date);

    const mails = await prisma.emailOutbox.findMany({ where: { storeId: store.id }, orderBy: [{ to: "asc" }, { kind: "asc" }] });
    expect(mails.map((m) => [m.to, m.kind])).toEqual(
      [
        [coOwner.email, "trial_reminder"],
        [coOwner.email, "trial_terms"],
        [owner.email, "trial_reminder"],
        [owner.email, "trial_terms"],
      ].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
    );
    const terms = mails.find((m) => m.kind === "trial_terms")!;
    expect(terms.subject).toBe(`Your Kgosi free trial for ${store.name}`);
    expect(terms.body).toContain(`Cancel here: `);
    expect(terms.body).toContain(`/dashboard/${store.slug}/billing`);
    const reminder = mails.find((m) => m.kind === "trial_reminder")!;
    expect(reminder.subject).toBe(`Your Kgosi trial ends on ${formatDay(end)}`);
    expect(Math.abs(reminder.sendAfter.getTime() - (end.getTime() - REMINDER_DAYS_BEFORE * DAY))).toBeLessThan(1000);
  });

  it("sends a short trial's reminder straight away rather than in the past", async () => {
    const store = await makeStore("ca-short", owner, { trialEndsAt: new Date(Date.now() + 2 * DAY) });
    const before = Date.now();
    await cardAdded(store.id, null);
    const reminder = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: store.id, kind: "trial_reminder" } });
    expect(reminder.sendAfter.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it("keeps a plan cancelled before the card arrived cancelled, and stops PayFast", async () => {
    payfastOn();
    const store = await makeStore("ca-cancel", owner, { status: "cancelled" });
    const fetcher = vi.fn<Fetcher>(async () => ({ ok: true, text: async () => "" }));
    await cardAdded(store.id, "tok-cancel-1", fetcher);
    const row = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(row).toMatchObject({ status: "cancelled", payfastToken: "tok-cancel-1" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id } })).toBe(0);
  });

  it("logs for a hand cancel when PayFast can't be stopped", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // No token at all.
      const a = await makeStore("ca-notok", owner, { status: "cancelled" });
      await cardAdded(a.id, null);
      // PayFast refuses.
      payfastOn();
      const b = await makeStore("ca-refuse", owner, { status: "cancelled" });
      await cardAdded(b.id, "tok-refuse-1", async () => ({ ok: false, text: async () => "" }));
      // A token PayFast would never issue is not even sent.
      const c = await makeStore("ca-badtok", owner, { status: "cancelled" });
      const never = vi.fn<Fetcher>(async () => ({ ok: true, text: async () => "" }));
      await cardAdded(c.id, "short", never);
      expect(never).not.toHaveBeenCalled();
      const logged = err.mock.calls.map((c) => String(c[0]));
      for (const id of [a.id, b.id, c.id]) expect(logged.some((l) => l.includes(id))).toBe(true);
    } finally {
      err.mockRestore();
    }
  });

  it("does nothing if the plan changed under it", async () => {
    const store = await makeStore("ca-race", owner);
    // Both conditional updates find nothing, as if another request got there first.
    await withPatched(prisma.storeSubscription, "updateMany", async () => ({ count: 0 }), () => cardAdded(store.id, "tok-race-1"));
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } })).cardAddedAt).toBeNull();
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id } })).toBe(0);
  });
});

describe("restartTrialIfStale", () => {
  const now = new Date("2026-12-12T08:00:00Z");
  const full = new Date(now.getTime() + TRIAL_DAYS * DAY);
  const stored = async (storeId: string) => (await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } })).trialEndsAt;

  it("gives a plan still waiting for its card a full trial from today", async () => {
    // Made 20 days ago: the stored end is already in the past.
    const late = await makeStore("rt-late", owner, { trialEndsAt: new Date(now.getTime() - 6 * DAY) });
    const out = await restartTrialIfStale(late.subscription!, now);
    expect(out.trialEndsAt).toEqual(full);
    expect(await stored(late.id)).toEqual(full);
    // The terms and PayFast's first billing date follow the new end.
    expect(trialTerms(out)[0]).toContain(`ends on ${formatDay(full)}`);
    payfastOn();
    expect(Object.fromEntries(cardForm(late, out, "a@example.test")!.fields).billing_date).toBe(sastDate(full));

    // A few days late, and one with no stored end at all, are moved too.
    const shorter = await makeStore("rt-short", owner, { trialEndsAt: new Date(now.getTime() + 9 * DAY) });
    expect((await restartTrialIfStale(shorter.subscription!, now)).trialEndsAt).toEqual(full);
    const blank = await makeStore("rt-null", owner, { trialEndsAt: null });
    expect((await restartTrialIfStale(blank.subscription!, now)).trialEndsAt).toEqual(full);
    expect(await stored(blank.id)).toEqual(full);
  });

  it("leaves a fresh, carded, cancelled or complimentary plan alone", async () => {
    const later = new Date(full.getTime() + 60_000);
    const cases = [
      await makeStore("rt-fresh", owner, { trialEndsAt: later }),
      await makeStore("rt-same", owner, { trialEndsAt: full }),
      await makeStore("rt-card", owner, { status: "pending_card", cardAddedAt: new Date(now.getTime() - 5 * DAY), trialEndsAt: new Date(now.getTime() + DAY) }),
      await makeStore("rt-trial", owner, { status: "trialing", cardAddedAt: new Date(now.getTime() - 5 * DAY), trialEndsAt: new Date(now.getTime() + DAY) }),
      await makeStore("rt-cancel", owner, { status: "cancelled", trialEndsAt: new Date(now.getTime() - DAY) }),
      await makeStore("rt-comp", owner, { complimentary: true, trialEndsAt: new Date(now.getTime() - DAY) }),
    ];
    for (const store of cases) {
      const before = store.subscription!;
      expect(await restartTrialIfStale(before, now), store.slug).toBe(before);
      expect(await stored(store.id), store.slug).toEqual(before.trialEndsAt);
    }
  });

  it("doesn't move the date again later the same day", async () => {
    // Moved this morning; reloaded in the evening (still the same day in SAST).
    const store = await makeStore("rt-day", owner, { trialEndsAt: full });
    const evening = new Date(now.getTime() + 10 * 3_600_000);
    const out = await restartTrialIfStale(store.subscription!, evening);
    expect(out).toBe(store.subscription);
    expect(await stored(store.id)).toEqual(full);
    // The next day it does move, by a day.
    const tomorrow = new Date(now.getTime() + DAY);
    expect((await restartTrialIfStale(store.subscription!, tomorrow)).trialEndsAt).toEqual(new Date(full.getTime() + DAY));
  });

  it("counts days in South African time, not UTC", async () => {
    // 23:30 SAST on 12 Dec, then 00:30 SAST on 13 Dec: same UTC day, new SAST day.
    const lateNight = new Date("2026-12-12T21:30:00Z");
    const afterMidnight = new Date("2026-12-12T22:30:00Z");
    const store = await makeStore("rt-sast", owner, { trialEndsAt: new Date(lateNight.getTime() + TRIAL_DAYS * DAY) });
    const out = await restartTrialIfStale(store.subscription!, afterMidnight);
    expect(out.trialEndsAt).toEqual(new Date(afterMidnight.getTime() + TRIAL_DAYS * DAY));
    // And 00:30 to 23:30 SAST on the same SAST day is spread over two UTC days, but doesn't move.
    const early = new Date("2026-12-12T22:30:00Z");
    const late = new Date("2026-12-13T21:30:00Z");
    const same = await makeStore("rt-sast2", owner, { trialEndsAt: new Date(early.getTime() + TRIAL_DAYS * DAY) });
    expect(await restartTrialIfStale(same.subscription!, late)).toBe(same.subscription);
  });

  it("knows until when a cancelled plan's store stays open", () => {
    const now = new Date("2026-12-12T08:00:00Z");
    const ahead = new Date(now.getTime() + 3 * DAY);
    expect(openUntil({ cardAddedAt: now, trialEndsAt: ahead, createdAt: now }, now)).toEqual(ahead);
    expect(openUntil({ cardAddedAt: now, trialEndsAt: new Date(now.getTime() - DAY), createdAt: now }, now)).toBeNull();
    expect(openUntil({ cardAddedAt: null, trialEndsAt: ahead, createdAt: now }, now)).toBeNull();
  });

  it("doesn't move a plan that changed since it was read", async () => {
    // Read while waiting for its card, then the card went on file.
    const store = await makeStore("rt-race", owner, { trialEndsAt: new Date(now.getTime() - DAY) });
    const cardedAt = new Date(now.getTime() - 60_000);
    await prisma.storeSubscription.update({ where: { storeId: store.id }, data: { status: "trialing", cardAddedAt: cardedAt } });
    const out = await restartTrialIfStale(store.subscription!, now);
    expect(out).toMatchObject({ status: "trialing", cardAddedAt: cardedAt, trialEndsAt: store.subscription!.trialEndsAt });
    expect(await stored(store.id)).toEqual(store.subscription!.trialEndsAt);
    // If the row is gone altogether, the plan as read is handed back.
    await withPatched(prisma.storeSubscription, "findUnique", async () => null, async () => {
      expect(await restartTrialIfStale(store.subscription!, now)).toBe(store.subscription);
    });
  });
});

describe("chargeSucceeded and cancelPlan", () => {
  it("moves a plan to active but never revives a cancelled one", async () => {
    const live = await makeStore("ch-live", owner, { status: "trialing" });
    await chargeSucceeded(live.id);
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: live.id } })).status).toBe("active");

    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const gone = await makeStore("ch-gone", owner, { status: "cancelled" });
      await chargeSucceeded(gone.id);
      expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: gone.id } })).status).toBe("cancelled");
      expect(err.mock.calls.some((c) => String(c[0]).includes(gone.id))).toBe(true);
    } finally {
      err.mockRestore();
    }
  });

  it("cancels once, drops the unsent reminder and keeps sent mail", async () => {
    const store = await makeStore("cp-once", owner, { status: "trialing" });
    await prisma.emailOutbox.createMany({
      data: [
        { to: owner.email, storeId: store.id, kind: "trial_reminder", subject: "r", body: "r" },
        { to: owner.email, storeId: store.id, kind: "trial_reminder", subject: "sent", body: "r", sentAt: new Date() },
        { to: owner.email, storeId: store.id, kind: "trial_terms", subject: "t", body: "t" },
      ],
    });
    expect(await cancelPlan(store.id, owner.id)).toEqual({ ok: true, payfastCancelled: null });
    const left = await prisma.emailOutbox.findMany({ where: { storeId: store.id }, orderBy: { subject: "asc" } });
    expect(left.map((m) => m.subject)).toEqual(["sent", "t"]);
    const row = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } });
    expect(row.cancelledBy).toBe(owner.id);
    expect(row.cancelledAt).toBeInstanceOf(Date);
    // A second cancel is a no-op.
    expect(await cancelPlan(store.id, other.id)).toEqual({ ok: true, payfastCancelled: null });
    expect((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } })).cancelledBy).toBe(owner.id);
  });

  it("reports whether PayFast stopped the subscription", async () => {
    // A token but PayFast is off: can't confirm.
    delete process.env.PAYFAST_MODE;
    const off = await makeStore("cp-off", owner, { status: "trialing", payfastToken: "tok-off-1234" });
    expect(await cancelPlan(off.id, owner.id)).toEqual({ ok: true, payfastCancelled: false });
    // A token and PayFast says yes.
    payfastOn();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, text: async () => "" })));
    const on = await makeStore("cp-on", owner, { status: "active", payfastToken: "tok-on-12345" });
    expect(await cancelPlan(on.id, owner.id)).toEqual({ ok: true, payfastCancelled: true });
  });

  it("has nothing to cancel without a plan", async () => {
    const store = await makeStore("cp-none", owner, null);
    expect(await cancelPlan(store.id, owner.id)).toEqual({ ok: false, reason: "no_plan" });
  });
});

// ------------------------------------------------------ lib/dashboard --

describe("orders helpers", () => {
  it("lists a store's orders newest first and counts paid ones", async () => {
    const store = await makeStore("ord", owner);
    const base = { storeId: store.id, email: "a@example.test", name: "A", subtotalCents: 100, totalCents: 100 };
    const r = (t: string) => `KG-O${t}${SUFFIX}`.toUpperCase();
    await prisma.storeOrder.create({ data: { ...base, reference: r("1"), status: "paid", createdAt: new Date(Date.now() - 2 * DAY) } });
    await prisma.storeOrder.create({ data: { ...base, reference: r("2"), status: "fulfilled", createdAt: new Date(Date.now() - DAY) } });
    await prisma.storeOrder.create({ data: { ...base, reference: r("3"), status: "failed" } });
    expect((await listOrders(store.id)).map((o) => o.reference)).toEqual([r("3"), r("2"), r("1")]);
    expect(await storeCounts(store.id)).toEqual({ products: 0, activeProducts: 0, paidOrders: 2 });
    expect((await getOrder(store.id, r("2")))?.lines).toEqual([]);
    expect(await getOrder(store.id, "")).toBeNull();
  });

  it("labels every order status", () => {
    expect(orderBadge("pending_payment")).toEqual({ label: "Waiting for payment", tone: "muted" });
    expect(orderBadge("paid")).toEqual({ label: "Paid", tone: "warn" });
    expect(orderBadge("fulfilled")).toEqual({ label: "Fulfilled", tone: "ok" });
    expect(orderBadge("failed")).toEqual({ label: "Payment failed", tone: "danger" });
    expect(orderBadge("cancelled")).toEqual({ label: "Cancelled", tone: "danger" });
    expect(orderBadge("mystery")).toEqual({ label: "mystery", tone: "muted" });
  });
});

describe("stores helpers", () => {
  it("labels every plan state", () => {
    expect(subscriptionBadge(null)).toEqual({ label: "No plan", tone: "muted" });
    expect(subscriptionBadge({ status: "active", complimentary: true })).toEqual({ label: "Covered by Kgosi", tone: "ok" });
    expect(subscriptionBadge({ status: "pending_card", complimentary: false }).label).toBe("Card needed");
    expect(subscriptionBadge({ status: "trialing", complimentary: false }).label).toBe("Free trial");
    expect(subscriptionBadge({ status: "active", complimentary: false }).label).toBe("Active");
    expect(subscriptionBadge({ status: "cancelled", complimentary: false })).toEqual({ label: "Cancelled", tone: "danger" });
    expect(subscriptionBadge({ status: "paused", complimentary: false })).toEqual({ label: "paused", tone: "muted" });
  });

  it("offers only open plans", () => {
    expect(openPlans().map((p) => p.id)).toEqual(["starter", "middle"]);
  });

  it("lists staff memberships as staff", async () => {
    const helper = await makeUser("helper");
    const store = await makeStore("staffed", owner);
    await prisma.storeMember.create({ data: { storeId: store.id, userId: helper.id, role: "staff" } });
    const listed = await listViewerStores(helper);
    expect(listed).toEqual([{ role: "staff", store: { id: store.id, slug: store.slug, name: store.name, status: "open" }, subscription: expect.objectContaining({ plan: "starter" }) }]);
  });

  it("refuses a fourth store when two submits race past the first count", async () => {
    const racer = await makeUser("racer");
    for (const t of ["r1", "r2", "r3"]) await makeStore(t, racer);
    const input = { name: "Race", slug: slug("race4"), kind: "Other", plan: "starter" };
    // The first count says 0, as if the other submits hadn't landed yet; the
    // count inside the transaction sees all three.
    let first = true;
    const orig = prisma.storeMember.count.bind(prisma.storeMember);
    const res = await withPatched(prisma.storeMember, "count", ((args: never) => {
      if (first) {
        first = false;
        return Promise.resolve(0);
      }
      return orig(args);
    }) as never, () => createStore(racer, input));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/up to 3 stores/);
    expect(await prisma.store.findUnique({ where: { slug: slug("race4") } })).toBeNull();
  });

  it("reports a slug taken between the check and the insert", async () => {
    const taker = await makeUser("taker");
    await makeStore("taken", owner);
    // The early lookup misses, so the insert hits the unique index.
    const res = await withPatched(prisma.store, "findUnique", async () => null, () =>
      createStore(taker, { name: "Taken", slug: slug("taken"), kind: "Other", plan: "starter" }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors?.slug).toMatch(/taken/);
    expect(await prisma.storeMember.count({ where: { userId: taker.id } })).toBe(0);
  });

  it("passes on unexpected database errors", async () => {
    const newcomer = await makeUser("newcomer");
    const res = withPatched(prisma, "$transaction", async () => {
      throw new Error("db down");
    }, () => createStore(newcomer, { name: "Boom", slug: slug("boom"), kind: "Other", plan: "starter" }));
    await expect(res).rejects.toThrow("db down");
  });
});

describe("products helpers", () => {
  const good = { name: "Clay mug", price: "250" };

  it("checks every product field", () => {
    const errs = (raw: Record<string, string>) => {
      const r = parseProduct({ ...good, ...raw });
      return r.ok ? {} : r.errors;
    };
    expect(errs({ name: "x".repeat(121) }).name).toMatch(/under 120/);
    expect(errs({ description: "x".repeat(4001) }).description).toMatch(/4,000/);
    expect(errs({ price: "0.50" }).price).toMatch(/at least R1/);
    expect(errs({ price: "1000000.01" }).price).toMatch(/too high/);
    expect(errs({ compareAt: "abc" }).compareAt).toMatch(/like 300/);
    expect(errs({ compareAt: "1000000.01" }).compareAt).toMatch(/too high/);
    expect(errs({ price: "abc", compareAt: "5" })).not.toHaveProperty("compareAt");
    expect(errs({ stock: "1.5" }).stock).toMatch(/whole number/);
    const ok = parseProduct({ ...good, stock: "" });
    expect(ok.ok && ok.data).toMatchObject({ stock: 0, imageUrl: null, compareAtCents: null, active: false, description: "", category: "" });
  });

  it("makes a slug from the name, numbering repeats", async () => {
    const store = await makeStore("slugs", owner);
    expect(await uniqueProductSlug(store.id, "!!!")).toBe("product");
    expect(await uniqueProductSlug(store.id, "a".repeat(33) + "-b")).toBe("a".repeat(33));
    await prisma.storeProduct.create({ data: { storeId: store.id, slug: "mug", name: "Mug", priceCents: 100 } });
    expect(await uniqueProductSlug(store.id, "Mug")).toBe("mug-2");
  });

  it("falls back to a time-based slug when every number is taken", async () => {
    const taken = [{ slug: "mug" }, ...Array.from({ length: 9998 }, (_, i) => ({ slug: `mug-${i + 2}` }))];
    const s = await withPatched(prisma.storeProduct, "findMany", async () => taken, () => uniqueProductSlug("any", "Mug"));
    expect(s).toMatch(/^mug-[a-z0-9]+$/);
    expect(taken.some((t) => t.slug === s)).toBe(false);
  });

  it("puts no limit on the Pro plan", async () => {
    const res = await createProduct({ id: (await makeStore("pro", owner, { plan: "pro", amountCents: 172500 })).id, subscription: { plan: "pro" } }, good);
    expect(res.ok).toBe(true);
  });

  it("retries a slug clash, then gives up politely", async () => {
    const store = await makeStore("clash", owner);
    const ref = { id: store.id, subscription: { plan: "starter" } };
    let calls = 0;
    const res = await withPatched(prisma.storeProduct, "create", async () => {
      calls++;
      throw p2002();
    }, () => createProduct(ref, good));
    expect(calls).toBe(3);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/Something went wrong/);
    // Any other error is passed on.
    await expect(
      withPatched(prisma.storeProduct, "create", async () => {
        throw new Error("disk full");
      }, () => createProduct(ref, good)),
    ).rejects.toThrow("disk full");
  });

  it("hands back errors when an update doesn't validate", async () => {
    const store = await makeStore("upd", owner);
    const res = await updateProduct(store, "whatever", { name: "", price: "10" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors?.name).toBeTruthy();
  });
});

describe("settings helpers", () => {
  const base = {
    name: "Shop",
    kind: "Home",
    colorPrimary: "#1F4D3A",
    colorAccent: "#B8954F",
    colorBackground: "#F3EEE4",
    fontPairing: "mono",
  };
  const errs = (raw: Record<string, string>) => {
    const r = parseSettings({ ...base, ...raw }, false);
    return r.ok ? {} : r.errors;
  };

  it("checks lengths, the delivery fee and the passphrase", () => {
    expect(errs({ name: "x".repeat(81) }).name).toMatch(/under 80/);
    expect(errs({ about: "x".repeat(2001) }).about).toMatch(/2,000/);
    expect(errs({ delivery: "10000.01" }).delivery).toMatch(/too high/);
    expect(errs({ payfastPassphrase: "x".repeat(101) }).payfastPassphrase).toMatch(/up to 100/);
    expect(errs({ payfastPassphrase: "line\nbreak" }).payfastPassphrase).toMatch(/no line breaks/);
    expect(errs({ contactEmail: `${"a".repeat(200)}@example.test` }).contactEmail).toBeTruthy();
    // A Facebook page must be an https address.
    expect(errs({ facebook: "http://www.facebook.com/shop" }).facebook).toBeTruthy();
    expect(errs({ facebook: "https://www.facebook.com/shop" })).toEqual({});
  });

  it("needs both PayFast merchant fields or neither", () => {
    expect(errs({ payfastMerchantId: "123" })).toEqual({ payfastMerchantKey: expect.stringMatching(/both/) });
    expect(errs({ payfastMerchantKey: "abc" })).toEqual({ payfastMerchantId: expect.stringMatching(/both/) });
  });

  it("saves blanks as empty and shows them as empty", async () => {
    const store = await makeStore("sv", owner);
    const r = parseSettings({ ...base, delivery: "" }, false);
    expect(r.ok && r.data).toMatchObject({ deliveryCents: 0, logoUrl: null, contactEmail: null, payfastMerchantId: null });
    expect(r.ok && "payfastPassphrase" in r.data).toBe(false);
    expect((await updateSettings(store, { ...base, logoUrl: "https://img.example.test/logo.png" })).ok).toBe(true);
    const row = await prisma.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(settingsView(row)).toMatchObject({
      logoUrl: "https://img.example.test/logo.png",
      contactEmail: "",
      whatsapp: "",
      instagram: "",
      facebook: "",
      delivery: "0",
      payfastMerchantId: "",
      payfastMerchantKey: "",
      hasPassphrase: false,
      fontPairing: "mono",
    });
  });

  it("explains where checkout pays", async () => {
    const store = await makeStore("pay", owner);
    delete process.env.PAYFAST_MODE;
    expect(payoutSummary(store).source).toBe("none");
    payfastOn();
    expect(payoutSummary(store)).toMatchObject({ source: "kgosi_sandbox" });
    payfastOn("live");
    expect(payoutSummary(store).text).toMatch(/not set up yet/);
    expect(payoutSummary({ ...store, payfastMerchantId: "1", payfastMerchantKey: "k" }).source).toBe("own");
  });
});
