"use server";
// Thin server actions for the owner dashboard. Each one checks who is signed
// in and what they may touch (requireViewer / requireStoreAccess) before it
// calls the logic in lib/dashboard. Store ids never come from the browser:
// the store is looked up from the slug and the session.
import { queuePayfastLinked, queuePaystackLinked } from "@/lib/email/owner-queue";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { goTo, type ActionTarget } from "@/lib/dashboard/go-to";
import { cancelPlan } from "@/lib/billing";
import { cleanNote, cleanReason, requestRefund, saveCancelReason } from "@/lib/dashboard/cancel-refund";
import { requireStoreAccess, requireViewer } from "@/lib/platform";
import { formToRaw, type FormState } from "@/lib/dashboard/forms";
import { fulfilOrder } from "@/lib/dashboard/orders";
import { deleteProduct, getProduct, setProductActive } from "@/lib/dashboard/products";
import { saveDrawnProduct } from "@/lib/dashboard/product-form";
import { updateSettings } from "@/lib/dashboard/settings";
import { emailPlanReceipt } from "@/lib/plan-documents";
import { ownerChangePlan, ownerKeepPlan } from "@/lib/plan-change";
import { markShared } from "@/lib/dashboard/share";
import { linkPaystack, paystackView, switchProvider } from "@/lib/dashboard/paystack";
import { linkPayfast } from "@/lib/dashboard/payfast";
import { hit, LIMITS, rateLimitEnabled } from "@/lib/rate-limit";
import { storeMerchant } from "@/lib/store-pay";
import { storePaystack } from "@/lib/store-paystack";
import { payfastLinked, paymentsLinks } from "@/lib/dashboard/payments-tab";
import type { LinkFormState, PayfastFormState } from "@/lib/dashboard/payments-form";

function cleanSlug(slug: unknown): string {
  return typeof slug === "string" && /^[a-z0-9-]{1,40}$/.test(slug) ? slug : "-";
}

function cleanId(id: unknown): string {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : "-";
}

export async function saveProductAction(slugArg: string, idArg: string | null, _prev: FormState, form: FormData): Promise<FormState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner", "staff"]);
  const id = idArg === null ? null : cleanId(idArg);
  const before = id === null ? null : await getProduct(store.id, id);
  const res = await saveDrawnProduct(store, id, formToRaw(form));
  if (!res.ok) return res;
  revalidatePath(`/dashboard/${slug}/products`);
  revalidatePath(`/${slug}`);
  if (id === null) return goTo(`/dashboard/${slug}/products?saved=${res.id}`);
  // FD-edited: the note says the new price shows, when the price changed.
  const after = await getProduct(store.id, res.id);
  // Approved 28 Dec: an edit that keeps the price says "Changes saved. They show
  // in your store now." A hidden product's edit isn't drawn: no note.
  const changed = !after?.active ? "" : before && before.priceCents !== after.priceCents ? "?changed=price" : "?changed=1";
  return goTo(`/dashboard/${slug}/products${changed}`);
}

export async function setProductActiveAction(slugArg: string, idArg: string, active: boolean): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner", "staff"]);
  await setProductActive(store, cleanId(idArg), active === true);
  revalidatePath(`/dashboard/${slug}/products`);
  revalidatePath(`/${slug}`);
  return goTo(`/dashboard/${slug}/products`);
}

/** FD-delete's Delete product: the dialog is the confirmation. */
export async function deleteProductAction(slugArg: string, idArg: string, form: FormData): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner", "staff"]);
  if (form.get("confirm") !== "on") return goTo(`/dashboard/${slug}/products/${cleanId(idArg)}?delete=1`);
  await deleteProduct(store, cleanId(idArg));
  revalidatePath(`/dashboard/${slug}/products`);
  revalidatePath(`/${slug}`);
  return goTo(`/dashboard/${slug}/products`);
}

export async function fulfilOrderAction(slugArg: string, refArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const ref = cleanId(refArg);
  // Approved: only the owner marks an order sent or delivered.
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const ok = await fulfilOrder(store.id, ref);
  revalidatePath(`/dashboard/${slug}/orders`);
  return goTo(`/dashboard/${slug}/orders/${ref}?${ok ? "fulfilled=1" : "fulfil=refused"}`);
}

export async function saveSettingsAction(slugArg: string, _prev: FormState, form: FormData): Promise<FormState> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const res = await updateSettings(store, formToRaw(form));
  if (!res.ok) return res;
  revalidatePath(`/dashboard/${slug}`, "layout");
  revalidatePath(`/${slug}`);
  // Nothing typed is echoed back: the passphrase box comes back empty.
  return { ok: true, message: "Settings saved." };
}

