// Owner dashboard pages, rendered as a signed-in person would see them.
// Each page is an async server component: we await it with its params, then
// render the element tree in jsdom and check the visible text. Runs against
// the shared test DB; every row made here carries a random suffix and is
// removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };

vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { newClaimToken, storePagePath, type Viewer } from "@/lib/platform";
import { formatDay, sastDate, trialEndsAt } from "@/lib/billing";
import DashboardPage from "@/app/dashboard/page";
import NewStorePage from "@/app/dashboard/new/page";
import ClaimPage from "@/app/dashboard/claim/page";
import StoreOverview from "@/app/dashboard/[slug]/page";
import BillingPage from "@/app/dashboard/[slug]/billing/page";
import OrdersPage from "@/app/dashboard/[slug]/orders/page";
import OrderPage from "@/app/dashboard/[slug]/orders/[ref]/page";
import ProductsPage from "@/app/dashboard/[slug]/products/page";
import EditProductPage from "@/app/dashboard/[slug]/products/[id]/page";
import NewProductPage from "@/app/dashboard/[slug]/products/new/page";
import SettingsPage from "@/app/dashboard/[slug]/settings/page";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const DAY = 86_400_000;
const userIds: string[] = [];
const storeIds: string[] = [];

// PayFast env vars some tests switch on; restored after every test.
const ENV_KEYS = ["PAYFAST_MODE", "PAYFAST_MERCHANT_ID", "PAYFAST_MERCHANT_KEY", "PAYFAST_PASSPHRASE", "PAYFAST_TRIAL_MODE", "BETTER_AUTH_URL"];
const savedEnv: Record<string, string | undefined> = {};
for (const k of ENV_KEYS) savedEnv[k] = process.env[k];

async function makeUser(tag: string, role = "member"): Promise<Viewer> {
  const id = `dpg-${tag}-${SUFFIX}`;
  const email = `dpg-${tag}-${SUFFIX}@example.test`;
  await prisma.user.create({ data: { id, email, name: `Dpg ${tag}`, role } });
  userIds.push(id);
  return { id, email, name: `Dpg ${tag}`, role: role === "kgosi_admin" ? "kgosi_admin" : "member" };
}

function signIn(v: Viewer | null) {
  session.current = v ? { user: { id: v.id, email: v.email, name: v.name, role: v.role } } : null;
}

const slug = (tag: string) => `dpg-${tag}-${SUFFIX}`;

type SubData = {
  plan?: string;
  status?: string;
  amountCents?: number;
  trialEndsAt?: Date | null;
  cardAddedAt?: Date | null;
  complimentary?: boolean;
} | null;

