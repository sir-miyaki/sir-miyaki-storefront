// Step 18: CF-done (the Plan panel after a credit), CF-remind (Send payment
// reminder, the plan-failed email again) and the client profile crumbs.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "crm-cf-test" }),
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

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import ClientProfile from "@/app/crm/stores/[id]/page";
import CrmPlanPayments from "@/app/crm/stores/[id]/billing/page";
import * as profileActions from "@/app/crm/stores/[id]/actions";
import { sendPaymentReminder, SEND_LIMIT } from "@/lib/crm/client-actions";
import { addMonth, shortDay } from "@/lib/crm/client";
import type { CrmWho } from "@/lib/crm/staff";
import { needLine, needsToday, whenShort } from "@/lib/crm/overview";
import type { StoreWithHealth } from "@/lib/crm/health-all";

const RUN = Math.random().toString(36).slice(2, 8);
const t = (s: string) => `crmcf-${s}-${RUN}`;
const DAY = 86_400_000;
const NOW = new Date();
const who: CrmWho = { actor: { id: t("staff"), name: "Test staff", role: "kgosi_admin" }, headers: null };
const admin = { id: t("admin"), email: `${t("admin")}@example.test`, name: "Test admin", role: "kgosi_admin" };
const owner = { id: t("owner"), email: `${t("owner")}@example.test`, name: "Amahle Test" };
let store = "";
let plain = "";
const props = (id: string, sp: Record<string, string> = {}) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve(sp) });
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

beforeAll(async () => {
  await prisma.user.createMany({ data: [{ ...admin }, { ...owner, role: "member" }] });
  const failedAt = new Date(NOW.getTime() - 2 * DAY);
  const s = await prisma.store.create({
    data: {
      name: `Crmcf Bakery ${RUN}`,
      slug: t("bakery"),
      kind: "Other",
      status: "open",
      members: { create: { userId: owner.id, role: "owner" } },
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500, trialEndsAt: new Date(NOW.getTime() - 40 * DAY), cardAddedAt: new Date(NOW.getTime() - 55 * DAY), paidUntil: failedAt, chargeFailedAt: failedAt } },
    },
  });
  store = s.id;
  await prisma.paymentEvent.create({ data: { kind: "subscription", refId: `s_${store}`, valid: true, payload: { payment_status: "FAILED", amount_gross: "575.00" }, createdAt: failedAt } });
  const p = await prisma.store.create({ data: { name: `Crmcf Plain ${RUN}`, slug: t("plain"), kind: "Other", status: "open", subscription: { create: { plan: "starter", status: "active", amountCents: 57500, trialEndsAt: new Date(NOW.getTime() - 40 * DAY) } } } });
  plain = p.id;
});

afterAll(async () => {
  const ids = [store, plain].filter(Boolean);
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.crmCredit.deleteMany({ where: { storeId: { in: ids } } });
  await prisma.paymentEvent.deleteMany({ where: { refId: `s_${store}` } });
  await prisma.store.deleteMany({ where: { id: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, owner.id] } } });
});

beforeEach(() => {
  cleanup();
  session.current = { user: admin };
  resetRateLimits();
});