/** FH-reason's "Continue": keeps the optional answer and note, then opens
 *  FH-confirm. */
export async function cancelReasonAction(slugArg: string, form: FormData): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"], undefined, { allowDraft: true });
  const confirm = `/dashboard/${slug}/billing?step=confirm`;
  if (rateLimitEnabled() && !hit(`plan-cancel:${viewer.id}`, LIMITS.planCancel).ok) return goTo(confirm);
  await saveCancelReason(store.id, cleanReason(form.get("reason")), cleanNote(form.get("note")));
  return goTo(confirm);
}

/** FH-confirm's "Cancel my plan". The cancel itself (PayFast's cancel, the
 *  store open to the end of the paid month, then on hold) is cancelPlan. */
export async function cancelPlanAction(slugArg: string, _form?: FormData): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  // A store still in sign-up can be cancelled too (its card may be on).
  const { store, viewer } = await requireStoreAccess(slug, ["owner"], undefined, { allowDraft: true });
  if (rateLimitEnabled() && !hit(`plan-cancel:${viewer.id}`, LIMITS.planCancel).ok) return goTo(`/dashboard/${slug}/billing?cancel=failed`);
  const res = await cancelPlan(store.id, viewer.id);
  revalidatePath(`/dashboard/${slug}`, "layout");
  if (!res.ok) return goTo(`/dashboard/${slug}/billing?cancel=failed`);
  const pf = res.payfastCancelled === false ? "0" : "1";
  return goTo(`/dashboard/${slug}/billing?step=done&pf=${pf}`);
}

/** FH-refund's "Send request": records the request for one of the store's
 *  plan payments and emails the owner a receipt of it (EM-refund-asked). */
export async function requestRefundAction(slugArg: string, form: FormData): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"], undefined, { allowDraft: true });
  const back = `/dashboard/${slug}/billing?step=refund`;
  if (rateLimitEnabled() && !hit(`refund-request:${viewer.id}`, LIMITS.refundRequest).ok) return goTo(back);
  const raw = form.get("payment");
  const number = typeof raw === "string" && /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  const res = await requestRefund(store.id, number, viewer, cleanNote(form.get("reason")));
  if (!res.ok) return goTo(back);
  return goTo(`/dashboard/${slug}/billing?step=refund-sent`);
}

/** "Email it to me" in the Plan tab's drawer (FP-sent): the receipt of one of
 *  the store's payments, to the signed-in owner's own address. The number
 *  comes from the bound value, never from the form. */
export async function emailPlanReceiptAction(slugArg: string, numberArg: number): Promise<void> {
  const slug = cleanSlug(slugArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const number = Number.isSafeInteger(numberArg) && numberArg > 0 ? numberArg : 0;
  const res = await emailPlanReceipt(store.id, number, viewer);
  const tab = `/dashboard/${slug}/settings/plan`;
  if (res.ok) redirect(`${tab}?sent=1`);
  // The note shows with the drawer closed, as FP-sent does, so it can be seen.
  if (res.reason === "too_many") redirect(`${tab}?sent=limit`);
  redirect(tab);
}

/** "Move to Starter" on FG-confirm (owner only). PayFast is told the new
 *  amount first; the plan changes from the next payment, and becomes the
 *  store's plan when PayFast's verified notice for it arrives. */
export async function changeOwnerPlanAction(slugArg: string, form: FormData): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const raw = form.get("plan");
  const plan = typeof raw === "string" ? raw.slice(0, 20) : "";
  const res = await ownerChangePlan(store.id, plan, viewer);
  const base = `/dashboard/${slug}/settings/plan/change`;
  if (res.ok) {
    revalidatePath(`/dashboard/${slug}`, "layout");
    return goTo(`${base}/done`);
  }
  // The rate limit uses the site's own words on FG-plan. PayFast refusing, or
  // the change failing, shows FG-confirm-error with nothing changed.
  if (res.reason === "too_many") return goTo(`${base}?limit=1`);
  return goTo(`${base}/confirm?plan=${encodeURIComponent(plan)}&error=1`);
}

/** "Keep Middle instead" on FG-plan-waiting (owner only): the waiting change
 *  is taken back, PayFast first. Its failure has no drawn screen, so every
 *  answer lands on FG-plan, which shows the plan as it now is. */
export async function keepOwnerPlanAction(slugArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const res = await ownerKeepPlan(store.id, viewer);
  const base = `/dashboard/${slug}/settings/plan/change`;
  if (res.ok) revalidatePath(`/dashboard/${slug}`, "layout");
  return goTo(!res.ok && res.reason === "too_many" ? `${base}?limit=1` : base);
}

