// Step 18, the CRM's core half: every new page and action is Kgosi staff
// only (a plain 404 for anyone else), every write and sensitive read leaves
// one audit entry, emails go only to the store's own owners through the
// outbox, and a credit or refund is recorded without calling any payment
// service. Seeded test rows only; every row made here has the run's suffix.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "crm-core-test" }),
  cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined), set: (_n: string, v: string) => void (jar.value = v) }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// The PDF itself is drawn in lib/documents/pdf (tested in plan-documents); jsdom can't load its fonts.
vi.mock("@/lib/documents/pdf", () => ({ renderDocumentPdf: vi.fn(async () => Buffer.from("%PDF")) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw Object.assign(new Error(`NEXT_REDIRECT:${to}`), { digest: `NEXT_REDIRECT;replace;${to};307;` });
  }),
  notFound: vi.fn(() => {
    throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  }),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import CrmHome from "@/app/crm/page";
import CrmStores from "@/app/crm/stores/page";
import CrmAlerts from "@/app/crm/alerts/page";
import CrmSearch from "@/app/crm/search/page";
import ClientProfile from "@/app/crm/stores/[id]/page";
import CrmPlanPayments from "@/app/crm/stores/[id]/billing/page";
import { GET as planPdf } from "@/app/crm/stores/[id]/plan/[file]/route";
import * as profileActions from "@/app/crm/stores/[id]/actions";
import { markCrmAlertsReadAction } from "@/app/crm/alerts/actions";
import { addNote, cleanText, declineRefund, emailOwner, giveCredit, randToCents, resendReceipt, SEND_LIMIT } from "@/lib/crm/client-actions";
import { storesWithHealth } from "@/lib/crm/health-all";
import { crmRange, keyFigures, lastMonths, monthEnd, needsYou, prevMonth, trialToPaid } from "@/lib/crm/overview";
import { crmAlerts, groupCrmAlerts } from "@/lib/crm/alerts";
import { cleanSearch, crmSearch } from "@/lib/crm/search";
import { healthTag, lastPaidLabel, parseStoreTable, rowSpark, storeTable, storeTableHref } from "@/lib/crm/store-table";
import { drawBars } from "@/lib/crm/client";
import { planRefundedEmail, refundDeclinedEmail, storeClaimEmail } from "@/lib/email/crm-emails";
import { crmFrame } from "@/lib/crm/frame";
import type { CrmWho } from "@/lib/crm/staff";

const RUN = Math.random().toString(36).slice(2, 8);
const DAY = 86_400_000;
const NOW = new Date();
const tag = (t: string) => `crmcore-${t}-${RUN}`;
const who: CrmWho = { actor: { id: tag("staff"), name: "Test staff", role: "kgosi_admin" }, headers: null };

const admin = { id: tag("admin"), email: `${tag("admin")}@example.test`, name: "Test admin", role: "kgosi_admin" };
const member = { id: tag("member"), email: `${tag("member")}@example.test`, name: "Member", role: "member" };
const ownerUser = { id: tag("owner"), email: `${tag("owner")}@example.test`, name: "Amahle Test" };
const signIn = (u: typeof admin | typeof member | null) => {
  session.current = u ? { user: u } : null;
};

let bakery = "";
let quiet = "";
let paidNumber = 0;
let oldNumber = 0;

async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const props = (id: string, sp: Record<string, string> = {}) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve(sp) });

