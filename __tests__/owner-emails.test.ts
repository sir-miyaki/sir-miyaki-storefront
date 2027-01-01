// Build plan step 2, the owner emails approved 28 Dec 2026: EM-owner-confirm,
// EM-owner-welcome, EM-trial-start, EM-trial-reminder, EM-plan-failed,
// EM-plan-cancelled and EM-refund-asked. Words are checked against the
// designs' samples; triggers against the shared test DB (rows carry a random
// suffix and are removed in afterAll). Nothing is ever sent: emails are only
// queued in EmailOutbox.
import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { cancelPlan, refreshTrialReminder } from "@/lib/billing";
import { auth, confirmLink } from "@/lib/kgosi-auth";
import {
  dayMonth,
  firstName,
  fullDay,
  ownerConfirmEmail,
  ownerWelcomeEmail,
  planCancelledEmail,
  planCancelledPayfastEmail,
  planCancelledTrialEmail,
  planFailedEmail,
  queueOwnerConfirm,
  queueOwnerWelcome,
  queuePlanCancelled,
  queuePlanFailed,
  queueRefundAsked,
  refundAskedEmail,
  trialReminderEmail,
  trialStartEmail,
} from "@/lib/email/owner-emails";

const SITE = "https://kgosi.shop";
const SUF = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
const userIds: string[] = [];
const emails: string[] = [];
const DAY = 86_400_000;
// 08:00 in South Africa on the designs' days.
const at = (iso: string) => new Date(`${iso}T06:00:00Z`);
const SAMPLE = { name: "Amahle Dlamini", storeName: "Kgosi demo: Streetwear", slug: "streetwear", plan: "middle", amountCents: 103500 };

function parts(html: string): string[] {
  return [...html.matchAll(/<(?:p|h1|a)[^>]*>([^<]*)</g)].map((m) => m[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
}

async function makeOwner(tag: string, name = "Amahle Dlamini") {
  const id = `oe-${tag}-${SUF}`;
  const email = `${id}@example.test`;
  await prisma.user.create({ data: { id, email, name, role: "member" } });
  userIds.push(id);
  return { id, email, name };
}

async function makeStore(tag: string, ownerId: string, sub: Record<string, unknown> = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `oe-${tag}-${SUF}`,
      name: `Oe ${tag}`,
      members: { create: { userId: ownerId, role: "owner" } },
      subscription: { create: { plan: "middle", status: "active", amountCents: 103500, trialEndsAt: new Date(Date.now() - 5 * DAY), cardAddedAt: new Date(Date.now() - 19 * DAY), ...sub } },
    },
  });
  storeIds.push(store.id);
  return store;
}

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { OR: [{ storeId: { in: storeIds } }, { to: { in: emails } }] } });
  await prisma.planPayment.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

