// The owner's own plan change (FG-pick, FG-confirm, FG-done, EM-plan-changed).
// The new plan takes effect on the day of the next payment: PayFast is told
// the new amount now, so that payment is charged at it, and the store's plan
// only becomes the new one when PayFast's verified notice for that payment
// arrives (chargeSucceeded in lib/billing.ts). Nothing here marks anything
// paid. Callers check that the person is the store's owner first.
import { prisma } from "@/lib/db";
import { platformMerchant, updateSubscriptionAmount, type Fetcher } from "@/lib/payfast";
import { getPlan, isPlanId, type PlanId } from "@/lib/plans";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { publicUrl } from "@/lib/secret";
import { renderEmail } from "@/lib/email/frame";
import { canChangePlan, nextPaymentDay, pickAllowed, planChangedEmail } from "@/lib/plan-change-words";

export type ChangeResult =
  | { ok: true; plan: PlanId; from: Date }
  /** too_many: the rate limit; not_allowed: this plan or pick can't be
   *  changed here; payfast: PayFast didn't take the new amount, so nothing
   *  changed. */
  | { ok: false; reason: "too_many" | "not_allowed" | "payfast" };

export async function ownerChangePlan(
  storeId: string,
  target: unknown,
  viewer: { id: string },
  opts: { now?: Date; fetcher?: Fetcher } = {},
): Promise<ChangeResult> {
  const now = opts.now ?? new Date();
  if (rateLimitEnabled()) {
    // Both count on every try, so neither many people nor many stores get round it.
    const person = hit(`plan-change:${viewer.id}`, LIMITS.planChange).ok;
    const store = hit(`plan-change-store:${storeId}`, LIMITS.planChange).ok;
    if (!person || !store) return { ok: false, reason: "too_many" };
  }
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, include: { store: { select: { name: true } } } });
  if (!canChangePlan(sub) || sub.status === "cancelled" || !pickAllowed(sub, target)) return { ok: false, reason: "not_allowed" };
  const plan = getPlan(target);
  const creds = platformMerchant();
  if (!creds || !sub.payfastToken) return { ok: false, reason: "payfast" };
  // PayFast first: if it won't charge the new amount, the plan stays as it is.
  if (!(await updateSubscriptionAmount(creds, sub.payfastToken, plan.priceCents, opts.fetcher))) return { ok: false, reason: "payfast" };
  const from = nextPaymentDay(sub);
  const saved = await prisma.storeSubscription.updateMany({
    // The plan must be as it was read: a cancel or another change landing in
    // between isn't overwritten.
    where: { storeId, status: sub.status, plan: sub.plan, nextPlan: sub.nextPlan, payfastToken: sub.payfastToken },
    data: { nextPlan: plan.id, nextPlanFrom: from, planChangedAt: now },
  });
  if (saved.count === 0) {
    // Put PayFast back to what the plan now holds, so it never charges what we don't show.
    await restorePayfastAmount(storeId, creds, opts.fetcher);
    return { ok: false, reason: "not_allowed" };
  }
  try {
    await queuePlanChanged(storeId, sub.store.name, sub.plan as PlanId, plan.id, now, from);
  } catch {
    // The change is made; only the note failed.
    console.error(`billing: couldn't queue the plan change email for store ${storeId}`);
  }
  return { ok: true, plan: plan.id, from };
}

/** After a change lost a race: puts PayFast back to the amount the plan now
 *  holds, so it never charges what the store doesn't show. If PayFast won't
 *  take it, a failed subscription event is recorded on the store, which the
 *  Kgosi CRM lists, so the team can put it right by hand. */
async function restorePayfastAmount(storeId: string, creds: NonNullable<ReturnType<typeof platformMerchant>>, fetcher?: Fetcher): Promise<void> {
  const fresh = await prisma.storeSubscription.findUnique({ where: { storeId } });
  if (!fresh?.payfastToken || fresh.status === "cancelled") return;
  const back = fresh.nextPlan && isPlanId(fresh.nextPlan) ? getPlan(fresh.nextPlan).priceCents : fresh.amountCents;
  if (await updateSubscriptionAmount(creds, fresh.payfastToken, back, fetcher)) return;
  console.error(`billing: PayFast amount for store ${storeId} may not match its plan; check it in PayFast`);
  await prisma.paymentEvent.create({
    data: { kind: "subscription", refId: storeId, valid: false, reason: "payfast_amount_restore_failed", payload: { amountCents: back } },
  });
}

export type KeepResult = { ok: true } | { ok: false; reason: "too_many" | "not_allowed" | "payfast" };

/** "Keep Middle instead" on FG-plan-waiting: the waiting change is taken back.
 *  PayFast is told the store's own amount first; if it refuses, the change
 *  stays waiting. Callers check that the person is the store's owner first. */
export async function ownerKeepPlan(storeId: string, viewer: { id: string }, opts: { fetcher?: Fetcher } = {}): Promise<KeepResult> {
  if (rateLimitEnabled()) {
    const person = hit(`plan-change:${viewer.id}`, LIMITS.planChange).ok;
    const store = hit(`plan-change-store:${storeId}`, LIMITS.planChange).ok;
    if (!person || !store) return { ok: false, reason: "too_many" };
  }
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId } });
  if (!canChangePlan(sub) || sub.status === "cancelled" || !sub.nextPlan) return { ok: false, reason: "not_allowed" };
  const creds = platformMerchant();
  if (!creds || !sub.payfastToken) return { ok: false, reason: "payfast" };
  if (!(await updateSubscriptionAmount(creds, sub.payfastToken, sub.amountCents, opts.fetcher))) return { ok: false, reason: "payfast" };
  const saved = await prisma.storeSubscription.updateMany({
    where: { storeId, status: sub.status, plan: sub.plan, nextPlan: sub.nextPlan, payfastToken: sub.payfastToken },
    data: { nextPlan: null, nextPlanFrom: null },
  });
  if (saved.count === 0) {
    // Something changed in between: put PayFast back to what the plan now holds.
    await restorePayfastAmount(storeId, creds, opts.fetcher);
    return { ok: false, reason: "not_allowed" };
  }
  return { ok: true };
}

/** EM-plan-changed to every owner of the store, sent after FG-confirm. */
async function queuePlanChanged(storeId: string, storeName: string, from: PlanId, to: PlanId, changedAt: Date, startsOn: Date): Promise<void> {
  const owners = await prisma.storeMember.findMany({ where: { storeId, role: "owner" }, select: { user: { select: { email: true, name: true } } } });
  const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { slug: true } });
  const site = publicUrl();
  const data = owners.map(({ user }) => {
    const w = planChangedEmail({ storeName, ownerName: user.name, from, to, changedAt, startsOn });
    const email = renderEmail({
      subject: w.subject,
      brand: { kind: "kgosi" },
      kicker: w.kicker,
      heading: w.heading,
      parts: [
        { type: "paragraph", text: w.paragraph },
        { type: "rows", rows: w.rows },
        { type: "button", label: w.button, href: `${site}/dashboard/${store.slug}/settings/plan` },
      ],
      footer: w.footer,
      siteUrl: site,
    });
    return { to: user.email, storeId, kind: "plan_changed", subject: email.subject, body: email.text, html: email.html };
  });
  if (data.length > 0) await prisma.emailOutbox.createMany({ data });
}
