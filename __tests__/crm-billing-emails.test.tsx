// Step 18, the CRM's core half, second part: Billing (/crm/payments) and its
// CSV, CE-emails (/crm/emails) with its previews and full size, "View email"
// on a profile (CI-emailed), the drawn credit choice (CF-credit), and support
// questions in the search and the alerts. Kgosi staff only; seeded test rows
// only, each with the run's suffix.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "crm-billing-test" }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT:${to}`), { digest: `NEXT_REDIRECT;replace;${to};307;` });
  }),
  notFound: vi.fn(() => {
    throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  }),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/crm/stores/[id]/actions", () => ({ giveCreditAction: vi.fn(async () => ({ status: "idle" })) }));
// The read models run for real; a test can make one return a fixed answer once.
vi.mock("@/lib/crm/billing-page", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/crm/billing-page")>();
  return { ...actual, loadBilling: vi.fn(actual.loadBilling) };
});
vi.mock("@/lib/crm/emails-page", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/crm/emails-page")>();
  return { ...actual, listCrmEmails: vi.fn(actual.listCrmEmails) };
});
const formState = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }));
vi.mock("@/components/platform/serverForm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/platform/serverForm")>();
  return {
    ...actual,
    useServerForm: (action: unknown, initial: unknown) => {
      const real = actual.useServerForm(action as never, initial as never);
      return formState.current ? { ...real, state: formState.current } : real;
    },
  };
});

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import CrmPayments from "@/app/crm/payments/page";
import { GET as paymentsCsv } from "@/app/crm/payments/export/route";
import CrmEmails from "@/app/crm/emails/page";
import CrmEmailFull from "@/app/crm/emails/[id]/page";
import CrmSearch from "@/app/crm/search/page";
import CrmAlerts from "@/app/crm/alerts/page";
import { loadBilling } from "@/lib/crm/billing-page";
import { billingHref, bucketMonths, drawBillingBars, monthKey, monthsBack, niceStep, parseBillingRange, planIncludes, randAxis, yearLine } from "@/lib/crm/billing-words";
import { emailStatus, emailTitle, previewMeta, privateNote, recipientWords, sentWhen } from "@/lib/crm/email-words";
import { crmEmail, listCrmEmails } from "@/lib/crm/emails-page";
import { planPaymentsCsv } from "@/lib/crm/export";
import { crmAlerts, questionLine } from "@/lib/crm/alerts";
import { crmSearch } from "@/lib/crm/search";
import { storesWithHealth } from "@/lib/crm/health-all";
import { CreditForm } from "@/components/platform/crm/CreditForm";
import { EmailPreview, PreviewLabel, PreviewNone, previewId } from "@/components/platform/crm/EmailPreview";

const RUN = Math.random().toString(36).slice(2, 8);
const DAY = 86_400_000;
const NOW = new Date();
const tag = (t: string) => `crmbill-${t}-${RUN}`;
const admin = { id: tag("admin"), email: `${tag("admin")}@example.test`, name: "Test admin", role: "kgosi_admin" };
const member = { id: tag("member"), email: `${tag("member")}@example.test`, name: "Member", role: "member" };
const owner = { id: tag("owner"), email: `${tag("owner")}@example.test`, name: "Amahle Test" };
const shopperEmail = `${tag("shopper")}@example.test`;
const signIn = (u: typeof admin | typeof member | null) => {
  session.current = u ? { user: u } : null;
};
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
const sp = (o: Record<string, string> = {}) => ({ searchParams: Promise.resolve(o) });

let storeId = "";
let otherId = "";
const mail: Record<string, string> = {};
const failedAt = new Date(NOW.getTime() - 4 * DAY);