const FOOT = "You keep 100% of your sales. Kgosi only charges for your plan. You&#39;re getting this because you have a store on Kgosi.";
describe("the words, as drawn", () => {
  it("EM-owner-confirm", () => {
    const e = ownerConfirmEmail({ name: "Amahle", email: "amahle@example.com", url: `${SITE}/api/kauth/verify-email?token=t` }, SITE);
    expect(e.subject).toBe("Confirm your email for Kgosi");
    expect(parts(e.html)).toEqual([
      "Your Kgosi account",
      "Confirm your email, Amahle.",
      "You’re signing up for Kgosi with amahle@example.com. Confirm that it’s yours, so your receipts and sign-in links reach you.",
      "Confirm my email",
      "The link works for 24 hours. Didn’t sign up? Ignore this email and nothing happens.",
    ]);
    expect(e.html).toContain("You get this email because someone signed up for Kgosi with this address.");
    expect(e.html).toContain("/email/kgosi-seal.png");
    expect(e.html).not.toContain("Johannesburg");
    expect(e.text).toContain("Confirm my email: https://kgosi.shop/api/kauth/verify-email?token=t");
  });

  it("EM-owner-welcome", () => {
    const e = ownerWelcomeEmail(SAMPLE, SITE);
    expect(e.subject).toBe("Welcome to Kgosi, your store is ready");
    expect(parts(e.html)).toEqual([
      "Kgosi · Welcome",
      "Welcome to Kgosi, Amahle. Your store is ready.",
      "Kgosi demo: Streetwear is set up at kgosi.shop/streetwear. Shoppers can’t buy yet: add your first product and link PayFast or Paystack, then share your store.",
      "Open your dashboard",
      "Kgosi takes no cut of your sales. You keep 100% of what shoppers pay you.",
    ]);
    expect(e.html).toContain('href="https://kgosi.shop/dashboard/streetwear"');
    expect(e.html).toContain("You get this email because you made a store on Kgosi.");
  });

  const trial = { ...SAMPLE, planHref: `${SITE}/dashboard/streetwear/settings/plan`, end: at("2026-12-30") };

  it("EM-trial-start", () => {
    const e = trialStartEmail(trial, SITE, 7);
    expect(e.subject).toBe("Your Kgosi free trial for Kgosi demo: Streetwear");
    expect(parts(e.html)).toEqual([
      "Your Kgosi trial",
      "Your free trial has started, Amahle.",
      "Your 14-day free trial ends on 30 December 2026. Kgosi takes no cut of your sales, during the trial or after it.",
      "Unless you cancel before then, your card is charged R1,035 for the Middle plan on 30 December 2026, and then every month on that day.",
      "We’ll email you a reminder with a cancel link on 23 December 2026.",
      "See your plan",
      "You can cancel any time from your dashboard. If you’re charged and change your mind, ask for a refund within 30 days.",
    ]);
    expect(e.html).toContain(FOOT);
  });

  it("EM-trial-reminder", () => {
    const e = trialReminderEmail(trial, SITE, 7);
    expect(e.subject).toBe("Your Kgosi trial ends on 30 December 2026");
    expect(parts(e.html)).toEqual([
      "Your Kgosi trial",
      "Your free trial ends in 7 days, Amahle.",
      "Your free trial for Kgosi demo: Streetwear ends on 30 December 2026.",
      "On that day your card is charged R1,035 for the Middle plan, then monthly. You don’t need to do anything to keep your store open.",
      "See your plan",
      "Want a different plan, or to stop? Change it before 30 December and nothing is charged.",
    ]);
    expect(e.html).toContain(FOOT);
  });

  it("EM-plan-failed", () => {
    const e = planFailedEmail({ ...SAMPLE, failedAt: at("2027-01-30") }, SITE);
    expect(e.subject).toBe("Your R1,035 plan payment didn’t go through");
    expect(parts(e.html)).toEqual([
      "Kgosi · Plan payment",
      "Your plan payment didn’t go through, Amahle.",
      "PayFast couldn’t take R1,035 for your Middle plan on 30 January.",
      "Your store is still open. If your card has changed, update it on PayFast.",
      "Update your card",
      "If it still fails on 9 February, your store goes on hold. Nothing is deleted, and it opens again as soon as you pay.",
    ]);
    expect(e.html).toContain(`${FOOT} We never ask for your card number by email. Enter card details only on PayFast’s own page.`);
    // The button lands on the Plan tab (OS-plan-failed), as cardAdded's links do.
    expect(e.html).toContain('href="https://kgosi.shop/dashboard/streetwear/settings/plan"');
  });

  it("EM-plan-cancelled", () => {
    const e = planCancelledEmail({ ...SAMPLE, cancelledAt: at("2027-01-12"), openUntil: at("2027-01-30") }, SITE);
    expect(e.subject).toBe("Your Kgosi plan is cancelled");
    expect(parts(e.html)).toEqual([
      "Kgosi · Plan cancelled",
      "Your plan is cancelled, Amahle.",
      "You cancelled the Middle plan for Kgosi demo: Streetwear on 12 January. Your store stays open until 30 January, the end of the month you paid for, then goes on hold. No more money is taken.",
      "Changed your mind? You can reopen your store with the same products and orders at any time.",
      "See your plan",
      "Paid in the last 30 days? You can ask for a refund of a plan charge within 30 days of paying it.",
    ]);
    expect(e.html).toContain(FOOT);
  });

  it("EM-plan-cancelled-trial", () => {
    const e = planCancelledTrialEmail({ ...SAMPLE, cancelledAt: at("2026-12-20"), trialEnd: at("2026-12-31") }, SITE);
    expect(e.subject).toBe("Your Kgosi plan is cancelled");
    expect(parts(e.html)).toEqual([
      "Kgosi · Plan cancelled",
      "Your plan is cancelled, Amahle.",
      "You cancelled the Middle plan for Kgosi demo: Streetwear on 20 December, during your free trial. Nothing was charged, and nothing will be.",
      "Your store goes on hold on 31 December, when the trial ends. Nothing is deleted.",
      "Changed your mind? You can reopen your store with the same products and orders at any time.",
      "See your plan",
    ]);
    expect(e.html).toContain(FOOT);
    expect(e.html).toContain('href="https://kgosi.shop/dashboard/streetwear/settings/plan"');
  });

  it("EM-plan-cancelled-payfast", () => {
    const e = planCancelledPayfastEmail({ ...SAMPLE, cancelledAt: at("2027-01-12"), openUntil: at("2027-01-30") }, SITE);
    expect(e.subject).toBe("Your Kgosi plan is cancelled");
    expect(parts(e.html)).toEqual([
      "Kgosi · Plan cancelled",
      "Your plan is cancelled, Amahle.",
      "Your Middle plan for Kgosi demo: Streetwear was cancelled on PayFast on 12 January, so no more money is taken.",
      "Your store stays open until 30 January, the end of the month you paid for, then goes on hold. Nothing is deleted.",
      "Didn’t mean to cancel? Start your plan again before 30 January and your store stays open.",
      "See your plan",
      "Paid in the last 30 days? You can ask for a refund of a plan charge within 30 days of paying it.",
    ]);
    expect(e.html).toContain(FOOT);
  });

  it("EM-refund-asked", () => {
    const e = refundAskedEmail({ ...SAMPLE, paidAt: at("2026-12-30") }, SITE);
    expect(e.subject).toBe("We’ve got your refund request");
    expect(parts(e.html)).toEqual([
      "Kgosi · Refund request",
      "We’ve got your refund request, Amahle.",
      "You asked for a refund of R1,035, your Middle plan payment on 30 December. Kgosi replies by email within 2 working days.",
      "Approved refunds go back to your card through PayFast.",
    ]);
    expect(e.html).not.toContain("<a ");
    expect(e.text.split("\n\n")[0]).toBe("Kgosi");
  });

  it("helpers", () => {
    expect(fullDay(new Date("2026-12-29T22:30:00Z"))).toBe("30 December 2026");
    expect(dayMonth(new Date("2027-01-01T21:59:00Z"))).toBe("1 January");
    expect(firstName("  ", "Shop")).toBe("Shop");
    expect(firstName(null, "Shop")).toBe("Shop");
  });
});