describe("CF-done, CF-remind and the crumbs", () => {
  it("the crumbs read as drawn", async () => {
    render(await ClientProfile(props(store)));
    expect(screen.getByText("Stores / Client profile")).toBeTruthy();
    cleanup();
    render(await CrmPlanPayments(props(store)));
    expect(screen.getByText("Stores / Client profile / Plan payments")).toBeTruthy();
  });

  it("before a credit: Change plan, no reminder button", async () => {
    render(await ClientProfile(props(store)));
    expect(screen.getByText("Change plan")).toBeTruthy();
    expect(screen.queryByText("Send payment reminder")).toBeNull();
    expect(screen.getByText("Card added")).toBeTruthy();
  });

  it("after a full month's credit: the panel and buttons of CF-done", async () => {
    const credit = await prisma.crmCredit.create({ data: { storeId: store, kind: "credit", amountCents: 57500, reason: "Sorry", byId: who.actor.id, byName: "Test staff" } });
    render(await ClientProfile(props(store, { done: "credit", amount: "57500" })));
    expect(screen.getByText("Covered by credit")).toBeTruthy();
    expect(screen.getByText(`R575, used on ${shortDay(credit.createdAt)}`)).toBeTruthy();
    expect(screen.queryByText("Card added")).toBeNull();
    expect(screen.queryByText(/Trial ended/)).toBeNull();
    expect(screen.queryByText("Change plan")).toBeNull();
    expect(screen.queryByText("All payments")).toBeNull();
    for (const b of ["Send payment reminder", "Give credit", "Refund a charge"]) expect(screen.getByText(b)).toBeTruthy();
    expect(screen.getByText("R575 credit given.")).toBeTruthy();
    expect(screen.getAllByText("Starter, R575 a month").length).toBeGreaterThan(0);
    cleanup();
    render(await ClientProfile(props(store, { dialog: "remind" })));
    const dialog = screen.getByRole("dialog", { name: "Send this reminder?" });
    expect(dialog.textContent).toContain("To: the store owner · Subject: Your R575 plan payment didn’t go through");
    expect(dialog.textContent).toContain("Update your card");
    expect(dialog.textContent).not.toContain("http");
    expect(screen.getByRole("button", { name: "Send to owner" })).toBeTruthy();
    cleanup();
    render(await ClientProfile(props(store, { done: "reminder" })));
    expect(screen.getByText("Reminder sent to the owner")).toBeTruthy();
    cleanup();
    render(await ClientProfile(props(store, { error: "reminder" })));
    expect(screen.getByText("The reminder wasn't sent. Try again in a minute.")).toBeTruthy();
  });

  it("Send payment reminder: the plan-failed email to the owners, logged, limited, staff only", async () => {
    expect(await sendPaymentReminder(plain, who)).toEqual({ ok: false, error: "No failed plan charge to remind about." });
    expect(await nextError(profileActions.sendReminderAction(fd({ storeId: store })))).toContain(`/crm/stores/${store}?done=reminder`);
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: store, kind: "plan_failed_reminder" } });
    expect(rows.map((r) => r.to)).toEqual([owner.email]);
    expect(await prisma.crmAuditEntry.count({ where: { storeId: store, action: "payment.reminder_sent" } })).toBe(1);
    expect(await nextError(profileActions.sendReminderAction(fd({ storeId: plain })))).toContain(`/crm/stores/${plain}?error=reminder`);
    const ownerless = await prisma.store.create({ data: { name: `Crmcf Ownerless ${RUN}`, slug: t("ownerless"), kind: "Other", status: "open", subscription: { create: { plan: "starter", status: "active", amountCents: 57500, trialEndsAt: NOW, cardAddedAt: NOW, chargeFailedAt: NOW } } } });
    expect(await sendPaymentReminder(ownerless.id, who)).toEqual({ ok: false, error: "This store has no owner yet." });
    await prisma.store.delete({ where: { id: ownerless.id } });
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < SEND_LIMIT.limit + 1; i++) await sendPaymentReminder(store, who);
      expect(await sendPaymentReminder(store, who)).toMatchObject({ ok: false, error: "Too many tries. Wait a minute, then try again." });
    } finally {
      delete process.env.RATE_LIMIT;
    }
    session.current = { user: { ...admin, role: "member" } };
    expect(await nextError(profileActions.sendReminderAction(fd({ storeId: store })))).toMatch(/404/);
  });

  it("a month on, kept inside the month", () => {
    expect(addMonth(new Date("2026-12-15T04:00:00Z")).toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(addMonth(new Date("2027-01-31T10:00:00Z")).toISOString().slice(0, 10)).toBe("2027-02-28");
  });

  it("Needs you today: the drawn short lines, from the data", async () => {
    const now = new Date("2026-12-17T08:00:00Z"); // a Thursday
    expect(whenShort(new Date("2026-12-19T08:00:00Z"), now)).toBe("Saturday");
    expect(whenShort(new Date("2026-12-17T12:00:00Z"), now)).toBe("today");
    expect(whenShort(new Date("2026-12-18T12:00:00Z"), now)).toBe("tomorrow");
    expect(whenShort(new Date("2027-01-03T08:00:00Z"), now)).toBe("on 3 Jan");
    const mk = (reasons: Array<{ check: string; severity: string; finding: string }>, sub: Record<string, unknown> | null, verdict = "At risk") =>
      ({ store: { id: "x", name: "S", slug: "s", subscription: sub }, health: { verdict, reasons }, lastPaidOrderAt: null, ownerLastActiveAt: null, planEvents: [] }) as unknown as StoreWithHealth;
    const failed = needLine(mk([{ check: "Charges", severity: "risk", finding: "f" }], { chargeFailedAt: new Date("2026-12-15T04:00:00Z") }), now);
    expect(failed).toMatchObject({ icon: "credit_card_off", line: "Plan charge failed on 15 Dec.", phoneLine: "Plan charge failed on 15 Dec." });
    const trial = needLine(mk([{ check: "Plan", severity: "attention", finding: "f" }], { status: "trialing", cardAddedAt: null, trialEndsAt: new Date("2026-12-19T08:00:00Z"), createdAt: new Date("2026-12-05T08:00:00Z") }, "Needs attention"), now);
    expect(trial).toMatchObject({ icon: "hourglass_bottom", line: "Trial ends Saturday and no card has been added yet.", phoneLine: "Trial ends Saturday with no card added." });
    const ended = needLine(mk([{ check: "Plan", severity: "risk", finding: "Ended." }], { status: "trialing", cardAddedAt: null, trialEndsAt: new Date("2026-12-10T08:00:00Z"), createdAt: new Date("2026-11-26T08:00:00Z") }), now);
    expect(ended.line).toBe("Ended.");
    const help = needLine(mk([], null, "Healthy"), now, { subject: "Help changing store colours?" });
    expect(help).toMatchObject({ icon: "support_agent", line: "The owner asked for help changing store colours.", phoneLine: "Owner asked for help changing store colours." });
    expect(needLine(mk([], null, "Healthy"), now, { subject: "Where is my payout?" }).line).toBe("The owner asked: where is my payout.");
    expect(needLine(mk([{ check: "Mystery", severity: "risk", finding: "M" }], null), now)).toMatchObject({ icon: "error", line: "M" });
    expect(needLine(mk([], null, "Healthy"), now)).toMatchObject({ line: "" });
    expect(await needsToday([], now)).toEqual([]);
  });
});