/** A store with the given owner (and optional staff) and plan row. */
async function makeStore(tag: string, owner: Viewer, opts: { sub?: SubData; staff?: Viewer; status?: string; name?: string } = {}) {
  const sub = opts.sub === undefined ? {} : opts.sub;
  const store = await prisma.store.create({
    data: {
      slug: slug(tag),
      name: opts.name ?? `Dpg ${tag}`,
      status: opts.status ?? "open",
      members: {
        create: [{ userId: owner.id, role: "owner" }, ...(opts.staff ? [{ userId: opts.staff.id, role: "staff" }] : [])],
      },
      subscription: sub
        ? {
            create: {
              plan: sub.plan ?? "starter",
              status: sub.status ?? "pending_card",
              amountCents: sub.amountCents ?? 57500,
              trialEndsAt: sub.trialEndsAt === undefined ? new Date(Date.now() + 14 * DAY) : sub.trialEndsAt,
              cardAddedAt: sub.cardAddedAt ?? null,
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

/** Awaits a server component and renders what it returns. */
async function show(el: Promise<ReactElement>) {
  return render(await el);
}

const p = <T,>(v: T) => Promise.resolve(v);

let owner: Viewer;
let staff: Viewer;
let other: Viewer;
let admin: Viewer;
let fresh: Viewer;

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff");
  other = await makeUser("other");
  admin = await makeUser("admin", "kgosi_admin");
  fresh = await makeUser("fresh");
});

beforeEach(() => signIn(null));

afterEach(() => {
  cleanup();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

afterAll(async () => {
  // Children first: order lines, orders, products, plans, members, then stores and users.
  await prisma.storeOrderLine.deleteMany({ where: { order: { storeId: { in: storeIds } } } });
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeProduct.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeSubscription.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeMember.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.verification.deleteMany({ where: { identifier: { in: storeIds.map((id) => `store-claim:${id}`) } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("/dashboard (your stores)", () => {
  it("sends a signed-out visitor to sign in", async () => {
    expect(await nextError(DashboardPage())).toMatch(/REDIRECT.*\/signin\?next=%2Fdashboard/);
  });

  it("welcomes someone with no stores", async () => {
    signIn(fresh);
    await show(DashboardPage());
    expect(screen.getByRole("heading", { name: "Welcome to Kgosi" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create your store" })).toHaveAttribute("href", "/dashboard/new");
    // No "Create a store" header button and no CRM link for a member.
    expect(screen.queryByRole("link", { name: "Create a store" })).toBeNull();
    expect(screen.queryByText(/Kgosi team/)).toBeNull();
  });

  it("lists each store with its role, plan and trial line", async () => {
    const lister = await makeUser("lister");
    const boss = await makeUser("boss");
    const end = new Date(Date.now() + 10 * DAY);
    await makeStore("ls-trial", lister, { sub: { status: "trialing", trialEndsAt: end, plan: "middle" } });
    await makeStore("ls-cancel", lister, { sub: { status: "cancelled", trialEndsAt: end, cardAddedAt: new Date() } });
    await makeStore("ls-nocard", lister, { sub: { status: "cancelled", trialEndsAt: end } });
    await makeStore("ls-active", lister, { sub: { status: "active" } });
    await makeStore("ls-comp", boss, { sub: { status: "pending_card", complimentary: true }, staff: lister, status: "on_hold" });
    await makeStore("ls-none", boss, { sub: null, staff: lister });

    signIn(lister);
    await show(DashboardPage());
    expect(screen.getByRole("link", { name: "Create a store" })).toBeInTheDocument();

    const card = (tag: string) => screen.getByRole("link", { name: `Dpg ${tag}` }).closest("li") as HTMLElement;

    const trial = card("ls-trial");
    expect(within(trial).getByText("Free trial")).toBeInTheDocument();
    expect(within(trial).getByText("Owner · Middle plan")).toBeInTheDocument();
    expect(within(trial).getByText(`Free trial ends ${formatDay(end)}`)).toBeInTheDocument();
    expect(within(trial).getByText(`/${slug("ls-trial")}`)).toBeInTheDocument();

    const cancelled = card("ls-cancel");
    expect(within(cancelled).getByText("Cancelled")).toBeInTheDocument();
    expect(within(cancelled).getByText(`Open until ${formatDay(end)}`)).toBeInTheDocument();
    // Cancelled before any card went on: it never opened, so no date.
    const nocard = card("ls-nocard");
    expect(within(nocard).getByText("Not taking orders")).toBeInTheDocument();
    expect(within(nocard).queryByText(/Open until/)).toBeNull();

    // An active plan has no trial line.
    const active = card("ls-active");
    expect(within(active).getByText("Active")).toBeInTheDocument();
    expect(within(active).queryByText(/Free trial ends|Open until/)).toBeNull();

    // A comped store on hold where the viewer is staff.
    const comp = card("ls-comp");
    expect(within(comp).getByText("Covered by Kgosi")).toBeInTheDocument();
    expect(within(comp).getByText("Staff · Starter plan · On hold")).toBeInTheDocument();
    expect(within(comp).queryByText(/Free trial ends/)).toBeNull();

    // A store with no plan row at all.
    const none = card("ls-none");
    expect(within(none).getByText("No plan")).toBeInTheDocument();
    expect(within(none).getByText("Staff")).toBeInTheDocument();
    expect(within(none).getByRole("link", { name: "Open dashboard" })).toHaveAttribute("href", `/dashboard/${slug("ls-none")}`);
  });

  it("points the Kgosi team to the CRM", async () => {
    signIn(admin);
    await show(DashboardPage());
    expect(screen.getByText(/You're on the Kgosi team/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Kgosi CRM/ }).map((a) => a.getAttribute("href"))).toContain("/crm");
  });
});

describe("/dashboard/new", () => {
  it("sends a signed-out visitor to sign in, keeping the plan they picked", async () => {
    expect(await nextError(NewStorePage({ searchParams: p({ plan: "middle" }) }))).toMatch(
      /\/signin\?next=%2Fdashboard%2Fnew%3Fplan%3Dmiddle/,
    );
    expect(await nextError(NewStorePage({ searchParams: p({}) }))).toMatch(/\/signin\?next=%2Fdashboard%2Fnew;/);
  });

  it("pre-selects an open plan and shows the trial terms for it", async () => {
    process.env.BETTER_AUTH_URL = "https://shop.example.test";
    signIn(fresh);
    await show(NewStorePage({ searchParams: p({ plan: "middle" }) }));
    expect(screen.getByRole("heading", { name: "Create your store" })).toBeInTheDocument();
    expect((screen.getByLabelText("Plan") as HTMLSelectElement).value).toBe("middle");
    expect(screen.getByText(/From day 15 your card is charged R1,035 a month for the Middle plan/)).toBeInTheDocument();
    expect(screen.getByText(/refund within 30 days/)).toBeInTheDocument();
    expect(screen.getByText("shop.example.test/your-store")).toBeInTheDocument();
    // Pro isn't open yet, so it isn't offered.
    expect(screen.queryByRole("option", { name: /Pro/ })).toBeNull();
  });

  it("falls back to Starter and the default host when the plan or the site address is unusable", async () => {
    process.env.BETTER_AUTH_URL = "not a url";
    signIn(fresh);
    await show(NewStorePage({ searchParams: p({ plan: ["pro", "middle"] }) }));
    expect((screen.getByLabelText("Plan") as HTMLSelectElement).value).toBe("starter");
    expect(screen.getByText("kgosi.shop/your-store")).toBeInTheDocument();
  });
});

describe("/dashboard/claim", () => {
  it("sends a signed-out visitor to sign in, keeping the token", async () => {
    expect(await nextError(ClaimPage({ searchParams: p({ t: "abc.def" }) }))).toMatch(/\/signin\?next=%2Fdashboard%2Fclaim%3Ft%3Dabc.def/);
  });

  it("explains why a bad link didn't work", async () => {
    signIn(fresh);
    await show(ClaimPage({ searchParams: p({ t: ["a", "b"] }) }));
    expect(screen.getByRole("heading", { name: /couldn't hand this store over/ })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/This link doesn't work/);
    expect(screen.getByText(`You're signed in as ${fresh.email}.`)).toBeInTheDocument();
  });

  it("hands the store over and opens its dashboard", async () => {
    const claimer = await makeUser("claimer");
    const s = await prisma.store.create({ data: { slug: slug("claimed"), name: "Dpg claimed", pendingOwnerEmail: claimer.email } });
    storeIds.push(s.id);
    const token = await newClaimToken(s.id);
    signIn(claimer);
    expect(await nextError(ClaimPage({ searchParams: p({ t: token }) }))).toMatch(new RegExp(`REDIRECT.*/dashboard/${slug("claimed")};`));
    const m = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId: s.id, userId: claimer.id } } });
    expect(m?.role).toBe("owner");
  });
});

describe("/dashboard/<slug> (overview)", () => {
  it("guards the page: sign in first, 404 for outsiders and the Kgosi team", async () => {
    await makeStore("ov-guard", owner);
    const params = p({ slug: slug("ov-guard") });
    expect(await nextError(StoreOverview({ params }))).toMatch(new RegExp(`signin\\?next=%2Fdashboard%2F${slug("ov-guard")}`));
    signIn(other);
    expect(await nextError(StoreOverview({ params }))).toMatch(/404/);
    signIn(admin);
    expect(await nextError(StoreOverview({ params }))).toMatch(/404/);
    signIn(owner);
    expect(await nextError(StoreOverview({ params: p({ slug: slug("no-such-store") }) }))).toMatch(/404/);
  });

  it("sends a signed-out visitor on a deeper page back to that same page after sign-in", async () => {
    const s = slug("ov-guard");
    const next = (path: string) => new RegExp(`REDIRECT.*signin\\?next=${encodeURIComponent(path).replace(/[.?]/g, "\\$&")};`);
    expect(await nextError(OrdersPage({ params: p({ slug: s }) }))).toMatch(next(`/dashboard/${s}/orders`));
    expect(await nextError(OrderPage({ params: p({ slug: s, ref: "KG-ABC 1" }), searchParams: p({}) }))).toMatch(
      next(`/dashboard/${s}/orders/KG-ABC%201`),
    );
    expect(await nextError(ProductsPage({ params: p({ slug: s }), searchParams: p({}) }))).toMatch(next(`/dashboard/${s}/products`));
    expect(await nextError(EditProductPage({ params: p({ slug: s, id: "prod1" }), searchParams: p({}) }))).toMatch(
      next(`/dashboard/${s}/products/prod1`),
    );
    expect(await nextError(NewProductPage({ params: p({ slug: s }) }))).toMatch(next(`/dashboard/${s}/products/new`));
    expect(await nextError(SettingsPage({ params: p({ slug: s }) }))).toMatch(next(`/dashboard/${s}/settings`));
  });

  it("only keeps a page that belongs to the same store's dashboard", () => {
    expect(storePagePath("mpho")).toBe("/dashboard/mpho");
    expect(storePagePath("mpho", "/dashboard/mpho")).toBe("/dashboard/mpho");
    expect(storePagePath("mpho", "/dashboard/mpho/orders/KG-1")).toBe("/dashboard/mpho/orders/KG-1");
    for (const bad of ["/dashboard/other/orders", "/dashboard/mphox", "/crm", "/dashboard/mpho/../../crm", "//evil.example", "https://evil.example/dashboard/mpho"]) {
      expect(storePagePath("mpho", bad), bad).toBe("/dashboard/mpho");
    }
  });

  it("shows an owner in a trial the card and cancel links, counts and share tools", async () => {
    const store = await makeStore("ov-trial", owner, { staff, sub: { status: "pending_card" } });
    await prisma.storeProduct.createMany({
      data: [
        { storeId: store.id, slug: "a", name: "A", priceCents: 1000 },
        { storeId: store.id, slug: "b", name: "B", priceCents: 1000, active: false },
      ],
    });
    const base = { email: "s@example.test", name: "S", subtotalCents: 1000, totalCents: 1000, storeId: store.id };
    await prisma.storeOrder.createMany({
      data: [
        { ...base, reference: `OVP${SUFFIX}`, status: "paid" },
        { ...base, reference: `OVF${SUFFIX}`, status: "fulfilled" },
        { ...base, reference: `OVU${SUFFIX}`, status: "pending_payment" },
      ],
    });

    signIn(owner);
    await show(StoreOverview({ params: p({ slug: store.slug }) }));
    expect(screen.getByRole("heading", { level: 1, name: store.name })).toBeInTheDocument();
    expect(screen.getByText("Card needed")).toBeInTheDocument();
    expect(screen.getByText("Starter plan.")).toBeInTheDocument();
    expect(screen.getByText(`Your free trial ends on ${formatDay(trialEndsAt(store.subscription!))}.`)).toBeInTheDocument();
    expect(screen.getByText("No card on file yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add your card" })).toHaveAttribute("href", `/dashboard/${store.slug}/billing`);
    expect(screen.getByRole("link", { name: "Cancel before your trial ends" })).toBeInTheDocument();

    // 2 products (1 showing) and 2 paid-or-fulfilled orders.
    expect(screen.getByText("Products (1 showing)").previousSibling).toHaveTextContent("2");
    expect(screen.getByText("Paid orders").previousSibling).toHaveTextContent("2");

    const wa = screen.getByRole("link", { name: "Share on WhatsApp" });
    expect(wa.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(screen.getByRole("link", { name: "Share on Facebook" }).getAttribute("href")).toMatch(/facebook\.com\/sharer/);
    expect(screen.getByText(new RegExp(`/${store.slug}$`))).toBeInTheDocument();
    expect(screen.queryByText(/on hold/)).toBeNull();
  });

  it("copies the store link, and says so when copying fails", async () => {
    signIn(owner);
    await show(StoreOverview({ params: p({ slug: slug("ov-trial") }) }));
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/${slug("ov-trial")}$`)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link for Instagram" }));
    });
    expect(screen.getByRole("button", { name: /Copy failed/ })).toBeInTheDocument();
  });

  it("hides owner-only links from staff", async () => {
    signIn(staff);
    await show(StoreOverview({ params: p({ slug: slug("ov-trial") }) }));
    expect(screen.queryByRole("link", { name: "Add your card" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Cancel before your trial ends" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Billing" })).toBeNull();
  });

  it("explains a cancelled plan and a store on hold", async () => {
    const end = new Date(Date.now() + 5 * DAY);
    await makeStore("ov-cancel", owner, { status: "on_hold", sub: { status: "cancelled", trialEndsAt: end, cardAddedAt: new Date() } });
    signIn(owner);
    await show(StoreOverview({ params: p({ slug: slug("ov-cancel") }) }));
    expect(screen.getByText(/This store is on hold/)).toBeInTheDocument();
    expect(screen.getByText(`Your plan is cancelled. Your store stays open until ${formatDay(end)}.`)).toBeInTheDocument();
    expect(screen.getByText("A card is on file.")).toBeInTheDocument();
    expect(screen.queryByText(/Your free trial ends/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Add your card" })).toBeNull();
  });

  it("shows a comped plan without card talk, and a store with no plan", async () => {
    await makeStore("ov-comp", owner, { sub: { status: "pending_card", complimentary: true } });
    await makeStore("ov-none", other, { sub: null });
    signIn(owner);
    await show(StoreOverview({ params: p({ slug: slug("ov-comp") }) }));
    expect(screen.getByText("Starter plan, covered by Kgosi.")).toBeInTheDocument();
    expect(screen.queryByText(/card/i)).toBeNull();
    cleanup();
    signIn(other);
    await show(StoreOverview({ params: p({ slug: slug("ov-none") }) }));
    expect(screen.getByText("This store has no plan yet. Contact the Kgosi team.")).toBeInTheDocument();
    expect(screen.getByText("No plan")).toBeInTheDocument();
  });
});

describe("/dashboard/<slug>/billing", () => {
  const bill = (tag: string, sp: Record<string, string> = {}) => BillingPage({ params: p({ slug: slug(tag) }), searchParams: p(sp) });

  it("is owner only", async () => {
    await makeStore("bl-guard", owner, { staff });
    // Signing in comes back to the billing page, not the overview.
    expect(await nextError(bill("bl-guard"))).toMatch(new RegExp(`REDIRECT.*signin\\?next=%2Fdashboard%2F${slug("bl-guard")}%2Fbilling;`));
    signIn(staff);
    expect(await nextError(bill("bl-guard"))).toMatch(/404/);
    signIn(other);
    expect(await nextError(bill("bl-guard"))).toMatch(/404/);
    signIn(admin);
    expect(await nextError(bill("bl-guard"))).toMatch(/404/);
  });

  it("shows the trial terms before the card step, and says when card capture is off", async () => {
    delete process.env.PAYFAST_MODE;
    const store = await makeStore("bl-pending", owner, { sub: { status: "pending_card", plan: "middle", amountCents: 103500 } });
    signIn(owner);
    await show(bill("bl-pending"));
    // The trial runs a full 14 days from today, so read the end back after the page has set it.
    const end = formatDay(trialEndsAt((await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } }))));
    expect(screen.getByRole("heading", { level: 1, name: "Billing" })).toBeInTheDocument();
    expect(screen.getByText("Middle, R1,035 a month")).toBeInTheDocument();
    expect(screen.getAllByText("Card needed").length).toBe(2);
    expect(screen.getByText("Free trial ends")).toBeInTheDocument();
    expect(screen.getByText("Not added yet")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Add your card" })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`your card is charged R1,035 for the Middle plan on ${end}`))).toBeInTheDocument();
    expect(screen.getByText(/Adding a card isn't switched on/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add card with PayFast" })).toBeNull();
    // Cancel is offered as a link first, not the confirm form.
    expect(screen.getByText(`Cancel before ${end} and you won't be charged.`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cancel my plan" })).toHaveAttribute("href", `/dashboard/${store.slug}/billing?cancel=confirm`);
    expect(screen.getByRole("link", { name: "Read the refund policy" })).toHaveAttribute("href", "/refunds");
  });

  it("posts to PayFast with a R0 card form when card capture is on", async () => {
    process.env.PAYFAST_MODE = "sandbox";
    process.env.PAYFAST_MERCHANT_ID = "10000100";
    process.env.PAYFAST_MERCHANT_KEY = "46f0cd694581a";
    signIn(owner);
    const { container } = await show(bill("bl-pending"));
    const button = screen.getByRole("button", { name: "Add card with PayFast" });
    const form = button.closest("form") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe("https://sandbox.payfast.co.za/eng/process");
    const hidden = Object.fromEntries(
      Array.from(container.querySelectorAll<HTMLInputElement>("input[type=hidden]")).map((i) => [i.name, i.value]),
    );
    expect(hidden).toMatchObject({ merchant_id: "10000100", amount: "0.00", subscription_type: "1", recurring_amount: "1035.00" });
    expect(hidden.return_url).toMatch(new RegExp(`/dashboard/${slug("bl-pending")}/billing\\?card=done$`));
    expect(hidden.signature).toMatch(/^[0-9a-f]{32}$/);
  });

  it("gives an owner who comes back late a full trial: shown date, PayFast billing date and stored date agree", async () => {
    process.env.PAYFAST_MODE = "sandbox";
    process.env.PAYFAST_MERCHANT_ID = "10000100";
    process.env.PAYFAST_MERCHANT_KEY = "46f0cd694581a";
    // The store was made 20 days ago, so the date it was given has passed.
    const stale = new Date(Date.now() - 6 * DAY);
    const store = await makeStore("bl-late", owner, { sub: { status: "pending_card", trialEndsAt: stale } });
    signIn(owner);
    const before = Date.now();
    const { container } = await show(bill("bl-late"));
    const row = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: store.id } });
    const end = row.trialEndsAt!;
    expect(end.getTime()).toBeGreaterThanOrEqual(before + 14 * DAY);
    expect(end.getTime()).toBeLessThanOrEqual(Date.now() + 14 * DAY);
    expect(screen.queryByText(new RegExp(`\\b${formatDay(stale)}`))).toBeNull();
    expect(screen.getByText("Free trial ends").nextElementSibling).toHaveTextContent(formatDay(end));
    expect(screen.getByText(new RegExp(`free trial ends on ${formatDay(end)}\\.`))).toBeInTheDocument();
    const hidden = Object.fromEntries(
      Array.from(container.querySelectorAll<HTMLInputElement>("input[type=hidden]")).map((i) => [i.name, i.value]),
    );
    expect(hidden.billing_date).toBe(sastDate(end));
    expect(hidden.billing_date >= sastDate(new Date())).toBe(true);
  });

  it("shows the notices PayFast and the cancel flow send back", async () => {
    signIn(owner);
    await show(bill("bl-pending", { card: "done" }));
    expect(screen.getByText(/PayFast is confirming your card/)).toBeInTheDocument();
    cleanup();
    await show(bill("bl-pending", { card: "cancelled" }));
    expect(screen.getByText(/You left PayFast before adding a card/)).toBeInTheDocument();
    cleanup();
    await show(bill("bl-pending", { cancel: "failed" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/We couldn't cancel your plan/);
  });

  it("asks to confirm a cancel, and nags when the box wasn't ticked", async () => {
    signIn(owner);
    await show(bill("bl-pending", { cancel: "confirm" }));
    expect(screen.getByRole("checkbox", { name: "Yes, cancel my plan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel my plan" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Keep my plan" })).toHaveAttribute("href", `/dashboard/${slug("bl-pending")}/billing`);
    expect(screen.queryByText("Tick the box to confirm.")).toBeNull();
    cleanup();
    await show(bill("bl-pending", { cancel: "confirm", missing: "1" }));
    expect(screen.getByText("Tick the box to confirm.")).toBeInTheDocument();
  });

  it("shows a trial with a card on file: no card step, cancel still offered", async () => {
    await makeStore("bl-trial", owner, { sub: { status: "trialing", cardAddedAt: new Date() } });
    signIn(owner);
    await show(bill("bl-trial"));
    expect(screen.getAllByText("Free trial").length).toBeGreaterThan(0);
    expect(screen.getByText("On file")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Add your card" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Cancel your plan" })).toBeInTheDocument();
  });

  it("shows an active plan: trial ended, cancel any time", async () => {
    const end = new Date(Date.now() - 3 * DAY);
    await makeStore("bl-active", owner, { sub: { status: "active", cardAddedAt: new Date(), trialEndsAt: end } });
    signIn(owner);
    await show(bill("bl-active"));
    expect(screen.getByText("Trial ended")).toBeInTheDocument();
    expect(screen.getByText(formatDay(end))).toBeInTheDocument();
    expect(screen.getByText("You can cancel any time. Future charges stop straight away.")).toBeInTheDocument();
  });

  it("shows a cancelled plan, with a note when PayFast didn't confirm", async () => {
    const end = new Date(Date.now() + 4 * DAY);
    await makeStore("bl-cancel", owner, { sub: { status: "cancelled", cardAddedAt: new Date(), trialEndsAt: end } });
    signIn(owner);
    await show(bill("bl-cancel", { cancelled: "1", pf: "0" }));
    expect(screen.getByRole("status")).toHaveTextContent(`Your plan is cancelled. Your store stays open until ${formatDay(end)}.`);
    expect(screen.getByText(/PayFast didn't confirm the cancellation straight away/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cancel your plan" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Add your card" })).toBeNull();
    cleanup();
    await show(bill("bl-cancel", { cancelled: "1", pf: "1" }));
    expect(screen.queryByText(/PayFast didn't confirm/)).toBeNull();
  });

  it("tells an owner who cancels before adding a card that nothing was charged", async () => {
    await makeStore("bl-nocard", owner, { sub: { status: "pending_card", trialEndsAt: new Date(Date.now() - DAY) } });
    signIn(owner);
    // The cancel step for a plan with no card says so, instead of a date.
    await show(bill("bl-nocard", { cancel: "confirm" }));
    expect(screen.getByText(/No card is on file yet, so nothing has been charged/)).toBeInTheDocument();
    expect(screen.queryByText(/Your store stays open until/)).toBeNull();
    cleanup();
    await prisma.storeSubscription.updateMany({ where: { store: { slug: slug("bl-nocard") } }, data: { status: "cancelled" } });
    await show(bill("bl-nocard", { cancelled: "1", pf: "1" }));
    expect(screen.getByRole("status")).toHaveTextContent("Your plan is cancelled. No card was added, so nothing was charged");
    cleanup();
    await show(StoreOverview({ params: p({ slug: slug("bl-nocard") }) }));
    expect(screen.getByText("Your plan is cancelled, and your store doesn't take orders.")).toBeInTheDocument();
  });

  it("shows no second card form while PayFast confirms the card", async () => {
    const stored = new Date(Date.now() + 10 * DAY);
    await makeStore("bl-done", owner, { sub: { status: "pending_card", trialEndsAt: stored } });
    signIn(owner);
    await show(bill("bl-done", { card: "done" }));
    expect(screen.getByRole("status")).toHaveTextContent("PayFast is confirming your card. Refresh in a minute.");
    expect(screen.queryByRole("button", { name: "Add card with PayFast" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Add your card" })).toBeNull();
    // The date PayFast was given stays as stored.
    const row = await prisma.storeSubscription.findFirstOrThrow({ where: { store: { slug: slug("bl-done") } } });
    expect(row.trialEndsAt).toEqual(stored);
    // The plain billing page is the way back to the card form.
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", `/dashboard/${slug("bl-done")}/billing`);
    cleanup();
    await show(bill("bl-done", {}));
    expect(screen.getByRole("heading", { name: "Add your card" })).toBeInTheDocument();
  });

  it("says the card is on file when PayFast confirmed it before the owner came back", async () => {
    await makeStore("bl-landed", owner, { sub: { status: "pending_card", cardAddedAt: new Date() } });
    signIn(owner);
    await show(bill("bl-landed", { card: "done" }));
    expect(screen.getByRole("status")).toHaveTextContent("Your card is on file.");
    expect(screen.queryByText(/PayFast is confirming your card/)).toBeNull();
  });

  it("says a paid plan that was cancelled no longer takes orders, with no past date", async () => {
    const past = new Date(Date.now() - 20 * DAY);
    await makeStore("bl-paid", owner, { sub: { status: "active", cardAddedAt: new Date(Date.now() - 40 * DAY), trialEndsAt: past } });
    signIn(owner);
    await show(bill("bl-paid", { cancel: "confirm" }));
    expect(screen.getByText("Cancelling stops all future charges, and shoppers can no longer order from your store.")).toBeInTheDocument();
    cleanup();
    await prisma.storeSubscription.updateMany({ where: { store: { slug: slug("bl-paid") } }, data: { status: "cancelled" } });
    await show(bill("bl-paid", { cancelled: "1", pf: "1" }));
    expect(screen.getByRole("status")).toHaveTextContent("Your plan is cancelled, and your store no longer takes orders.");
    expect(screen.queryByText(/stays open until/)).toBeNull();
  });

  it("shows a comped plan: nothing to pay, nothing to cancel", async () => {
    await makeStore("bl-comp", owner, { sub: { status: "pending_card", complimentary: true } });
    signIn(owner);
    await show(bill("bl-comp"));
    expect(screen.getAllByText("Covered by Kgosi").length).toBe(2);
    expect(screen.getByText(/Kgosi covers this store's plan/)).toBeInTheDocument();
    expect(screen.queryByText("Card")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Add your card" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Cancel your plan" })).toBeNull();
  });

  it("tells the owner of a store with no plan to contact Kgosi", async () => {
    await makeStore("bl-none", owner, { sub: null });
    signIn(owner);
    await show(bill("bl-none"));
    expect(screen.getByText("This store has no plan yet. Contact the Kgosi team.")).toBeInTheDocument();
    expect(screen.getByText("No plan")).toBeInTheDocument();
  });
});

describe("/dashboard/<slug>/orders", () => {
  let storeSlug: string;
  const ref = (t: string) => `KG-${t}${SUFFIX}`.toUpperCase();

  beforeAll(async () => {
    const store = await makeStore("or-main", owner, { staff });
    storeSlug = store.slug;
    const base = { email: "buyer@example.test", subtotalCents: 20000, deliveryCents: 5000, totalCents: 25000, storeId: store.id };
    await prisma.storeOrder.create({
      data: {
        ...base,
        reference: ref("PAID"),
        name: "Thandi Buyer",
        status: "paid",
        phone: "+27 82 000 0000",
        address: "1 Main Rd\nSoweto",
        paidAt: new Date(),
        payfastPaymentId: "PF123",
        createdAt: new Date(Date.now() - DAY),
        lines: { create: [{ name: "Clay mug", unitCents: 5000, qty: 2 }, { name: "Vase", unitCents: 10000, qty: 1 }] },
      },
    });
    await prisma.storeOrder.create({ data: { ...base, reference: ref("WAIT"), name: "Sipho Waiting", status: "pending_payment" } });
    await prisma.storeOrder.create({ data: { ...base, reference: ref("DONE"), name: "Done Person", status: "fulfilled" } });
    await prisma.storeOrder.create({ data: { ...base, reference: ref("FAIL"), name: "Fail Person", status: "failed" } });
    await prisma.storeOrder.create({ data: { ...base, reference: ref("CANC"), name: "Cancel Person", status: "cancelled" } });
    await prisma.storeOrder.create({ data: { ...base, reference: ref("ODD"), name: "Odd Person", status: "refunded" } });
  });

  it("says when there are no orders yet", async () => {
    await makeStore("or-empty", owner);
    signIn(owner);
    await show(OrdersPage({ params: p({ slug: slug("or-empty") }) }));
    expect(screen.getByText(/No orders yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("lists orders newest first with their status, for staff too", async () => {
    signIn(staff);
    await show(OrdersPage({ params: p({ slug: storeSlug }) }));
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(6);
    // The paid order was made a day earlier, so it is last.
    expect(within(rows[5]).getByRole("link", { name: ref("PAID") })).toHaveAttribute(
      "href",
      `/dashboard/${storeSlug}/orders/${ref("PAID")}`,
    );
    const statusOf = (name: string) => within(screen.getByText(name).closest("tr") as HTMLElement).getAllByRole("cell")[4].textContent;
    expect(statusOf("Thandi Buyer")).toBe("Paid");
    expect(statusOf("Sipho Waiting")).toBe("Waiting for payment");
    expect(statusOf("Done Person")).toBe("Fulfilled");
    expect(statusOf("Fail Person")).toBe("Payment failed");
    expect(statusOf("Cancel Person")).toBe("Cancelled");
    expect(statusOf("Odd Person")).toBe("refunded");
    expect(screen.getAllByText("R250").length).toBe(6);
  });

  it("guards the list", async () => {
    expect(await nextError(OrdersPage({ params: p({ slug: storeSlug }) }))).toMatch(/REDIRECT/);
    signIn(other);
    expect(await nextError(OrdersPage({ params: p({ slug: storeSlug }) }))).toMatch(/404/);
  });

  const order = (r: string, sp: Record<string, string> = {}) => OrderPage({ params: p({ slug: storeSlug, ref: r }), searchParams: p(sp) });

  it("shows a paid order's items, customer and payment, with the fulfil button", async () => {
    signIn(owner);
    await show(order(ref("PAID")));
    expect(screen.getByRole("heading", { level: 1, name: ref("PAID") })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to orders" })).toHaveAttribute("href", `/dashboard/${storeSlug}/orders`);
    const mug = screen.getByText("Clay mug").closest("tr") as HTMLElement;
    expect(within(mug).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Clay mug", "2", "R50", "R100"]);
    expect(screen.getByText("Subtotal").nextSibling).toHaveTextContent("R200");
    expect(screen.getByText("Delivery").nextSibling).toHaveTextContent("R50");
    expect(screen.getByText("+27 82 000 0000")).toBeInTheDocument();
    expect(screen.getByText(/1 Main Rd/)).toBeInTheDocument();
    expect(screen.getByText(/^Paid on /)).toBeInTheDocument();
    expect(screen.getByText("PF123")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark as fulfilled" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an unpaid order with blanks filled in and no fulfil button", async () => {
    signIn(owner);
    await show(order(ref("WAIT")));
    expect(screen.getByText("Waiting for payment")).toBeInTheDocument();
    expect(screen.getAllByText("Not given")).toHaveLength(2);
    expect(screen.getByText("None yet")).toBeInTheDocument();
    expect(screen.queryByText(/^Paid on /)).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark as fulfilled" })).toBeNull();
  });

  it("shows the fulfilled and refused notices", async () => {
    signIn(owner);
    await show(order(ref("DONE"), { fulfilled: "1" }));
    expect(screen.getByRole("status")).toHaveTextContent("Marked as fulfilled.");
    cleanup();
    await show(order(ref("WAIT"), { fulfil: "refused" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Only a paid order can be marked fulfilled.");
  });

  it("404s an unknown, malformed or other store's order", async () => {
    const theirs = await makeStore("or-theirs", other);
    await prisma.storeOrder.create({
      data: { reference: ref("THEIRS"), storeId: theirs.id, email: "x@example.test", name: "X", subtotalCents: 1, totalCents: 1 },
    });
    signIn(owner);
    expect(await nextError(order(ref("NOPE")))).toMatch(/404/);
    expect(await nextError(order("bad ref!"))).toMatch(/404/);
    expect(await nextError(order(ref("THEIRS")))).toMatch(/404/);
  });
});

describe("/dashboard/<slug>/products", () => {
  const list = (tag: string, sp: Record<string, string> = {}) => ProductsPage({ params: p({ slug: slug(tag) }), searchParams: p(sp) });

  it("says when there are no products yet and offers to add one", async () => {
    await makeStore("pr-empty", owner, { staff });
    signIn(staff);
    await show(list("pr-empty"));
    expect(screen.getByText(/No products yet/)).toBeInTheDocument();
    expect(screen.getByText("0 of 150 products on the Starter plan.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a product" })).toHaveAttribute("href", `/dashboard/${slug("pr-empty")}/products/new`);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("lists products with price, stock and whether they show", async () => {
    const store = await makeStore("pr-list", owner, { sub: { plan: "pro", amountCents: 172500 } });
    await prisma.storeProduct.createMany({
      data: [
        { storeId: store.id, slug: "mug", name: "Clay mug", priceCents: 25050, stock: 12, category: "Kitchen", sortOrder: 0 },
        { storeId: store.id, slug: "vase", name: "Old vase", priceCents: 9900, stock: 0, active: false, sortOrder: 1 },
      ],
    });
    signIn(owner);
    await show(list("pr-list", { saved: "1" }));
    expect(screen.getByRole("status")).toHaveTextContent("Product saved.");
    expect(screen.getByText("2 of unlimited products on the Pro plan.")).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1);
    expect(within(rows[0]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Clay mugKitchen", "R250.50", "12", "Showing"]);
    expect(within(rows[1]).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Old vase", "R99", "0", "Hidden"]);
    cleanup();
    await show(list("pr-list", { deleted: "1" }));
    expect(screen.getByRole("status")).toHaveTextContent("Product deleted.");
  });

  it("stops adding at the plan's product limit", async () => {
    const store = await makeStore("pr-full", owner);
    await prisma.storeProduct.createMany({
      data: Array.from({ length: 150 }, (_, i) => ({ storeId: store.id, slug: `bulk-${i}`, name: `Bulk ${i}`, priceCents: 1000 })),
    });
    signIn(owner);
    await show(list("pr-full"));
    expect(screen.getByText("150 of 150 products on the Starter plan.")).toBeInTheDocument();
    expect(screen.getByText(/reached your plan's product limit/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add a product" })).toBeNull();
  });

  it("treats a store with no plan as Starter", async () => {
    await makeStore("pr-noplan", owner, { sub: null });
    signIn(owner);
    await show(list("pr-noplan"));
    expect(screen.getByText("0 of 150 products on the Starter plan.")).toBeInTheDocument();
  });

  it("guards the list", async () => {
    expect(await nextError(list("pr-empty"))).toMatch(/REDIRECT/);
    signIn(other);
    expect(await nextError(list("pr-empty"))).toMatch(/404/);
  });
});

describe("/dashboard/<slug>/products/<id> and /new", () => {
  let productId: string;
  let hiddenId: string;
  let theirsId: string;

  beforeAll(async () => {
    const store = await makeStore("pe-main", owner, { staff });
    const prod = await prisma.storeProduct.create({
      data: {
        storeId: store.id,
        slug: "clay-mug",
        name: "Clay mug",
        description: "Hand thrown",
        category: "Kitchen",
        priceCents: 25050,
        compareAtCents: 30000,
        imageUrl: "https://img.example.test/mug.jpg",
        hoverImageUrl: "https://img.example.test/mug-2.jpg",
        galleryUrls: ["https://img.example.test/mug-3.jpg", "https://img.example.test/mug-4.jpg"],
        tag: "New",
        stock: 7,
        sizes: { create: [{ label: "Large", stock: 4, sortOrder: 1 }, { label: "Small", stock: 3, sortOrder: 0 }] },
      },
    });
    productId = prod.id;
    hiddenId = (await prisma.storeProduct.create({ data: { storeId: store.id, slug: "hidden", name: "Hidden thing", priceCents: 1000, active: false } })).id;
    const theirs = await makeStore("pe-theirs", other);
    theirsId = (await prisma.storeProduct.create({ data: { storeId: theirs.id, slug: "x", name: "Their thing", priceCents: 1000 } })).id;
  });

  const edit = (id: string, sp: Record<string, string> = {}) => EditProductPage({ params: p({ slug: slug("pe-main"), id }), searchParams: p(sp) });

  it("fills the form with the saved product", async () => {
    signIn(staff);
    await show(edit(productId));
    expect(screen.getByRole("heading", { level: 1, name: "Clay mug" })).toBeInTheDocument();
    expect(screen.getByText(`/${slug("pe-main")}/p/clay-mug`)).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Clay mug");
    expect(screen.getByLabelText("Description")).toHaveValue("Hand thrown");
    expect(screen.getByLabelText("Category")).toHaveValue("Kitchen");
    expect(screen.getByLabelText("Price (rand)")).toHaveValue("250.50");
    expect(screen.getByLabelText("Was-price (rand)")).toHaveValue("300");
    expect(screen.getByLabelText("Image address")).toHaveValue("https://img.example.test/mug.jpg");
    expect(screen.getByLabelText("Second image address")).toHaveValue("https://img.example.test/mug-2.jpg");
    expect(screen.getByLabelText("More photos")).toHaveValue("https://img.example.test/mug-3.jpg\nhttps://img.example.test/mug-4.jpg");
    expect(screen.getByLabelText("Label")).toHaveValue("New");
    // Sizes in the owner's order, with their own stock.
    expect(screen.getByLabelText("Sizes")).toHaveValue("Small: 3\nLarge: 4");
    expect(screen.getByLabelText("Stock")).toHaveValue("7");
    expect(screen.getByRole("checkbox", { name: "Show this product in the store" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide from store" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete product" })).toBeInTheDocument();
    expect(screen.queryByText("Tick the box to confirm.")).toBeNull();
  });

  it("shows bad input back without saving it", async () => {
    signIn(owner);
    await show(edit(productId));
    fireEvent.change(screen.getByLabelText("Price (rand)"), { target: { value: "abc" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    });
    expect(await screen.findByText("Enter the price in rand, like 250 or 250.50.")).toBeInTheDocument();
    expect(screen.getByText("Please fix the marked fields.")).toBeInTheDocument();
    expect(screen.getByLabelText("Price (rand)")).toHaveValue("abc");
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: productId } })).priceCents).toBe(25050);
  });

  it("offers to show a hidden product and asks to confirm a delete", async () => {
    signIn(owner);
    await show(edit(hiddenId, { delete: "confirm" }));
    expect(screen.getByRole("button", { name: "Show in store" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Show this product in the store" })).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Tick the box to confirm.");
  });

  it("404s a malformed, unknown or other store's product id", async () => {
    signIn(owner);
    expect(await nextError(edit("bad id!"))).toMatch(/404/);
    expect(await nextError(edit("nope123"))).toMatch(/404/);
    expect(await nextError(edit(theirsId))).toMatch(/404/);
    signIn(other);
    expect(await nextError(edit(productId))).toMatch(/404/);
  });

  it("shows an empty, showing-by-default form for a new product", async () => {
    signIn(staff);
    await show(NewProductPage({ params: p({ slug: slug("pe-main") }) }));
    expect(screen.getByRole("heading", { level: 1, name: "Add a product" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByLabelText("Stock")).toHaveValue("0");
    expect(screen.getByLabelText("Sizes")).toHaveValue("");
    expect(screen.getByLabelText("More photos")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Show this product in the store" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Add product" })).toBeInTheDocument();
    signIn(null);
    expect(await nextError(NewProductPage({ params: p({ slug: slug("pe-main") }) }))).toMatch(/REDIRECT/);
  });
});

describe("/dashboard/<slug>/settings", () => {
  const settings = (tag: string) => SettingsPage({ params: p({ slug: slug(tag) }) });

  it("is owner only", async () => {
    await makeStore("st-guard", owner, { staff });
    expect(await nextError(settings("st-guard"))).toMatch(/REDIRECT/);
    signIn(staff);
    expect(await nextError(settings("st-guard"))).toMatch(/404/);
    signIn(other);
    expect(await nextError(settings("st-guard"))).toMatch(/404/);
  });

  it("fills the form from the store and never shows the passphrase", async () => {
    delete process.env.PAYFAST_MODE;
    const store = await makeStore("st-own", owner);
    await prisma.store.update({
      where: { id: store.id },
      data: {
        tagline: "Hand made",
        contactEmail: "hello@example.test",
        instagram: "my.store",
        deliveryCents: 8050,
        payfastMerchantId: "10000100",
        payfastMerchantKey: "46f0cd694581a",
        payfastPassphrase: "sealed-value-not-shown",
      },
    });
    signIn(owner);
    const { container } = await show(settings("st-own"));
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    expect(screen.getByLabelText("Tagline")).toHaveValue("Hand made");
    expect(container.innerHTML).not.toContain("sealed-value-not-shown");
    expect(container.querySelector<HTMLInputElement>("input[name=delivery]")?.value).toBe("80.50");
    // PayFast is off on this test run, so checkout isn't set up.
    expect(screen.getByText(/Checkout is not set up yet/)).toBeInTheDocument();
    expect(container.querySelector("input[name=usePlatformSandbox]")).toBeNull();
  });

  it("says whose PayFast account checkout pays into", async () => {
    process.env.PAYFAST_MODE = "sandbox";
    process.env.PAYFAST_MERCHANT_ID = "10000100";
    process.env.PAYFAST_MERCHANT_KEY = "46f0cd694581a";
    signIn(owner);
    // The saved passphrase above is not a sealed value, so it can't be read:
    // checkout is closed and the page says so. The server log line for it is expected.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await show(settings("st-own"));
    } finally {
      logged.mockRestore();
    }
    expect(
      screen.getByText("Checkout is closed: your saved PayFast passphrase can't be read. Enter it again."),
    ).toBeInTheDocument();
    cleanup();
    // Own account details saved with a readable passphrase: pays into the owner's account.
    await prisma.store.update({ where: { slug: slug("st-own") }, data: { payfastPassphrase: encryptSecret("my phrase") } });
    const { container } = await show(settings("st-own"));
    expect(screen.getByText("Checkout pays into your own PayFast account.")).toBeInTheDocument();
    // A sandbox site shows the test-account switch.
    expect(container.querySelector("input[name=usePlatformSandbox]")).not.toBeNull();
    cleanup();
    // No own details on a sandbox site: Kgosi's test account.
    await show(settings("st-guard"));
    expect(screen.getByText(/This is a test site: checkout uses Kgosi's PayFast test account/)).toBeInTheDocument();
  });
});
