// Settings, Payments (build plan step 4; designs PS-choose, PS-start,
// PS-form, PS-checking, PS-error, PS-linked-test, PS-linked and PS-switch,
// phone and computer): which screen an owner sees, and the words for a
// Paystack check that didn't pass. Pure.
//
// PayFast's own screens (FC-start, FC-form, FC-checking, FC-linked,
// FC-error-pass, FC-linked-switch, FC-switch, FC-switch-linked, approved 28
// Dec) are here too.
import type { Store } from "@prisma/client";
import { storeProvider } from "@/lib/store-payments";
import { storeMerchant } from "@/lib/store-pay";
import { storePaystack } from "@/lib/store-paystack";
import { paystackView, type PaystackView } from "@/lib/dashboard/paystack";
import { payfastView, type PayfastView } from "@/lib/dashboard/payfast";

export type PaymentsStep = "choose" | "paystack" | "paystack-details" | "paystack-reenter" | "payfast" | "payfast-details" | "switch";

export type PaymentsScreen =
  | { kind: "choose" }
  | { kind: "paystack-start" }
  | { kind: "paystack-form" }
  | { kind: "paystack-reenter" }
  | { kind: "paystack-linked"; view: PaystackView }
  | { kind: "paystack-switch"; payfastLinked: boolean }
  | { kind: "payfast-start" }
  | { kind: "payfast-form" }
  | { kind: "payfast-linked"; view: PayfastView }
  | { kind: "payfast-switch"; paystackLinked: boolean };

type PaymentsStore = Parameters<typeof paystackView>[0];

export const payfastLinked = (store: Pick<Store, "payfastMerchantId" | "payfastMerchantKey">) =>
  Boolean(store.payfastMerchantId && store.payfastMerchantKey);

export function parseStep(value: string | string[] | undefined): PaymentsStep | null {
  return value === "choose" ||
    value === "paystack" ||
    value === "paystack-details" ||
    value === "paystack-reenter" ||
    value === "payfast" ||
    value === "payfast-details" ||
    value === "switch"
    ? value
    : null;
}

export function paymentsScreen(store: PaymentsStore, step: PaymentsStep | null): PaymentsScreen {
  const paystack = paystackView(store);
  const onPaystack = storeProvider(store) === "paystack" && paystack.linked;
  // "Linked" only when checkout really uses the owner's own PayFast account.
  const onPayfast = storeProvider(store) === "payfast" && storeMerchant(store).source === "own";
  if (step === "paystack") return { kind: "paystack-start" };
  if (step === "paystack-details") return { kind: "paystack-form" };
  // PS-form-reenter (approved 28 Dec): only while the saved secret can't be
  // opened; otherwise the plain linking form.
  if (step === "paystack-reenter") return storePaystack(store).unreadable ? { kind: "paystack-reenter" } : { kind: "paystack-form" };
  if (step === "payfast") return { kind: "payfast-start" };
  if (step === "payfast-details") return { kind: "payfast-form" };
  if (step === "switch" && onPaystack) return { kind: "paystack-switch", payfastLinked: payfastLinked(store) };
  if (step === "switch" && onPayfast) return { kind: "payfast-switch", paystackLinked: paystack.linked };
  if (step === "choose") return { kind: "choose" };
  if (onPaystack) return { kind: "paystack-linked", view: paystack };
  if (onPayfast) return { kind: "payfast-linked", view: payfastView(store) };
  return { kind: "choose" };
}

/** Where each Payments link goes. */
export function paymentsLinks(slug: string) {
  const tab = `/dashboard/${slug}/settings/payments`;
  return {
    tab,
    choose: `${tab}?step=choose`,
    paystackStart: `${tab}?step=paystack`,
    paystackDetails: `${tab}?step=paystack-details`,
    paystackReenter: `${tab}?step=paystack-reenter`,
    payfastStart: `${tab}?step=payfast`,
    payfastDetails: `${tab}?step=payfast-details`,
    switch: `${tab}?step=switch`,
    overview: `/dashboard/${slug}`,
  };
}

/** "23 December 2026", in South Africa's time. */
export function linkedOn(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }).format(date);
}

export { problemText, type PaystackProblem, type ProblemText } from "@/lib/dashboard/payments-words";
export { payfastProblemText, type PayfastProblem } from "@/lib/dashboard/payfast-words";

/** PayFast's own sign-up page ("I don't have PayFast yet"). */
export const PAYFAST_SIGNUP_URL = "https://payfast.io/";