beforeAll(async () => {
  await prisma.user.createMany({ data: [admin, member, { ...owner, role: "member" }].map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role })) });
  const s = await prisma.store.create({
    data: {
      name: `Crmbill Bakery ${RUN}`,
      slug: tag("bakery"),
      kind: "Food and drink",
      status: "open",
      members: { create: { userId: owner.id, role: "owner" } },
      subscription: { create: { plan: "middle", status: "active", amountCents: 103500, cardAddedAt: new Date(NOW.getTime() - 50 * DAY), chargeFailedAt: failedAt } },
    },
  });
  storeId = s.id;
  const o = await prisma.store.create({ data: { name: "", slug: tag("other"), kind: "Other", status: "open", subscription: { create: { plan: "starter", status: "trialing", amountCents: 57500, chargeFailedAt: failedAt } } } });
  otherId = o.id;
  await prisma.planPayment.create({ data: { storeId, plan: "middle", amountCents: 103500, periodStart: NOW, periodEnd: new Date(NOW.getTime() + 30 * DAY), paidAt: new Date(NOW.getTime() - 60_000), pfPaymentId: tag("pf1") } });
  for (const at of [failedAt, new Date(NOW.getTime() - 1 * DAY)]) {
    await prisma.paymentEvent.create({ data: { kind: "subscription", refId: `s_${storeId}`, valid: true, payload: { payment_status: "FAILED", amount_gross: "1035.00" }, createdAt: at } });
  }
  await prisma.crmCredit.createMany({
    data: [
      { storeId, kind: "credit", amountCents: 5000, reason: "Outage", byId: admin.id, byName: "Test admin" },
      { storeId, kind: "refund", amountCents: 103500, reason: "", byId: admin.id, byName: "Test admin" },
      { storeId: tag("gone"), kind: "credit", amountCents: 100, reason: "", byId: admin.id, byName: "Test admin" },
    ],
  });
  await prisma.shopper.create({ data: { storeId, email: shopperEmail, firstName: "Thandi", lastName: "T", passwordHash: "not-a-hash" } });
  const add = async (key: string, data: Record<string, unknown>) => {
    const r = await prisma.emailOutbox.create({ data: { to: owner.email, subject: `${key} ${RUN}`, body: `Body ${key}`, kind: "owner_welcome", storeId, ...data } as never });
    mail[key] = r.id;
  };
  await add("sent", { kind: "owner_message", html: "<p>Hello <b>owner</b></p>", sentAt: new Date(NOW.getTime() - 3_600_000) });
  await add("shop", { to: shopperEmail, kind: "shopper_welcome", html: "<p>Hi</p>", sentAt: NOW });
  await add("anon", { to: `${tag("anon")}@example.test`, kind: "shopper_confirm" });
  await add("reset", { kind: "owner_reset", sentAt: NOW, html: "<p>secret link</p>" });
  await add("claim", { kind: "store_claim", html: "<p>claim</p>" });
  await add("failed", { failedAt: NOW });
  await add("other", { storeId: otherId, to: `${tag("y")}@example.test`, kind: "trial_terms" });
  await add("nostore", { storeId: null, to: `${tag("x")}@example.test`, kind: "trial_terms" });
  await prisma.supportQuestion.create({ data: { storeId, askedById: owner.id, subject: `Help changing store colours ${RUN}?`, body: "Can you?", createdAt: new Date(NOW.getTime() - DAY) } });
  await prisma.supportQuestion.create({ data: { storeId, askedById: owner.id, subject: `Answered one ${RUN}`, body: "x", status: "answered", createdAt: new Date(NOW.getTime() - 2 * DAY) } });
});

afterAll(async () => {
  const ids = [storeId, otherId].filter(Boolean);
  await prisma.emailOutbox.deleteMany({ where: { id: { in: Object.values(mail) } } });
  await prisma.crmCredit.deleteMany({ where: { storeId: { in: [...ids, tag("gone")] } } });
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: ids.map((i) => `s_${i}`) } } });
  await prisma.store.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, member.id, owner.id] } } });
});

beforeEach(() => {
  cleanup();
  signIn(admin);
});