beforeAll(async () => {
  await prisma.user.createMany({ data: [admin, member, { ...ownerUser, role: "member" }].map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role })) });
  const b = await prisma.store.create({
    data: {
      name: `Crmcore Bakery ${RUN}`,
      slug: tag("bakery"),
      kind: "Food and drink",
      status: "open",
      createdAt: new Date(NOW.getTime() - 60 * DAY),
      members: { create: { userId: ownerUser.id, role: "owner" } },
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500, trialEndsAt: new Date(NOW.getTime() - 40 * DAY), cardAddedAt: new Date(NOW.getTime() - 55 * DAY), paidUntil: new Date(NOW.getTime() + 10 * DAY), chargeFailedAt: new Date(NOW.getTime() - 2 * DAY) } },
    },
  });
  bakery = b.id;
  const q = await prisma.store.create({ data: { name: `Crmcore Quiet ${RUN}`, slug: tag("quiet"), kind: "Other", status: "on_hold", pendingOwnerEmail: `${tag("new")}@example.test`, subscription: { create: { plan: "middle", status: "trialing", amountCents: 103500, trialEndsAt: new Date(NOW.getTime() + 3 * DAY) } } } });
  quiet = q.id;
  const p1 = await prisma.planPayment.create({ data: { storeId: bakery, plan: "starter", amountCents: 57500, periodStart: new Date(NOW.getTime() - 5 * DAY), periodEnd: new Date(NOW.getTime() + 25 * DAY), paidAt: new Date(NOW.getTime() - 5 * DAY), pfPaymentId: tag("pf1") } });
  const p0 = await prisma.planPayment.create({ data: { storeId: bakery, plan: "starter", amountCents: 57500, periodStart: new Date(NOW.getTime() - 50 * DAY), periodEnd: new Date(NOW.getTime() - 20 * DAY), paidAt: new Date(NOW.getTime() - 50 * DAY), pfPaymentId: tag("pf0") } });
  paidNumber = p1.number;
  oldNumber = p0.number;
  await prisma.paymentEvent.create({ data: { kind: "subscription", refId: `s_${bakery}`, valid: true, payload: { payment_status: "FAILED", amount_gross: "575.00" }, createdAt: new Date(NOW.getTime() - 2 * DAY) } });
  await prisma.storeOrder.create({ data: { storeId: bakery, reference: tag("o1"), status: "paid", totalCents: 42000, subtotalCents: 42000, email: "shopper@example.test", name: "Shopper", createdAt: new Date(NOW.getTime() - 3 * DAY) } });
});

afterAll(async () => {
  const ids = [bakery, quiet].filter(Boolean);
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.crmNote.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.crmCredit.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.store.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, member.id, ownerUser.id] } } });
});

beforeEach(() => {
  cleanup();
  signIn(admin);
  jar.value = undefined;
  resetRateLimits();
});

const audits = (storeId: string, action?: string) => prisma.crmAuditEntry.findMany({ where: { storeId, ...(action ? { action } : {}) }, orderBy: { number: "asc" } });