describe("when each email is queued", () => {
  it("sign-up: Better Auth's link, signed and for 24 hours, lands on email-confirmed", async () => {
    const opts = auth.options.emailVerification!;
    expect(opts.sendOnSignUp).toBe(true);
    expect(opts.expiresIn).toBe(86_400);
    const to = `oe-confirm-${SUF}@example.test`;
    emails.push(to);
    await opts.sendVerificationEmail!(
      { user: { id: "u", email: to, name: "Amahle", emailVerified: false, createdAt: new Date(), updatedAt: new Date() }, url: `${SITE}/api/kauth/verify-email?token=abc&callbackURL=%2F`, token: "abc" }
    );
    const rows = await prisma.emailOutbox.findMany({ where: { to } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "owner_confirm", subject: "Confirm your email for Kgosi", storeId: null });
    expect(rows[0].html).toContain("token=abc&amp;callbackURL=%2Fdashboard%2Femail-confirmed");
    expect(confirmLink(`${SITE}/x?token=1`)).toBe(`${SITE}/x?token=1&callbackURL=%2Fdashboard%2Femail-confirmed`);
    await queueOwnerConfirm({ email: to, name: "" }, `${SITE}/v`);
    expect(await prisma.emailOutbox.count({ where: { to } })).toBe(2);
  });

  it("the store opens: one welcome per owner, and the waiting reminder gets the store's name", async () => {
    const o = await makeOwner("welcome");
    const s = await makeStore("welcome", o.id, { status: "trialing", trialEndsAt: new Date(Date.now() + 14 * DAY) });
    await prisma.emailOutbox.create({ data: { to: o.email, storeId: s.id, kind: "trial_reminder", subject: "old", body: "your store" } });
    await queueOwnerWelcome(s.id);
    await queueOwnerWelcome(s.id);
    await refreshTrialReminder(s.id);
    const welcome = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: "owner_welcome" } });
    expect(welcome).toHaveLength(1);
    expect(welcome[0].body).toContain(`Oe welcome is set up at `);
    const reminder = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: s.id, kind: "trial_reminder", failedAt: null } });
    expect(reminder.body).toContain(`Your free trial for Oe welcome ends on`);
    expect(reminder.body).toContain(`/dashboard/${s.slug}/settings/plan`);
    // The old row is cancelled, never rewritten, so its idempotency key never
    // carries new words.
    const old = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: s.id, kind: "trial_reminder", failedAt: { not: null } } });
    expect(old).toMatchObject({ subject: "old", body: "your store", lastError: "replaced" });
    expect(old.id).not.toBe(reminder.id);
    // A draft store, or one that doesn't exist, gets nothing.
    await prisma.store.update({ where: { id: s.id }, data: { status: "setup" } });
    await queueOwnerWelcome(s.id);
    await refreshTrialReminder(s.id);
    await queueOwnerWelcome("missing-store");
    await refreshTrialReminder("missing-store");
    expect(await prisma.emailOutbox.count({ where: { storeId: s.id, kind: "owner_welcome" } })).toBe(1);
  });

  it("a failed charge: owners only, once per charge, dated from the first failed try, never for a plan with no card or a cancelled one", async () => {
    const o = await makeOwner("failed");
    const staff = await makeOwner("failed-staff");
    const first = new Date("2027-01-30T08:00:00Z");
    const s = await makeStore("failed", o.id, { chargeFailedAt: first });
    await prisma.storeMember.create({ data: { storeId: s.id, userId: staff.id, role: "staff" } });
    await queuePlanFailed(s.id);
    await queuePlanFailed(s.id);
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: s.id } });
    expect(rows.map((r) => r.to)).toEqual([o.email]);
    expect(rows[0].body).toContain("Your store is still open. If your card has changed, update it on PayFast.");
    expect(rows[0].body).not.toContain("tries again");
    expect(rows[0].body).toContain("If it still fails on 9 February");
    const none = await makeStore("failed-none", o.id, { status: "pending_card", cardAddedAt: null, chargeFailedAt: first });
    await queuePlanFailed(none.id);
    const gone = await makeStore("failed-gone", o.id, { status: "cancelled", chargeFailedAt: first });
    await queuePlanFailed(gone.id);
    const unfailed = await makeStore("failed-unset", o.id);
    await queuePlanFailed(unfailed.id);
    await queuePlanFailed("missing-store");
    expect(await prisma.emailOutbox.count({ where: { storeId: { in: [none.id, gone.id, unfailed.id] } } })).toBe(0);
  });

  it("EM-plan-cancelled-trial: PayFast cancels during the trial (approved 29 Dec)", () => {
    const e = planCancelledTrialEmail({ ...SAMPLE, cancelledAt: at("2026-12-20"), trialEnd: at("2026-12-31"), by: "payfast" }, SITE);
    expect(e.subject).toBe("Your Kgosi plan is cancelled");
    expect(parts(e.html)).toEqual([
      "Kgosi · Plan cancelled",
      "Your plan is cancelled, Amahle.",
      "Your Middle plan was cancelled on PayFast on 20 December, during your free trial. Nothing was charged.",
      "Your store goes on hold on 31 December, when the trial ends. Nothing is deleted.",
      "Changed your mind? You can reopen your store with the same products and orders at any time.",
      "See your plan",
    ]);
    expect(e.html).toContain(FOOT);
  });

  it("EM-plan-cancelled-trial: the owner cancels after the trial with nothing paid (approved 29 Dec)", () => {
    const e = planCancelledTrialEmail({ ...SAMPLE, cancelledAt: at("2027-01-02"), trialEnd: at("2027-01-02"), by: "unpaid" }, SITE);
    expect(parts(e.html)).toEqual([
      "Kgosi · Plan cancelled",
      "Your plan is cancelled, Amahle.",
      "You cancelled the Middle plan on 2 January. No payment went through, so nothing was charged.",
      "Changed your mind? You can reopen your store with the same products and orders at any time.",
      "See your plan",
    ]);
    expect(e.html).toContain(FOOT);
    expect(e.text).not.toContain("when the trial ends");
  });

  it("cancelling after the trial with nothing paid sends the trial email's unpaid line", async () => {
    const o = await makeOwner("cancel-unpaid");
    const s = await makeStore("cancel-unpaid", o.id, { status: "trialing", trialEndsAt: new Date(Date.now() - DAY) });
    expect(await cancelPlan(s.id, o.id)).toMatchObject({ ok: true });
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: "plan_cancelled_trial" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].body).toContain("No payment went through, so nothing was charged.");
    expect(rows[0].body).not.toContain("when the trial ends");
  });

  it("cancelling: drawn for the owner's own cancel with a paid month left, not in the trial or by the Kgosi team", async () => {
    const o = await makeOwner("cancel");
    const paidUntil = new Date(Date.now() + 20 * DAY);
    const paid = await makeStore("cancel-paid", o.id, { paidUntil });
    expect(await cancelPlan(paid.id, o.id)).toMatchObject({ ok: true });
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: paid.id, kind: "plan_cancelled" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].body).toContain(`Your store stays open until ${dayMonth(paidUntil)}, the end of the month you paid for`);

    const trialEnd = new Date(Date.now() + 9 * DAY);
    const trialing = await makeStore("cancel-trial", o.id, { status: "trialing", trialEndsAt: trialEnd });
    await cancelPlan(trialing.id, o.id);
    const trialRows = await prisma.emailOutbox.findMany({ where: { storeId: trialing.id, kind: "plan_cancelled_trial" } });
    expect(trialRows).toHaveLength(1);
    expect(trialRows[0].body).toContain("during your free trial. Nothing was charged, and nothing will be.");
    expect(trialRows[0].body).toContain(`Your store goes on hold on ${dayMonth(trialEnd)}, when the trial ends.`);
    expect(await prisma.emailOutbox.count({ where: { storeId: trialing.id, kind: "plan_cancelled" } })).toBe(0);
    // A cancel by the Kgosi team sends no email, paid month or trial.
    const byTeam = await makeStore("cancel-team", o.id, { paidUntil });
    await cancelPlan(byTeam.id, "kgosi:admin");
    const teamTrial = await makeStore("cancel-team-trial", o.id, { status: "trialing", trialEndsAt: trialEnd });
    await cancelPlan(teamTrial.id, "kgosi:admin");
    expect(await prisma.emailOutbox.count({ where: { storeId: { in: [byTeam.id, teamTrial.id] } } })).toBe(0);
    // A plan with no card, or whose trial and paid month are over, gets none.
    const noCard = await makeStore("cancel-nocard", o.id, { status: "pending_card", cardAddedAt: null, trialEndsAt: trialEnd });
    await cancelPlan(noCard.id, o.id);
    expect(await prisma.emailOutbox.count({ where: { storeId: noCard.id } })).toBe(0);
    // The same queue call twice keeps one email per owner.
    const at1 = new Date();
    await queuePlanCancelled(trialing.id, at1, trialEnd, "payfast");
    await queuePlanCancelled(trialing.id, at1, trialEnd, "payfast");
    expect(await prisma.emailOutbox.count({ where: { storeId: trialing.id, kind: "plan_cancelled_payfast" } })).toBe(1);

    // The plan is cancelled even if the email can't be queued.
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi.spyOn(prisma.emailOutbox, "createMany").mockRejectedValueOnce(new Error("outbox down"));
    const broken = await makeStore("cancel-broken", o.id, { paidUntil });
    expect(await cancelPlan(broken.id, o.id)).toMatchObject({ ok: true });
    expect(err).toHaveBeenCalled();
    spy.mockRestore();
    err.mockRestore();
    await queuePlanCancelled("missing-store", new Date(), paidUntil);
  });

  it("a refund request: to the owner who asked, once per payment of their own store", async () => {
    const o = await makeOwner("refund");
    const s = await makeStore("refund", o.id);
    const p = await prisma.planPayment.create({
      data: { storeId: s.id, plan: "middle", amountCents: 103500, periodStart: at("2026-12-30"), periodEnd: at("2027-01-30"), paidAt: at("2026-12-30"), pfPaymentId: String(9_100_000_000 + Math.floor(Math.random() * 1e8)) },
    });
    expect(await queueRefundAsked(s.id, p.number, o)).toBe(true);
    expect(await queueRefundAsked(s.id, p.number, o)).toBe(true);
    expect(await queueRefundAsked(s.id, 0, o)).toBe(false);
    expect(await queueRefundAsked("missing-store", p.number, o)).toBe(false);
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: s.id, kind: "refund_asked" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].body).toContain("You asked for a refund of R1,035, your Middle plan payment on 30 December.");
  });
});