describe("only Kgosi staff", () => {
  it("every new page and the CSV are a 404 for anyone else", async () => {
    for (const u of [member, null]) {
      signIn(u);
      expect(await nextError(CrmPayments(sp()))).toMatch(/404|NEXT_REDIRECT/);
      expect(await nextError(CrmEmails())).toMatch(/404|NEXT_REDIRECT/);
      expect(await nextError(CrmEmailFull({ params: Promise.resolve({ id: mail.sent }) }))).toMatch(/404|NEXT_REDIRECT/);
      const res = await paymentsCsv(new NextRequest("http://localhost/crm/payments/export"));
      expect(res.status).toBe(404);
    }
  });
});

describe("Billing", () => {
  it("draws this month, the failed charges, refunds and credits, add-ons and plans", async () => {
    render(await CrmPayments(sp()));
    expect(screen.getByRole("heading", { level: 1, name: "Payments and plans" })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("SAMPLE DATA");
    const row = screen.getByRole("rowheader", { name: `Crmbill Bakery ${RUN}` }).closest("tr")!;
    expect(within(row).getByText("Middle")).toBeInTheDocument();
    expect(within(row).getByText("R1,035")).toBeInTheDocument();
    expect(within(row).getByText("2")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "Email owner" })).toHaveAttribute("href", `/crm/stores/${storeId}?dialog=email`);
    expect(screen.getAllByText(/Credit by Test admin/).length).toBeGreaterThan(0);
    expect(screen.getByText("Own domain")).toBeInTheDocument();
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: /Money collected each month/ }).length).toBe(1);
    expect(screen.getByRole("link", { name: "6 months" })).toHaveAttribute("aria-current", "true");
  });
  it("12 months and the figures as a table", async () => {
    render(await CrmPayments(sp({ range: "12m", view: "table" })));
    expect(screen.getByRole("table", { name: "Money collected each month" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show the figures as a chart" })).toHaveAttribute("href", "/crm/payments?range=12m");
    expect(screen.getByRole("link", { name: "12 months" })).toHaveAttribute("aria-current", "true");
  });
  it("the data: next try counts from the last failed try", async () => {
    const d = await loadBilling("6m", NOW);
    const f = d.failed.find((x) => x.storeId === storeId)!;
    expect(f.tries).toBe(2);
    expect(f.nextTry.getTime()).toBe(NOW.getTime() - DAY + 3 * DAY);
    expect(d.collected).toHaveLength(6);
    expect(d.refundsCents).toBeGreaterThanOrEqual(103500);
    expect(d.planCounts.middle).toBeGreaterThanOrEqual(1);
    expect(d.failed.find((x) => x.storeId === otherId)?.storeName).toBe(`kgosi.shop/${tag("other")}`);
    expect(d.credits.find((x) => x.storeId === tag("gone"))?.storeName).toBe("A closed store");
  });
  it("the empty states, and one refund and one credit", async () => {
    const real = await loadBilling("6m", NOW);
    vi.mocked(loadBilling).mockResolvedValueOnce({ ...real, failed: [], credits: [], refundsCents: 0, creditsCents: 0, planCounts: {} });
    render(await CrmPayments({ searchParams: Promise.resolve({ view: ["chart"] }) }));
    expect(screen.getByText("No failed charges.")).toBeInTheDocument();
    expect(screen.getByText("Nothing refunded this month")).toBeInTheDocument();
    expect(screen.getAllByText("None this month")).toHaveLength(2);
    expect(screen.getAllByText("0 stores")).toHaveLength(2);
    cleanup();
    const one = real.credits.find((x) => x.kind === "credit")!;
    vi.mocked(loadBilling).mockResolvedValueOnce({ ...real, credits: [one, { ...one, id: "r", kind: "refund" }], refundsCents: 1, creditsCents: 1 });
    render(await CrmPayments(sp()));
    expect(screen.getByText("1 refund this month")).toBeInTheDocument();
    expect(screen.getByText("1 credit this month")).toBeInTheDocument();
  });
  it("the CSV is logged before it is sent and escapes every cell", async () => {
    const before = await prisma.crmAuditEntry.count({ where: { action: "export.downloaded", item: "Plan payments" } });
    const res = await paymentsCsv(new NextRequest("http://localhost/crm/payments/export"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/kgosi-plan-payments-/);
    expect(await res.text()).toContain(`"Crmbill Bakery ${RUN}"`);
    expect(await prisma.crmAuditEntry.count({ where: { action: "export.downloaded", item: "Plan payments" } })).toBe(before + 1);
    expect(planPaymentsCsv([{ number: 7, store: "=cmd", plan: "Starter", amountCents: 57500, paidAt: NOW, refundDue: true }])).toContain(`"KGB-0007","'=cmd","Starter","575.00"`);
  });
  it("the pure parts", () => {
    expect(parseBillingRange(["12m"])).toBe("12m");
    expect(parseBillingRange("x")).toBe("6m");
    expect(billingHref("6m", false)).toBe("/crm/payments");
    expect(billingHref("12m", true)).toBe("/crm/payments?range=12m&view=table");
    expect(niceStep(1_138_500, 100_000)).toBe(500_000);
    expect(niceStep(2)).toBe(1);
    expect(niceStep(0)).toBe(1);
    expect(niceStep(25)).toBe(10);
    expect(niceStep(6)).toBe(2);
    expect(randAxis(1_500_000)).toBe("R15k");
    expect(randAxis(250_000)).toBe("R2.5k");
    expect(randAxis(50_000)).toBe("R500");
    expect(yearLine(57500)).toBe("Or R5,750 a year: 12 months for the price of 10.");
    expect(planIncludes("starter")).toContain("Up to 150 products");
    const at = new Date("2026-12-15T10:00:00Z");
    const months = bucketMonths([{ at, v: 3 }, { at: new Date("2020-01-01T00:00:00Z"), v: 9 }], (x) => x.at, (x) => x.v, 6, at);
    expect(months.map((m) => m.short)).toEqual(["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(months.at(-1)!.value).toBe(3);
    expect(monthKey(monthsBack(at, 0))).toBe("2026-12");
    // As Billing.dc.html draws them: R15k at the top, the Jul bar at 73.7.
    const money = drawBillingBars(
      [567000, 688500, 783000, 891000, 1066500, 1138500].map((value, i) => ({ key: String(i), short: "M", long: "M", value })),
      620,
      true,
    );
    expect(money.ticks.map((t) => t.label)).toEqual(["R15k", "R10k", "R5k", "R0"]);
    expect(money.ticks.map((t) => t.y.toFixed(1))).toEqual(["16.0", "80.7", "145.3", "210.0"]);
    expect(money.bars[0].d.startsWith("M73.7,210.0 L73.7,140.7")).toBe(true);
    expect(money.last).toMatchObject({ text: "R11,385" });
    expect(money.last!.y.toFixed(1)).toBe("54.8");
    const fails = drawBillingBars([0, 1, 0, 1, 1, 2].map((value, i) => ({ key: String(i), short: "M", long: "M", value })), 400, false);
    expect(fails.ticks.map((t) => t.label)).toEqual(["3", "2", "1", "0"]);
    expect(fails.bars[0].d).toBe("");
    expect(fails.bars[1].d.startsWith("M114.0,210.0")).toBe(true);
    expect(drawBillingBars([], 400, false).last).toBeNull();
  });
});

describe("CE-emails", () => {
  it("lists every email with its store, status and time, and opens each in place", async () => {
    render(await CrmEmails());
    expect(screen.getByRole("heading", { level: 1, name: "Emails" })).toBeInTheDocument();
    expect(screen.getAllByText(`shop ${RUN} (sent by a store)`).length).toBe(3);
    expect(screen.getAllByText(`sent ${RUN}`).length).toBeGreaterThan(1);
    const dialog = screen.getByRole("dialog", { name: `Email preview: sent ${RUN}`, hidden: true });
    expect(dialog.textContent).toContain("From Kgosi support to Amahle · Delivered");
    expect(dialog.querySelector("iframe")?.getAttribute("sandbox")).toBe("");
    expect(within(dialog).getByRole("link", { name: "Open full size", hidden: true })).toHaveAttribute("href", `/crm/emails/${mail.sent}`);
    const reset = screen.getByRole("dialog", { name: `Email preview: reset ${RUN}`, hidden: true });
    expect(reset.textContent).toContain("Password reset emails hold a private sign-in link");
    expect(reset.textContent).not.toContain("secret link");
    expect(reset.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("dialog", { name: `Email preview: claim ${RUN}`, hidden: true }).textContent).toContain("This email holds a private link");
    expect(screen.getAllByText("Not sent").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Waiting").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain("SAMPLE DATA");
  });
  it("no emails yet", async () => {
    vi.mocked(listCrmEmails).mockResolvedValueOnce([]);
    render(await CrmEmails());
    expect(screen.getByText("No emails yet.")).toBeInTheDocument();
  });
  it("full size: the email in a sandbox, and a 404 for private or unknown ones", async () => {
    render(await CrmEmailFull({ params: Promise.resolve({ id: mail.sent }) }));
    expect(screen.getByTitle("The email as it was sent")).toHaveAttribute("sandbox", "");
    cleanup();
    render(await CrmEmailFull({ params: Promise.resolve({ id: mail.failed }) }));
    expect(screen.getByText(`Body failed`)).toBeInTheDocument();
    expect(await nextError(CrmEmailFull({ params: Promise.resolve({ id: mail.reset }) }))).toMatch(/404/);
    expect(await nextError(CrmEmailFull({ params: Promise.resolve({ id: "bad id!" }) }))).toMatch(/404/);
    expect(await nextError(CrmEmailFull({ params: Promise.resolve({ id: tag("nope") }) }))).toMatch(/404/);
  });
  it("names each email's sender and reader", async () => {
    const rows = await listCrmEmails();
    const by = (id: string) => rows.find((r) => r.id === id)!;
    expect(by(mail.shop).preview.meta).toMatch(/^From Crmbill Bakery .* to Thandi, a shopper · Delivered/);
    expect(by(mail.anon).preview.to).toBe("a shopper");
    expect(by(mail.failed).preview.meta).toContain("to the store owner · Not sent");
    expect(by(mail.nostore).storeName).toBe("Kgosi");
    expect(by(mail.nostore).sent).toBe("—");
    expect(await crmEmail(mail.sent, otherId)).toBeNull();
    expect((await crmEmail(mail.nostore))?.storeName).toBe("Kgosi");
    expect((await crmEmail(mail.other))?.storeName).toBe(`kgosi.shop/${tag("other")}`);
    expect(await crmEmail(tag("nope"))).toBeNull();
  });
  it("the words", () => {
    const at = new Date("2026-12-03T07:05:00Z");
    expect(sentWhen(at)).toBe("03 Dec, 09:05");
    expect(emailStatus({ sentAt: null, failedAt: null })).toBe("waiting");
    expect(recipientWords({ kind: "person", firstName: null })).toBe("the store owner");
    expect(recipientWords({ kind: "shopper", firstName: null })).toBe("a shopper");
    expect(emailTitle("Hi", { kind: "owner" })).toBe("Hi");
    expect(previewMeta("Kgosi", { kind: "owner" }, { sentAt: null, failedAt: null, createdAt: at })).toBe("From Kgosi to the store owner · Waiting 03 Dec, 09:05");
    expect(privateNote("owner_welcome", { sentAt: null })).toBeNull();
    expect(privateNote("owner_reset", { sentAt: null })).toBe("Password reset emails hold a private sign-in link, so Kgosi doesn't keep a copy.");
    expect(privateNote("owner_reset", { sentAt: new Date("2026-12-17T09:15:00Z") })).toContain("delivered on 17 Dec at 11:15.");
  });
  it("the preview opens from its label and closes from the scrim or the button", () => {
    const email = { id: "e1", title: "T", meta: "M", from: "F", to: "Y", subject: "S", html: null, text: "Plain", privateNote: null, fullHref: null };
    render(
      <>
        <PreviewLabel emailId="e1">Open it</PreviewLabel>
        <PreviewNone />
        <EmailPreview email={email} />
      </>,
    );
    expect(previewId("a b!c")).toBe("pv-abc");
    const radio = document.getElementById("pv-e1") as HTMLInputElement;
    fireEvent.click(screen.getByText("Open it"));
    expect(radio.checked).toBe(true);
    fireEvent.click(screen.getByLabelText("Close preview"));
    expect((document.getElementById("pv-none") as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("Plain")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open full size", hidden: true })).toBeNull();
  });
});

describe("support questions in the search and the alerts", () => {
  it("search lists them with Waiting or Answered", async () => {
    render(await CrmSearch(sp({ q: `Crmbill Bakery ${RUN}` })));
    expect(screen.getByRole("heading", { name: /^Support questions/ })).toBeInTheDocument();
    const open = screen.getByText(`Help changing store colours ${RUN}?`).closest("li")!;
    expect(within(open).getByText("Waiting")).toBeInTheDocument();
    expect(within(open).getByRole("link", { name: "Open question" }).getAttribute("href")).toMatch(/^\/crm\/support\?open=/);
    expect(screen.getByText(/^Support \(2\)$/)).toBeInTheDocument();
    const hits = await crmSearch(`Answered one ${RUN}`, await storesWithHealth(NOW, [storeId]));
    expect(hits.support[0].tag?.label).toBe("Answered");
  });
  it("alerts list a new question, Waiting while it is open", async () => {
    const alerts = await crmAlerts(await storesWithHealth(NOW, [storeId]), NOW);
    const q = alerts.filter((a) => a.title === "New support question");
    expect(q.map((a) => a.tag).sort()).toEqual(["waiting", null].sort());
    expect(q.find((a) => a.tag === "waiting")!.detail).toBe(`help changing store colours ${RUN}.`);
    render(await CrmAlerts(sp({ show: "all" })));
    expect(screen.getAllByText("New support question").length).toBeGreaterThan(0);
    expect(questionLine("Help?")).toBe("help");
    expect(questionLine("PayFast link")).toBe("PayFast link");
    expect(questionLine("A")).toBe("A");
  });
});

describe("CF-credit's drawn choice", () => {
  it("real radios and a checkbox under the drawn icons", () => {
    render(<CreditForm storeId="s1" closeHref="/x" start="credit" monthAmount="R575" payments={[{ number: "1", label: "KGB-0001", amount: "R575" }]} />);
    const credit = screen.getByRole("radio", { name: /Give credit/ });
    const refund = screen.getByRole("radio", { name: /Refund a charge/ });
    expect(credit).toBeChecked();
    expect(screen.getAllByText("radio_button_checked")).toHaveLength(1);
    fireEvent.click(refund);
    expect(refund).toBeChecked();
    const box = screen.getByRole("checkbox", { name: "Email the owner about this" });
    expect(box).toBeChecked();
    expect(screen.getByText("check_box")).toBeInTheDocument();
    fireEvent.click(box);
    expect(box).not.toBeChecked();
    expect(screen.getByText("check_box_outline_blank")).toBeInTheDocument();
  });
  it("keeps what was typed after a refused try", () => {
    formState.current = { status: "error", error: "Make this shorter.", values: { kind: "refund", amount: "R10", reason: "Why", payment: "1", email: false } };
    render(<CreditForm storeId="s1" closeHref="/x" start="credit" monthAmount="R575" payments={[{ number: "1", label: "KGB-0001", amount: "R575" }]} />);
    formState.current = null;
    expect(screen.getByRole("alert").textContent).toContain("Make this shorter.");
    expect(screen.getByRole("radio", { name: /Refund a charge/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Email the owner about this" })).not.toBeChecked();
    fireEvent.change(screen.getByRole("textbox", { name: /Amount/ }), { target: { value: " " } });
    expect(screen.getByRole("button", { name: "Refund R0" })).toBeInTheDocument();
  });
});