/** "Check and link" on Your Paystack details (PS-form): the keys are checked
 *  with Paystack and saved only when they pass (lib/dashboard/paystack.ts).
 *  A failed check comes back with the public key only (PS-error). */
export async function linkPaystackAction(slugArg: string, _prev: LinkFormState, form: FormData): Promise<LinkFormState> {
  const slug = cleanSlug(slugArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const field = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v.slice(0, 200) : "";
  };
  const publicKey = field("publicKey").trim();
  if (rateLimitEnabled() && !hit(`paystack-link:${viewer.id}`, LIMITS.paystackLink).ok) return { publicKey, problem: "unavailable" };
  const res = await linkPaystack(store.id, { publicKey, secretKey: field("secretKey") });
  if (!res.ok) return { publicKey, problem: res.reason };
  await queuePaystackLinked(store, publicKey, new Date());
  revalidatePath(`/dashboard/${slug}`, "layout");
  return goTo(`/dashboard/${slug}/settings/payments`);
}

/** "Switch to PayFast" (PS-switch). Without PayFast linked it opens PayFast's
 *  linking steps and nothing changes; with it, shoppers pay with PayFast. */
export async function switchToPayfastAction(slugArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const links = paymentsLinks(slug);
  // PayFast must be able to take a payment, its saved passphrase included.
  const payfast = storeMerchant(store);
  if (!payfastLinked(store) || payfast.source !== "own" || !payfast.creds) return goTo(links.payfastStart);
  await switchProvider(store, "payfast");
  // EM-payfast-linked goes once PayFast is what shoppers pay with.
  await queuePayfastLinked(store, payfast.creds.merchantId, new Date());
  revalidatePath(`/dashboard/${slug}`, "layout");
  return goTo(links.tab);
}

/** "Check and link" on Your PayFast details (FC-form): the merchant ID and
 *  passphrase are checked with PayFast's API ping and saved only when they
 *  pass (lib/dashboard/payfast.ts). A failed check comes back with the
 *  merchant ID and key only, never the passphrase (FC-error-pass). */
export async function linkPayfastAction(slugArg: string, _prev: PayfastFormState, form: FormData): Promise<PayfastFormState> {
  const slug = cleanSlug(slugArg);
  const { store, viewer } = await requireStoreAccess(slug, ["owner"]);
  const field = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v.slice(0, 200) : "";
  };
  const merchantId = field("merchantId").trim();
  const merchantKey = field("merchantKey").trim();
  if (
    rateLimitEnabled() &&
    (!hit(`payfast-link:${viewer.id}`, LIMITS.payfastLink).ok || !hit(`payfast-link:${store.id}`, LIMITS.payfastLink).ok)
  )
    return { merchantId, merchantKey, problem: "unavailable" };
  const res = await linkPayfast(store, { merchantId, merchantKey, passphrase: field("passphrase") });
  if (!res.ok) return { merchantId, merchantKey, problem: res.reason };
  revalidatePath(`/dashboard/${slug}`, "layout");
  // Still on Paystack: the drawn switch screen asks before shoppers move, and
  // EM-payfast-linked waits for that switch (switchToPayfastAction).
  if (!res.switched) return goTo(paymentsLinks(slug).switch);
  await queuePayfastLinked(store, merchantId, new Date());
  return goTo(`/dashboard/${slug}/settings/payments?linked=payfast`);
}

/** "Switch to Paystack" (FC-switch, FC-switch-linked). Without Paystack
 *  linked it opens Paystack's linking steps and nothing changes; with it,
 *  shoppers pay with Paystack. */
export async function switchToPaystackAction(slugArg: string): Promise<ActionTarget> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  const links = paymentsLinks(slug);
  // Paystack must be able to take a payment. A saved secret that can't be
  // opened keeps shoppers where they are and asks for the keys again
  // (PS-form-reenter); nothing changes until new keys pass the check.
  const paystack = storePaystack(store);
  if (paystack.unreadable) return goTo(links.paystackReenter);
  if (!paystackView(store).linked || paystack.source !== "own" || !paystack.creds) return goTo(links.paystackStart);
  await switchProvider(store, "paystack");
  revalidatePath(`/dashboard/${slug}`, "layout");
  return goTo(links.tab);
}

/** Share your store (OS-share): the owner used a share tool, which ticks
 *  "Share your store" on the to-do list the first time. */
export async function markSharedAction(slugArg: string): Promise<void> {
  const slug = cleanSlug(slugArg);
  const { store } = await requireStoreAccess(slug, ["owner"]);
  await markShared(store.id);
}
