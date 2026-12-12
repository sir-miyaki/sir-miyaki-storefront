/**
 * Kgosi CRM pages, server actions and read models, end to end against the
 * test database: who may see each page, what each page shows for full and
 * empty data, the store page's messages and plan states, and every action's
 * success and failure redirect. The real lib/platform guards run over a fake
 * Better Auth session. Every row made here carries a random suffix and is
 * removed in afterAll.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

// The list read models run for real; a test can make one return a fixed list
// once (empty, or exactly LIST_LIMIT rows) without emptying the shared DB.
vi.mock("@/lib/crm/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/crm/queries")>();
  return {
    ...actual,
    listEmails: vi.fn(actual.listEmails),
    listPayments: vi.fn(actual.listPayments),
    listUsers: vi.fn(actual.listUsers),
  };
});

import { prisma } from "@/lib/db";
import * as queries from "@/lib/crm/queries";
import * as actions from "@/app/crm/actions";
import StorePage from "@/app/crm/stores/[id]/page";
import NewStorePage from "@/app/crm/stores/new/page";
import UsersPage from "@/app/crm/users/page";
import PaymentsPage from "@/app/crm/payments/page";
import EmailsPage from "@/app/crm/emails/page";
import EmailPage from "@/app/crm/emails/[id]/page";

const SUF = Math.random().toString(36).slice(2, 8);
const tag = (t: string) => `crmp-${t}-${SUF}`;

const storeIds: string[] = [];
const userIds: string[] = [];
const emailIds: string[] = [];
const paymentIds: string[] = [];

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

function fd(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

type U = { id: string; email: string; name: string; role: string };
let admin: U;
let owner: U;
let staff: U;

function signIn(u: U | null) {
  session.current = u ? { user: { ...u } } : null;
}

async function makeUser(t: string, role = "member"): Promise<U> {
  const u = { id: tag(t), email: `${tag(t)}@example.test`, name: `Crmp ${t}`, role };
  await prisma.user.create({ data: u });
  userIds.push(u.id);
  return u;
}

async function makeStore(t: string, data: Record<string, unknown> = {}) {
  const s = await prisma.store.create({ data: { name: `Crmp ${t}`, slug: tag(t), kind: "Beauty", ...data } });
  storeIds.push(s.id);
  return s;
}

const DAY = 86_400_000;
// Stores set up once for the page tests (the action tests make their own).
let full: { id: string }; // on hold, demo, owner + staff, plan cancelled by Kgosi, order, emails, payments
let comp: { id: string }; // open, complimentary, no owner (claim link form), nothing else
let bare: { id: string }; // no plan, no owner, no pending email
let ownerCancelled: { id: string }; // cancelled by the owner
let silentCancelled: { id: string }; // cancelled, nobody recorded
let orderRef: string;

beforeAll(async () => {
  admin = await makeUser("admin", "kgosi_admin");
  owner = await makeUser("owner");
  staff = await makeUser("staff");

  full = await makeStore("full", {
    isDemo: true,
    status: "on_hold",
    subscription: {
      create: {
        plan: "middle",
        status: "cancelled",
        amountCents: 45000,
        trialEndsAt: new Date(Date.now() + 3 * DAY),
        cardAddedAt: new Date(),
        cancelledAt: new Date(),
        cancelledBy: `kgosi:${admin.id}`,
      },
    },
    members: { create: [{ userId: owner.id, role: "owner" }, { userId: staff.id, role: "staff" }] },
  });
  orderRef = `KG-${SUF.toUpperCase()}`;
  await prisma.storeOrder.create({
    data: { reference: orderRef, storeId: full.id, status: "pending_payment", email: "s@example.test", name: "Shopper", subtotalCents: 25000, totalCents: 25000 },
  });

  comp = await makeStore("comp", {
    pendingOwnerEmail: `${tag("invitee")}@example.test`,
    subscription: { create: { plan: "starter", status: "active", amountCents: 25000, complimentary: true } },
  });
  bare = await makeStore("bare");
  ownerCancelled = await makeStore("ocan", {
    subscription: { create: { plan: "starter", status: "cancelled", amountCents: 25000, cancelledAt: new Date(), cancelledBy: owner.id } },
  });
  silentCancelled = await makeStore("scan", {
    subscription: { create: { plan: "starter", status: "cancelled", amountCents: 25000, cancelledAt: new Date() } },
  });

  // Emails: one sent for the full store, one waiting with no store, one for a store that no longer exists.
  const e1 = await prisma.emailOutbox.create({
    data: { to: owner.email, subject: `Sent ${SUF}`, body: "<b>Hello</b>\nLine two", kind: "trial_terms", storeId: full.id, sentAt: new Date() },
  });
  const e2 = await prisma.emailOutbox.create({ data: { to: "x@example.test", subject: `Waiting ${SUF}`, body: "plain", kind: "trial_reminder" } });
  const e3 = await prisma.emailOutbox.create({ data: { to: "y@example.test", subject: `Orphan ${SUF}`, body: "b", kind: "trial_reminder", storeId: tag("gone") } });
  emailIds.push(e1.id, e2.id, e3.id);

  // Payments: a valid plan payment for the full store, and a rejected one tied to its order.
  const p1 = await prisma.paymentEvent.create({
    data: { kind: "subscription", refId: `s_${full.id}`, valid: true, payload: { payment_status: "COMPLETE", amount_gross: 450, token: `secret-${SUF}` } },
  });
  const p2 = await prisma.paymentEvent.create({ data: { kind: "order", refId: orderRef, valid: false, reason: `bad signature ${SUF}`, payload: ["x"] } });
  paymentIds.push(p1.id, p2.id);
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { id: { in: paymentIds } } });
  await prisma.emailOutbox.deleteMany({ where: { OR: [{ id: { in: emailIds } }, { storeId: { in: storeIds } }] } });
  await prisma.verification.deleteMany({ where: { identifier: { in: storeIds.map((id) => `store-claim:${id}`) } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { slug: { startsWith: "crmp-", endsWith: SUF } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

beforeEach(() => signIn(admin));
afterEach(() => cleanup());

const storeProps = (id: string, sp: Record<string, string | string[]> = {}) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve(sp),
});

describe("who may open the CRM pages", () => {
  const pages: Array<[string, () => Promise<unknown>]> = [
    ["store", () => StorePage(storeProps("abc123"))],
    ["new store", () => NewStorePage()],
    ["users", () => UsersPage()],
    ["payments", () => PaymentsPage()],
    ["emails", () => EmailsPage()],
    ["email", () => EmailPage({ params: Promise.resolve({ id: "abc123" }) })],
  ];

  it("a signed-in member gets a 404 on every page", async () => {
    signIn(owner);
    for (const [name, run] of pages) expect(await nextError(run()), name).toMatch(/404/);
  });

  it("a signed-out visitor is sent to sign in, and comes back to the page", async () => {
    signIn(null);
    for (const [name, run] of pages) expect(await nextError(run()), name).toMatch(/NEXT_REDIRECT;.*\/signin\?next=%2Fcrm/);
  });

  it("a badly formed store id is a 404 before anyone is asked to sign in", async () => {
    signIn(null);
    expect(await nextError(StorePage(storeProps("bad id!")))).toMatch(/404/);
  });

  it("an unknown store or email is a 404 for an admin too", async () => {
    expect(await nextError(StorePage(storeProps(tag("nope"))))).toMatch(/404/);
    expect(await nextError(EmailPage({ params: Promise.resolve({ id: tag("nope") }) }))).toMatch(/404/);
    expect(await nextError(EmailPage({ params: Promise.resolve({ id: "bad id!" }) }))).toMatch(/404/);
  });
});

describe("store page", () => {
  it("a full store: badges, people, a Kgosi cancellation, order, emails and payments", async () => {
    render(await StorePage(storeProps(full.id, { done: ["plan", "trial"] })));
    expect(screen.getByRole("heading", { level: 1, name: "Crmp full" })).toBeInTheDocument();
    expect(screen.getByText("Demo")).toBeInTheDocument();
    expect(screen.getAllByText("On hold").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0);
    // Only the first "done" code counts.
    expect(screen.getByRole("status")).toHaveTextContent("Plan changed.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    expect(screen.getByText(owner.email, { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText(staff.email, { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText(/R\s?450.* a month/, { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText(/by the Kgosi team/)).toBeInTheDocument();
    expect(screen.getByText(/A card is on file/)).toBeInTheDocument();
    expect(screen.getByText(/PayFast's first charge date doesn't move by itself/)).toBeInTheDocument();
    // A cancelled plan has no cancel form; the store is on hold, so it offers to reopen.
    expect(screen.queryByRole("button", { name: "Cancel plan" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reopen store" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make complimentary" })).toBeInTheDocument();
    // It has an owner, so no claim link form.
    expect(screen.queryByRole("heading", { name: "Claim link" })).not.toBeInTheDocument();

    expect(screen.getByText(orderRef)).toBeInTheDocument();
    expect(screen.getByText("pending payment")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: `Sent ${SUF}` })).toHaveAttribute("href", `/crm/emails/${emailIds[0]}`);

    const payments = screen.getByRole("heading", { name: "Payment notifications" }).parentElement!;
    expect(within(payments).getByText("Valid", { selector: "span" })).toBeInTheDocument();
    expect(within(payments).getByText("Rejected")).toBeInTheDocument();
    expect(within(payments).getByText(`bad signature ${SUF}`)).toBeInTheDocument();
    expect(within(payments).getByText("COMPLETE")).toBeInTheDocument();
    expect(within(payments).getByText("450")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(`secret-${SUF}`);
  });

  it("a complimentary store with no owner: claim link form and empty tables", async () => {
    render(await StorePage(storeProps(comp.id, { error: "confirm" })));
    expect(screen.getByRole("alert")).toHaveTextContent("Tick the box to confirm before cancelling.");
    expect(screen.getAllByText("Complimentary").length).toBeGreaterThan(0);
    expect(screen.getByText(/\(no card needed\)/)).toBeInTheDocument();
    expect(screen.getByText("None yet")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop complimentary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel plan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Put on hold" })).toBeInTheDocument();
    expect(screen.queryByText(/A card is on file/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Claim link" })).toBeInTheDocument();
    expect(screen.getByLabelText("Owner's email address")).toHaveValue(`${tag("invitee")}@example.test`);
    expect(screen.getByText("No orders yet.")).toBeInTheDocument();
    expect(screen.getByText("No emails for this store.")).toBeInTheDocument();
    expect(screen.getByText("None yet.")).toBeInTheDocument();
  });

  it("a store with no plan has no plan actions; unknown message codes show nothing", async () => {
    render(await StorePage(storeProps(bare.id, { done: "nope", error: ["nope"] })));
    expect(screen.getByText("This store has no plan.")).toBeInTheDocument();
    expect(screen.getByText("No plan")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save plan" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Owner's email address")).toHaveValue("");
    expect(screen.getByRole("link", { name: "Open storefront" })).toHaveAttribute("href", `/${tag("bare")}`);
  });

  it("says who cancelled: the owner, or nobody recorded", async () => {
    render(await StorePage(storeProps(ownerCancelled.id)));
    expect(screen.getByText(/by the owner/)).toBeInTheDocument();
    cleanup();
    render(await StorePage(storeProps(silentCancelled.id)));
    const label = screen.getByText("Cancelled", { selector: "dt" });
    expect(label.nextElementSibling?.textContent).not.toMatch(/ by /);
  });
});

describe("emails pages", () => {
  it("the list shows each email with its store, or a dash when it has none", async () => {
    render(await EmailsPage());
    expect(screen.getByText(/nothing is sent/)).toBeInTheDocument();
    const sentRow = screen.getByRole("link", { name: `Sent ${SUF}` }).closest("tr")!;
    expect(within(sentRow).getByRole("link", { name: "Crmp full" })).toHaveAttribute("href", `/crm/stores/${full.id}`);
    expect(within(sentRow).queryByText("Not yet")).not.toBeInTheDocument();
    const waitingRow = screen.getByRole("link", { name: `Waiting ${SUF}` }).closest("tr")!;
    expect(within(waitingRow).getByText("Not yet")).toBeInTheDocument();
    expect(within(waitingRow).getByText("—")).toBeInTheDocument();
    // A store id that no longer exists shows as no store.
    const orphanRow = screen.getByRole("link", { name: `Orphan ${SUF}` }).closest("tr")!;
    expect(within(orphanRow).getByText("—")).toBeInTheDocument();
  });

  it("the list says when there are none, and when it is cut at the limit", async () => {
    vi.mocked(queries.listEmails).mockResolvedValueOnce([]);
    render(await EmailsPage());
    expect(screen.getByText("No emails yet.")).toBeInTheDocument();
    cleanup();
    const row = { to: "a@b.test", subject: "S", kind: "k", storeId: null, store: null, sendAfter: new Date(), sentAt: null, createdAt: new Date() };
    vi.mocked(queries.listEmails).mockResolvedValueOnce(Array.from({ length: queries.LIST_LIMIT }, (_, i) => ({ ...row, id: `e${i}` })));
    render(await EmailsPage());
    expect(screen.getByText(`Showing the newest ${queries.LIST_LIMIT}.`)).toBeInTheDocument();
  });

  it("one email: body as plain text, its store and when it was sent", async () => {
    render(await EmailPage({ params: Promise.resolve({ id: emailIds[0] }) }));
    expect(screen.getByRole("heading", { name: `Sent ${SUF}` })).toBeInTheDocument();
    expect(screen.getByText("trial_terms", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Crmp full" })).toHaveAttribute("href", `/crm/stores/${full.id}`);
    // The HTML in the body is shown as text, never rendered.
    expect(screen.getByText(/<b>Hello<\/b>/)).toBeInTheDocument();
    expect(document.querySelector("pre b")).toBeNull();
    expect(screen.queryByText(/Not yet/)).not.toBeInTheDocument();
  });

  it("an email with no store and not yet sent", async () => {
    render(await EmailPage({ params: Promise.resolve({ id: emailIds[1] }) }));
    expect(screen.getByText(/Not yet/)).toBeInTheDocument();
    const storeLabel = screen.getByText("Store", { selector: "dt" });
    expect(storeLabel.nextElementSibling).toHaveTextContent("—");
  });
});

describe("payments page", () => {
  it("lists notifications with reference, validity, reason, status and amount only", async () => {
    render(await PaymentsPage());
    const okRow = screen.getByText(`s_${full.id}`).closest("tr")!;
    expect(within(okRow).getByText("Valid", { selector: "span" })).toBeInTheDocument();
    expect(within(okRow).getByText("COMPLETE")).toBeInTheDocument();
    expect(within(okRow).getByText("450")).toBeInTheDocument();
    const badRow = screen.getByText(orderRef).closest("tr")!;
    expect(within(badRow).getByText("Rejected")).toBeInTheDocument();
    expect(within(badRow).getByText(`bad signature ${SUF}`)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(`secret-${SUF}`);
  });

  it("says when there are none, and when the list is cut at the limit", async () => {
    vi.mocked(queries.listPayments).mockResolvedValueOnce([]);
    render(await PaymentsPage());
    expect(screen.getByText("No payment notifications yet.")).toBeInTheDocument();
    cleanup();
    const row = { kind: "order", refId: "r", valid: true, reason: null, createdAt: new Date(), paymentStatus: null, amountGross: null };
    vi.mocked(queries.listPayments).mockResolvedValueOnce(Array.from({ length: queries.LIST_LIMIT }, (_, i) => ({ ...row, id: `p${i}` })));
    render(await PaymentsPage());
    expect(screen.getByText(`Showing the newest ${queries.LIST_LIMIT}.`)).toBeInTheDocument();
  });
});

describe("users page", () => {
  it("shows roles and each person's stores", async () => {
    render(await UsersPage());
    const adminRow = screen.getByText(admin.email, { selector: "td" }).closest("tr")!;
    expect(within(adminRow).getByText("Kgosi team")).toBeInTheDocument();
    expect(within(adminRow).getByText("—")).toBeInTheDocument();
    const ownerRow = screen.getByText(owner.email, { selector: "td" }).closest("tr")!;
    expect(within(ownerRow).getByText("Member")).toBeInTheDocument();
    expect(within(ownerRow).getByRole("link", { name: "Crmp full" })).toHaveAttribute("href", `/crm/stores/${full.id}`);
    expect(ownerRow).toHaveTextContent("Crmp full (owner)");
  });

  it("joins several stores with commas, and says when there are no users", async () => {
    const extra = await makeStore("extra", { members: { create: [{ userId: staff.id, role: "owner" }] } });
    render(await UsersPage());
    const staffRow = screen.getByText(staff.email, { selector: "td" }).closest("tr")!;
    expect(within(staffRow).getAllByRole("link")).toHaveLength(2);
    expect(staffRow.textContent).toMatch(/\(\w+\), Crmp \w+ \(\w+\)/);
    cleanup();
    await prisma.store.delete({ where: { id: extra.id } });
    vi.mocked(queries.listUsers).mockResolvedValueOnce([]);
    render(await UsersPage());
    expect(screen.getByText("No users yet.")).toBeInTheDocument();
  });
});

describe("new store page", () => {
  it("offers every plan, marking plans that aren't open yet", async () => {
    render(await NewStorePage());
    expect(screen.getByRole("heading", { level: 1, name: "New store" })).toBeInTheDocument();
    const plan = screen.getByLabelText("Plan");
    const labels = within(plan).getAllByRole("option").map((o) => o.textContent);
    expect(labels.some((l) => l?.includes("(opening later, Kgosi team only)"))).toBe(true);
    expect(labels.some((l) => l?.startsWith("Starter, ") && !l.includes("opening later"))).toBe(true);
    expect(within(screen.getByLabelText("What the store sells")).getAllByRole("option").length).toBeGreaterThan(3);
    expect(screen.getByText(admin.email)).toBeInTheDocument();
  });
});

describe("server actions", () => {
  // A fresh store with a plan for each test, so the actions don't step on each other.
  let n = 0;
  async function planStore(sub: Record<string, unknown> = {}) {
    return makeStore(`act${++n}`, { subscription: { create: { plan: "starter", status: "pending_card", amountCents: 25000, ...sub } } });
  }
  const sub = (storeId: string) => prisma.storeSubscription.findUniqueOrThrow({ where: { storeId } });
  const back = (id: string, q: string) => new RegExp(`NEXT_REDIRECT;.*/crm/stores/${id}\\?${q.replace("?", "\\?")};`);

  it("refuse a badly formed store id with a 404", async () => {
    expect(await nextError(actions.extendTrialAction(fd({ storeId: "../x" })))).toMatch(/404/);
    expect(await nextError(actions.newClaimLinkAction({ status: "idle" }, fd({ email: "a@b.test" })))).toMatch(/404/);
  });

  it("changePlanAction: saves a known plan, refuses an unknown one", async () => {
    const s = await planStore();
    expect(await nextError(actions.changePlanAction(fd({ storeId: s.id, plan: "middle" })))).toMatch(back(s.id, "done=plan"));
    expect((await sub(s.id)).plan).toBe("middle");
    expect(await nextError(actions.changePlanAction(fd({ storeId: s.id, plan: "gold" })))).toMatch(back(s.id, "error=plan"));
    expect((await sub(s.id)).plan).toBe("middle");
  });

  it("extendTrialAction: adds 7 days, or fails for a store without a plan", async () => {
    const before = Date.now() + 2 * DAY;
    const s = await planStore({ trialEndsAt: new Date(before), cardAddedAt: new Date() });
    expect(await nextError(actions.extendTrialAction(fd({ storeId: s.id })))).toMatch(back(s.id, "done=trial"));
    expect((await sub(s.id)).trialEndsAt?.getTime()).toBe(before + 7 * DAY);
    expect(await nextError(actions.extendTrialAction(fd({ storeId: bare.id })))).toMatch(back(bare.id, "error=trial"));
  });

  it("setComplimentaryAction: checks its input, comps a store, fails without a plan", async () => {
    const s = await planStore();
    expect(await nextError(actions.setComplimentaryAction(fd({ storeId: s.id, complimentary: "maybe" })))).toMatch(back(s.id, "error=input"));
    expect(await nextError(actions.setComplimentaryAction(fd({ storeId: s.id, complimentary: "true" })))).toMatch(back(s.id, "done=comp"));
    expect(await sub(s.id)).toMatchObject({ complimentary: true, status: "active" });
    expect(await nextError(actions.setComplimentaryAction(fd({ storeId: s.id, complimentary: "false" })))).toMatch(back(s.id, "done=comp"));
    expect(await sub(s.id)).toMatchObject({ complimentary: false, status: "pending_card" });
    expect(await nextError(actions.setComplimentaryAction(fd({ storeId: bare.id, complimentary: "true" })))).toMatch(back(bare.id, "error=comp"));
  });

  it("setStoreStatusAction: checks its input, holds and reopens, fails for an unknown store", async () => {
    const s = await planStore();
    expect(await nextError(actions.setStoreStatusAction(fd({ storeId: s.id, status: "closed" })))).toMatch(back(s.id, "error=input"));
    expect(await nextError(actions.setStoreStatusAction(fd({ storeId: s.id, status: "on_hold" })))).toMatch(back(s.id, "done=hold"));
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("on_hold");
    expect(await nextError(actions.setStoreStatusAction(fd({ storeId: s.id, status: "open" })))).toMatch(back(s.id, "done=reopen"));
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).status).toBe("open");
    const ghost = tag("ghost");
    expect(await nextError(actions.setStoreStatusAction(fd({ storeId: ghost, status: "open" })))).toMatch(back(ghost, "error=status"));
  });

  it("cancelPlanAction: needs the tick, records the Kgosi admin, fails without a plan", async () => {
    const s = await planStore();
    expect(await nextError(actions.cancelPlanAction(fd({ storeId: s.id })))).toMatch(back(s.id, "error=confirm"));
    expect((await sub(s.id)).status).toBe("pending_card");
    expect(await nextError(actions.cancelPlanAction(fd({ storeId: s.id, confirm: "on" })))).toMatch(back(s.id, "done=cancel"));
    expect(await sub(s.id)).toMatchObject({ status: "cancelled", cancelledBy: `kgosi:${admin.id}` });
    expect(await nextError(actions.cancelPlanAction(fd({ storeId: bare.id, confirm: "on" })))).toMatch(back(bare.id, "error=cancel"));
  });

  it("newClaimLinkAction: refuses a bad email or a store with an owner, else returns a link", async () => {
    const s = await planStore();
    const bad = await actions.newClaimLinkAction({ status: "idle" }, fd({ storeId: s.id, email: "nope" }));
    expect(bad.status).toBe("error");
    const owned = await actions.newClaimLinkAction({ status: "idle" }, fd({ storeId: full.id, email: "a@b.test" }));
    expect(owned).toEqual({ status: "error", error: "This store already has an owner." });
    const ok = await actions.newClaimLinkAction({ status: "idle" }, fd({ storeId: s.id, email: ` New-${SUF}@Example.test ` }));
    expect(ok.status).toBe("created");
    if (ok.status === "created") {
      expect(ok.email).toBe(`new-${SUF}@example.test`);
      expect(ok.link).toContain("/dashboard/claim?t=");
    }
    expect((await prisma.store.findUniqueOrThrow({ where: { id: s.id } })).pendingOwnerEmail).toBe(`new-${SUF}@example.test`);
  });

  it("createStoreAction: returns field errors, or the new store and its link", async () => {
    const bad = await actions.createStoreAction({ status: "idle" }, fd({ name: "x", slug: "crm", kind: "Cars", plan: "gold", ownerEmail: "no" }));
    expect(bad.status).toBe("error");
    if (bad.status === "error") {
      expect(Object.keys(bad.errors).sort()).toEqual(["kind", "name", "ownerEmail", "plan", "slug"]);
      expect(bad.values).toMatchObject({ name: "x", complimentary: false, isDemo: false });
    }
    const ok = await actions.createStoreAction(
      { status: "idle" },
      fd({ name: "Crmp made", slug: tag("made"), kind: "Other", plan: "starter", ownerEmail: `${tag("o")}@example.test`, isDemo: "true" }),
    );
    expect(ok.status).toBe("created");
    if (ok.status === "created") {
      storeIds.push(ok.storeId);
      expect(ok.slug).toBe(tag("made"));
      expect((await prisma.store.findUniqueOrThrow({ where: { id: ok.storeId } })).isDemo).toBe(true);
    }
  });
});

describe("read models", () => {
  it("cleanQuery keeps only a short, printable string", () => {
    expect(queries.cleanQuery(5)).toBe("");
    expect(queries.cleanQuery(undefined)).toBe("");
    expect(queries.cleanQuery("  a\u0000b\tc  ")).toBe("abc");
    expect(queries.cleanQuery("x".repeat(150))).toHaveLength(100);
  });

  it("payloadSummary ignores values that aren't text or numbers", () => {
    expect(queries.payloadSummary({ payment_status: true, amount_gross: { v: 1 } })).toEqual({ paymentStatus: null, amountGross: null });
    expect(queries.payloadSummary({ payment_status: "x".repeat(60), amount_gross: 12.5 })).toEqual({ paymentStatus: "x".repeat(40), amountGross: "12.5" });
  });

  it("listStores with no query lists the newest stores, with owners and product counts", async () => {
    const rows = await queries.listStores("");
    expect(rows.length).toBeLessThanOrEqual(queries.LIST_LIMIT);
    expect(rows.length).toBeGreaterThan(0);
    const mine = await queries.listStores(owner.email.toUpperCase());
    expect(mine.map((r) => r.id)).toContain(full.id);
    expect(mine.find((r) => r.id === full.id)?.members[0].user.email).toBe(owner.email);
  });

  it("storeStats counts stores by state", async () => {
    const stats = await queries.storeStats();
    expect(stats.stores).toBeGreaterThanOrEqual(storeIds.length);
    expect(stats.onHold).toBeGreaterThanOrEqual(1);
    expect(stats.cancelled).toBeGreaterThanOrEqual(3);
  });

  it("getStoreDetail finds payments by the store's order ids and references", async () => {
    const detail = await queries.getStoreDetail(full.id);
    expect(detail?.payments.map((p) => p.id).sort()).toEqual([...paymentIds].sort());
    expect(detail?.payments.find((p) => p.refId === orderRef)).toMatchObject({ valid: false, paymentStatus: null, amountGross: null });
    expect(await queries.getStoreDetail(tag("nope"))).toBeNull();
  });

  it("getEmail returns null for an unknown id and no store for a deleted one", async () => {
    expect(await queries.getEmail(tag("nope"))).toBeNull();
    expect((await queries.getEmail(emailIds[2]))?.store).toBeNull();
    expect((await queries.getEmail(emailIds[0]))?.store).toEqual({ id: full.id, name: "Crmp full" });
  });
});