describe("only Kgosi staff", () => {
  const pages: Array<[string, () => Promise<unknown>]> = [
    ["stores", () => CrmStores({ searchParams: Promise.resolve({}) })],
    ["alerts", () => CrmAlerts({ searchParams: Promise.resolve({}) })],
    ["search", () => CrmSearch({ searchParams: Promise.resolve({ q: "bakery" }) })],
    ["profile", () => ClientProfile(props(bakery))],
    ["billing", () => CrmPlanPayments(props(bakery))],
  ];
  it("a member gets a plain 404 on every new page, and the home too", async () => {
    signIn(member);
    for (const [name, run] of pages) expect(await nextError(run()), name).toMatch(/404/);
    expect(await nextError(CrmHome({ searchParams: Promise.resolve({}) }))).toMatch(/404/);
  });
  it("a member's actions are refused before anything is written", async () => {
    signIn(member);
    const before = await prisma.crmAuditEntry.count({ where: { storeId: bakery } });
    const runs = [
      () => profileActions.addNoteAction(fd({ storeId: bakery, note: "x" })),
      () => profileActions.emailOwnerAction({ status: "idle" }, fd({ storeId: bakery, subject: "s", message: "m" })),
      () => profileActions.giveCreditAction({ status: "idle" }, fd({ storeId: bakery, kind: "credit", amount: "R10", reason: "r" })),
      () => profileActions.resendReceiptAction(fd({ storeId: bakery, number: String(paidNumber) })),
      () => profileActions.sendReminderAction(fd({ storeId: bakery })),
      () => markCrmAlertsReadAction(),
    ];
    for (const run of runs) expect(await nextError(run())).toMatch(/404/);
    expect(Object.keys(profileActions).sort()).toEqual(["addNoteAction", "emailOwnerAction", "giveCreditAction", "resendReceiptAction", "sendReminderAction"]);
    expect(await prisma.crmAuditEntry.count({ where: { storeId: bakery } })).toBe(before);
    expect(await prisma.crmNote.count({ where: { storeId: bakery } })).toBe(0);
  });
  it("the PDF is a 404 for a member, and logged for staff", async () => {
    const req = new NextRequest(`http://localhost/crm/stores/${bakery}/plan/x`);
    const file = `KGB-${String(paidNumber).padStart(4, "0")}.pdf`;
    signIn(member);
    expect((await planPdf(req, { params: Promise.resolve({ id: bakery, file }) })).status).toBe(404);
    signIn(admin);
    expect((await planPdf(req, { params: Promise.resolve({ id: bakery, file: "KGB-1.pdf" }) })).status).toBe(404);
    expect((await planPdf(req, { params: Promise.resolve({ id: quiet, file }) })).status).toBe(404);
    const res = await planPdf(req, { params: Promise.resolve({ id: bakery, file }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect((await audits(bakery, "export.downloaded")).at(-1)?.after).toBe(file);
  });
});

describe("the pages", () => {
  it("home: key figures, plan income and the stores that need you", async () => {
    render(await CrmHome({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(screen.getAllByText(`Crmcore Bakery ${RUN}`).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Paying stores").length).toBeGreaterThan(0);
    cleanup();
    render(await CrmHome({ searchParams: Promise.resolve({ range: "30d", view: "table" }) }));
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
  it("stores: health chips with counts, the plan picker and the table", async () => {
    render(await CrmStores({ searchParams: Promise.resolve({ show: "hold" }) }));
    expect(screen.getByText(`Crmcore Quiet ${RUN}`)).toBeInTheDocument();
    expect(screen.queryByText(`Crmcore Bakery ${RUN}`)).toBeNull();
    expect(screen.getByText("Invite sent")).toBeInTheDocument();
  });
  it("alerts: new ones, then marked as read in the cookie only", async () => {
    render(await CrmAlerts({ searchParams: Promise.resolve({}) }));
    expect(screen.getAllByText("Plan charge failed").length).toBeGreaterThan(0);
    const audit = await prisma.crmAuditEntry.count();
    expect(await nextError(markCrmAlertsReadAction())).toMatch(/NEXT_REDIRECT;replace;\/crm\/alerts/);
    expect(jar.value).toMatch(/^\d+$/);
    expect(await prisma.crmAuditEntry.count()).toBe(audit);
    cleanup();
    render(await CrmAlerts({ searchParams: Promise.resolve({ show: "all" }) }));
    expect(screen.getByText(/^All \(/)).toBeInTheDocument();
  });
  it("search: stores, owners and payments, with the words escaped", async () => {
    render(await CrmSearch({ searchParams: Promise.resolve({ q: `Crmcore Bakery ${RUN}` }) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(`Crmcore Bakery ${RUN}`);
    expect(screen.getByText(`The owner of Crmcore Bakery ${RUN}`)).toBeInTheDocument();
    expect(screen.getAllByText("Paid").length).toBeGreaterThan(0);
    cleanup();
    render(await CrmSearch({ searchParams: Promise.resolve({ q: "<script>" }) }));
    expect(document.body.innerHTML).not.toContain("<script>");
    cleanup();
    render(await CrmSearch({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { level: 1, name: "Search" })).toBeInTheDocument();
  });
  it("profile: health, plan, stage and notes, and opening it is logged", async () => {
    const before = (await audits(bakery, "profile.opened")).length;
    render(await ClientProfile(props(bakery)));
    expect(screen.getByRole("heading", { level: 1, name: `Crmcore Bakery ${RUN}` })).toBeInTheDocument();
    expect(screen.getAllByText("Payment failed").length).toBeGreaterThan(0);
    expect(screen.getByText("Needs help")).toBeInTheDocument();
    expect((await audits(bakery, "profile.opened")).length).toBe(before + 1);
    expect(await nextError(ClientProfile(props("bad id!")))).toMatch(/404/);
    expect(await nextError(ClientProfile(props(tag("nope"))))).toMatch(/404/);
  });
  it("profile dialogs and notes after an action", async () => {
    render(await ClientProfile(props(bakery, { dialog: "email" })));
    expect(screen.getByRole("dialog", { name: "Email the owner" })).toBeInTheDocument();
    cleanup();
    render(await ClientProfile(props(bakery, { dialog: "refund" })));
    expect(screen.getByRole("dialog", { name: "Give credit or refund" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Refund R575/ })).toBeInTheDocument();
    cleanup();
    render(await ClientProfile(props(bakery, { done: "credit", amount: "57500" })));
    expect(screen.getByRole("status").textContent).toContain("R575 credit given.");
    cleanup();
    render(await ClientProfile(props(bakery, { sent: "abc", to: "Amahle" })));
    expect(screen.queryByText("View email")).toBeNull();
    cleanup();
    const sent = await prisma.emailOutbox.create({ data: { to: ownerUser.email, storeId: bakery, kind: "owner_message", subject: "About your store colours", body: "Hi", html: "<p>Hi Amahle</p>", sentAt: NOW } });
    render(await ClientProfile(props(bakery, { sent: sent.id, to: "Amahle" })));
    // CI-emailed: View email opens the sent email in place, as drawn.
    expect(screen.getByText("View email").tagName).toBe("LABEL");
    const preview = screen.getByRole("dialog", { name: "Email preview: About your store colours", hidden: true });
    expect(preview.textContent).toContain("From Kgosi support to Amahle · Delivered");
    expect(preview.textContent).not.toContain("Open full size");
    await prisma.emailOutbox.delete({ where: { id: sent.id } });
  });
  it("plan payments: the invoice in place, and the note after sending it again", async () => {
    render(await CrmPlanPayments(props(bakery, { doc: `KGB-${String(paidNumber).padStart(4, "0")}`, sent: "KGR-0042", to: "Amahle" })));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send receipt to Amahle again/ })).toBeInTheDocument();
    expect(screen.getByRole("status").textContent).toContain("Receipt KGR-0042 sent to Amahle");
  });
});

describe("profile actions", () => {
  it("a note is saved with its audit entry; a long one is refused", async () => {
    expect(await addNote(bakery, "Owner bakes on weekends.", who)).toEqual({ ok: true });
    expect((await audits(bakery, "store.note_added")).at(-1)?.after).toBe("Owner bakes on weekends.");
    expect(await addNote(bakery, "x".repeat(1001), who)).toEqual({ ok: false, error: "Make this shorter." });
    expect(await addNote(bakery, "  ", who)).toMatchObject({ ok: false });
    expect(await addNote(tag("nope"), "hi", who)).toMatchObject({ ok: false });
    expect(await nextError(profileActions.addNoteAction(fd({ storeId: bakery, note: "From the form" })))).toContain("?done=note");
  });

  it("a credit is recorded, never charged: no payment service is called", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await giveCredit(bakery, { kind: "credit", amount: "R575", reason: "PayFast outage", email: false }, who);
    expect(res).toEqual({ ok: true, kind: "credit", amountCents: 57500, emailed: false });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect((await audits(bakery, "credit.given")).at(-1)).toMatchObject({ after: "Credit R575", note: "PayFast outage" });
    expect(await giveCredit(bakery, { kind: "credit", amount: "R600", reason: "x", email: false }, who)).toEqual({ ok: false, error: "No more than one month's plan." });
    expect(await giveCredit(bakery, { kind: "credit", amount: "abc", reason: "x", email: false }, who)).toMatchObject({ ok: false });
    expect(await giveCredit(bakery, { kind: "credit", amount: "R10", reason: "", email: false }, who)).toMatchObject({ ok: false });
    expect(await giveCredit(bakery, { kind: "bogus" }, who)).toMatchObject({ ok: false });
    expect(await giveCredit(quiet, { kind: "credit", amount: "R10", reason: "r".repeat(501), email: false }, who)).toEqual({ ok: false, error: "Make this shorter." });
  });

  it("a refund is only for a charge of the last 30 days, recorded, and the owner emailed", async () => {
    expect(await giveCredit(bakery, { kind: "refund", amount: "R575", reason: "Charged twice", email: true, payment: String(oldNumber) }, who)).toEqual({ ok: false, error: "Only for charges in the last 30 days." });
    const res = await giveCredit(bakery, { kind: "refund", amount: "R575", reason: "Charged twice", email: true, payment: String(paidNumber) }, who);
    expect(res).toEqual({ ok: true, kind: "refund", amountCents: 57500, emailed: true });
    const mail = await prisma.emailOutbox.findFirst({ where: { storeId: bakery, kind: "plan_refunded" } });
    expect(mail?.to).toBe(ownerUser.email);
    expect(mail?.subject).toBe("Your R575 Kgosi refund is on its way");
    expect((await audits(bakery, "plan.refunded")).at(-1)?.note).toBe("Charged twice");
    expect(await nextError(profileActions.giveCreditAction({ status: "idle" }, fd({ storeId: bakery, kind: "credit", amount: "R50", reason: "Goodwill" })))).toContain("?done=credit&amount=5000");
    expect(await profileActions.giveCreditAction({ status: "idle" }, fd({ storeId: bakery, kind: "credit", amount: "R5000", reason: "x" }))).toMatchObject({ status: "error" });
  });

  it("refunds recorded against one charge can't add up to more than the charge", async () => {
    // The last test refunded R575 of this R575 charge already.
    expect(await giveCredit(bakery, { kind: "refund", amount: "R1", reason: "Again", email: false, payment: String(paidNumber) }, who)).toEqual({ ok: false, error: "No more than the charge itself." });
    expect(await prisma.crmCredit.count({ where: { storeId: bakery, kind: "refund", paymentNumber: paidNumber } })).toBe(1);
  });

  it("two refunds sent at once that together go over the charge: only one is recorded", async () => {
    const pay = await prisma.planPayment.create({ data: { storeId: bakery, plan: "starter", amountCents: 57500, periodStart: new Date(NOW.getTime() - 1 * DAY), periodEnd: new Date(NOW.getTime() + 29 * DAY), paidAt: new Date(NOW.getTime() - 1 * DAY), pfPaymentId: tag("pfrace") } });
    try {
      const send = () => giveCredit(bakery, { kind: "refund", amount: "R300", reason: "Race", email: false, payment: String(pay.number) }, who);
      const results = await Promise.all([send(), send()]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      // The loser passed the first check and was stopped by the in-transaction recheck.
      expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "No more than the charge itself." }]);
      expect(await prisma.crmCredit.count({ where: { storeId: bakery, kind: "refund", paymentNumber: pay.number } })).toBe(1);
    } finally {
      await prisma.crmCredit.deleteMany({ where: { storeId: bakery, paymentNumber: pay.number } });
      await prisma.planPayment.delete({ where: { id: pay.id } });
    }
  });

  it("credits and refunds are rate limited per staff member", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < 10; i++) expect(await giveCredit(bakery, { kind: "credit", amount: "abc", reason: "x", email: false }, who)).toEqual({ ok: false, error: "Enter an amount in rand, like R575." });
      expect(await giveCredit(bakery, { kind: "credit", amount: "R10", reason: "x", email: false }, who)).toEqual({ ok: false, error: "Too many tries. Wait a minute, then try again." });
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
    }
  });

  it("a refund request is declined to the owner who asked, with the note", async () => {
    const req = await prisma.planRefundRequest.create({ data: { storeId: bakery, paymentId: (await prisma.planPayment.findFirstOrThrow({ where: { number: oldNumber } })).id, requestedBy: ownerUser.id, reason: "Please" } });
    expect(await declineRefund(bakery, "bad id!", "", who)).toMatchObject({ ok: false });
    expect(await declineRefund(bakery, req.id, "n".repeat(501), who)).toEqual({ ok: false, error: "Make this shorter." });
    expect(await declineRefund(bakery, req.id, "Your next payments are covered.", who)).toEqual({ ok: true });
    expect(await declineRefund(bakery, req.id, "again", who)).toMatchObject({ ok: false });
    const mail = await prisma.emailOutbox.findFirst({ where: { storeId: bakery, kind: "refund_declined" } });
    expect(mail?.to).toBe(ownerUser.email);
    expect(mail?.html).toContain("A note from Kgosi");
    expect((await prisma.planRefundRequest.findUniqueOrThrow({ where: { id: req.id } })).decision).toBe("declined");
    expect((await audits(bakery, "plan.refund_declined")).length).toBe(1);
  });

  it("an email to the owner goes through the outbox to the owners only, and is logged", async () => {
    const res = await emailOwner(bakery, "About your colours", "Hi Amahle,\nwhich green?", who);
    expect(res).toMatchObject({ ok: true, to: "Amahle" });
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: bakery, kind: "owner_message" } });
    expect(rows.map((r) => r.to)).toEqual([ownerUser.email]);
    expect(rows[0].html).toContain("Test staff, Kgosi support");
    expect((await audits(bakery, "owner.emailed")).at(-1)?.after).toBe("About your colours");
    expect(await emailOwner(bakery, "", "m", who)).toMatchObject({ ok: false, field: "subject" });
    expect(await emailOwner(bakery, "s", "", who)).toMatchObject({ ok: false, field: "message" });
    expect(await emailOwner(bakery, "s".repeat(121), "m", who)).toMatchObject({ field: "subject", error: "Make this shorter." });
    expect(await emailOwner(bakery, "s", "m".repeat(2001), who)).toMatchObject({ field: "message", error: "Make this shorter." });
    expect(await emailOwner(quiet, "s", "m", who)).toMatchObject({ ok: false, field: "send" });
    expect(await emailOwner(tag("nope"), "s", "m", who)).toMatchObject({ ok: false });
  });

  it("the email form keeps the words when sending fails, and stops after the limit", async () => {
    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("down"));
    const failed = await profileActions.emailOwnerAction({ status: "idle" }, fd({ storeId: bakery, subject: "Kept", message: "Kept too" }));
    spy.mockRestore();
    expect(failed).toEqual({ status: "failed", subject: "Kept", message: "Kept too" });
    expect(await profileActions.emailOwnerAction({ status: "idle" }, fd({ storeId: bakery, subject: "", message: "m" }))).toMatchObject({ status: "invalid", field: "subject" });
    process.env.RATE_LIMIT = "on";
    try {
      let last: Awaited<ReturnType<typeof emailOwner>> | null = null;
      for (let i = 0; i <= SEND_LIMIT.limit; i += 1) last = await emailOwner(bakery, "s", "m", { ...who, actor: { ...who.actor, id: tag("limit") } });
      expect(last).toMatchObject({ ok: false, field: "send", error: "Too many tries. Wait a minute, then try again." });
      for (let i = 0; i <= SEND_LIMIT.limit; i += 1) await resendReceipt(bakery, paidNumber, { ...who, actor: { ...who.actor, id: tag("limit") } });
      expect(await resendReceipt(bakery, paidNumber, { ...who, actor: { ...who.actor, id: tag("limit") } })).toMatchObject({ ok: false, error: /Too many/ });
    } finally {
      delete process.env.RATE_LIMIT;
    }
    expect(await nextError(profileActions.emailOwnerAction({ status: "idle" }, fd({ storeId: bakery, subject: "Hello", message: "There" })))).toMatch(/\?sent=.+&to=Amahle/);
  });

  it("a receipt is sent again to the owners, and logged", async () => {
    const res = await resendReceipt(bakery, paidNumber, who);
    expect(res).toMatchObject({ ok: true, to: "Amahle" });
    expect([...new Set((await prisma.emailOutbox.findMany({ where: { storeId: bakery, kind: "plan_receipt_resent" } })).map((r) => r.to))]).toEqual([ownerUser.email]);
    expect((await audits(bakery, "receipt.resent")).at(-1)?.after).toMatch(/^KGR-/);
    expect(await resendReceipt(bakery, 0, who)).toMatchObject({ ok: false });
    expect(await resendReceipt(quiet, paidNumber, who)).toMatchObject({ ok: false });
    expect(await nextError(profileActions.resendReceiptAction(fd({ storeId: bakery, number: String(paidNumber) })))).toMatch(/billing\?sent=KGR-/);
    expect(await nextError(profileActions.resendReceiptAction(fd({ storeId: bakery, number: "0" })))).toMatch(/billing\?error=resend/);
    expect(await nextError(profileActions.resendReceiptAction(fd({ storeId: "bad id!", number: "1" })))).toMatch(/404/);
  });
});

describe("the parts", () => {
  it("overview figures and months", async () => {
    expect(prevMonth("2026-01")).toBe("2025-12");
    expect(lastMonths("2026-03", 3)).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(monthEnd("2026-12").toISOString()).toBe("2026-12-31T21:59:59.999Z");
    expect(crmRange("7d")).toBe("7d");
    expect(crmRange(["x"])).toBe("12m");
    const stores = await storesWithHealth(NOW, [bakery, quiet]);
    expect(trialToPaid([], [], NOW)).toBeNull();
    const figs = keyFigures(stores, [{ storeId: bakery, amountCents: 57500, paidAt: NOW }], NOW);
    expect(figs.map((f) => f.kick)).toEqual(["Paying stores", "On trial", "Trial to paid", "Need attention"]);
    expect(needsYou(stores).length).toBe(2);
  });
  it("store table helpers", async () => {
    const stores = await storesWithHealth(NOW, [bakery, quiet]);
    const p = parseStoreTable({ show: "risk", plan: "starter", page: "x" });
    expect(p).toEqual({ show: "risk", plan: "starter", tag: "", page: 1 });
    expect(parseStoreTable({ show: "nope", plan: "gold", page: "3" })).toEqual({ show: "all", plan: "", tag: "", page: 3 });
    expect(storeTableHref(p, { page: 2 })).toBe("/crm/stores?show=risk&plan=starter&page=2");
    expect(storeTableHref({ show: "all", plan: "", tag: "", page: 1 })).toBe("/crm/stores");
    const t = storeTable(stores, { show: "all", plan: "", tag: "", page: 9 });
    expect(t.page).toBe(1);
    for (const chip of ["healthy", "attention", "risk", "trial", "hold"] as const) storeTable(stores, { show: chip, plan: "", tag: "", page: 1 });
    expect(stores.map(healthTag).sort()).toEqual(["hold", "risk"]);
    expect(lastPaidLabel(null)).toBe("None yet");
    expect(lastPaidLabel(NOW, NOW)).toBe("Today");
    expect(lastPaidLabel(new Date(NOW.getTime() - DAY), NOW)).toBe("Yesterday");
    expect(rowSpark([1, 1, 1, 1, 1, 1, 1, 1]).end.y).toBe(24);
    expect(rowSpark([0, 1, 2, 3, 4, 5, 6, 7]).end).toEqual({ x: 93, y: 4 });
  });
  it("alerts and search helpers", async () => {
    const stores = await storesWithHealth(NOW, [bakery, quiet]);
    const alerts = await crmAlerts(stores, NOW);
    expect(alerts.some((a) => a.title.startsWith("Trial ends"))).toBe(true);
    expect(alerts.some((a) => a.title === "Plan charge paid")).toBe(true);
    const g = groupCrmAlerts(alerts, new Date(Date.now() + 1000), NOW);
    expect(g.unread).toBe(0);
    expect(groupCrmAlerts(alerts, null, NOW).unread).toBe(alerts.length);
    expect(groupCrmAlerts(alerts, new Date(0), NOW, true).all).toBe(alerts.length);
    expect(cleanSearch(["  a\u0000b  "])).toBe("a b");
    expect(cleanSearch(5)).toBe("");
    expect(cleanSearch("x".repeat(300)).length).toBe(100);
    expect((await crmSearch("", stores)).stores).toEqual([]);
    const byNumber = await crmSearch(`KGB-${String(paidNumber).padStart(4, "0")}`, stores);
    expect(byNumber.payments.length).toBeGreaterThan(0);
  });
  it("money and text checks", () => {
    expect(randToCents("R1,035")).toBe(103500);
    expect(randToCents("575.5")).toBe(57550);
    expect(randToCents("R-5")).toBeNull();
    expect(randToCents(5)).toBeNull();
    expect(cleanText("a\r\nb\u0007", 10)).toBe("a\nb");
    expect(cleanText(1, 10)).toBeNull();
    const bars = drawBars([0, 2, 4, 6, 8, 1, 0, 3]);
    expect(bars.bars[0].d).toBe("");
    expect(bars.ticks[0].value).toBe(8);
  });
  it("the emails", () => {
    const site = "https://kgosi.shop";
    const claim = storeClaimEmail({ name: "", storeName: "Kgosi demo: Streetwear", slug: "streetwear", link: "https://kgosi.shop/dashboard/claim?t=x" }, site);
    expect(claim.subject).toBe("Your Kgosi store is ready for you");
    expect(claim.html).toContain("Your store is ready for you.");
    expect(storeClaimEmail({ name: "Amahle D", storeName: "S", slug: "s", link: "https://kgosi.shop/c" }, site).html).toContain("ready for you, Amahle.");
    const refunded = planRefundedEmail({ name: "Amahle", storeName: "S", slug: "s", plan: "middle", amountCents: 103500, paidAt: new Date("2026-12-30T08:00:00Z") }, site);
    expect(refunded.text).toContain("Kgosi refunded R1,035 for your Middle plan payment on 30 December.");
    const declined = refundDeclinedEmail({ name: "Amahle", storeName: "S", plan: "middle", amountCents: 103500, paidAt: new Date("2026-12-30T08:00:00Z"), askedAt: new Date("2027-02-03T08:00:00Z"), note: "" }, site);
    expect(declined.html).not.toContain("A note from Kgosi");
    expect(declined.text).toContain("You asked on 3 February for a refund of R1,035");
  });
  it("the frame names the CRM, never admin", () => {
    const f = crmFrame({ name: "", email: "t@example.test", role: "kgosi_admin" }, "/crm/payments", "Payments");
    expect(f.kicker).toBe("Kgosi CRM");
    expect(f.person).toEqual({ name: "t@example.test", role: "Kgosi admin" });
    expect(f.phoneCurrent).toBe("/crm/payments");
    expect(crmFrame({ name: "T", email: "t", role: "member" }, "/crm/emails", "E").phoneCurrent).toBe("/crm/users");
  });
});
