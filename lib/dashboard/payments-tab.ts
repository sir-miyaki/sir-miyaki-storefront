// Settings, Payments (build plan step 4; designs PS-choose, PS-start,
// PS-form, PS-checking, PS-error, PS-linked-test, PS-linked and PS-switch,
// phone and computer): which screen an owner sees, and the words for a
// Paystack check that didn't pass. Pure.
//
// PayFast's own screens (FC-*) come in their own change. Until then "Link
// PayFast", and a store whose shoppers pay with PayFast, go to today's
// settings page, where PayFast is linked (build plan, "Temporary links").
import type { Store } from "@prisma/client";
import { storeProvider } from "@/lib/store-payments";
import { paystackView, type PaystackView } from "@/lib/dashboard/paystack";

export type PaymentsStep = "choose" | "paystack" | "paystack-details" | "switch";

export type PaymentsScreen =
  | { kind: "choose" }
  | { kind: "paystack-start" }
  | { kind: "paystack-form" }
  | { kind: "paystack-linked"; view: PaystackView }
  | { kind: "paystack-switch"; payfastLinked: boolean }
  /** PayFast's screens aren't built yet: today's settings page. */
  | { kind: "payfast-older" };

type PaymentsStore = Parameters<typeof paystackView>[0] & Pick<Store, "payfastMerchantId" | "payfastMerchantKey">;

export const payfastLinked = (store: Pick<Store, "payfastMerchantId" | "payfastMerchantKey">) =>
  Boolean(store.payfastMerchantId && store.payfastMerchantKey);

export function parseStep(value: string | string[] | undefined): PaymentsStep | null {
  return value === "choose" || value === "paystack" || value === "paystack-details" || value === "switch" ? value : null;
}

export function paymentsScreen(store: PaymentsStore, step: PaymentsStep | null): PaymentsScreen {
  const paystack = paystackView(store);
  const onPaystack = storeProvider(store) === "paystack" && paystack.linked;
  if (step === "paystack") return { kind: "paystack-start" };
  if (step === "paystack-details") return { kind: "paystack-form" };
  if (step === "switch" && onPaystack) return { kind: "paystack-switch", payfastLinked: payfastLinked(store) };
  if (step === "choose") return { kind: "choose" };
  if (onPaystack) return { kind: "paystack-linked", view: paystack };
  if (payfastLinked(store)) return { kind: "payfast-older" };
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
    switch: `${tab}?step=switch`,
    overview: `/dashboard/${slug}`,
    /** Until PayFast's own screens are built. */
    payfast: `/dashboard/${slug}/settings`,
  };
}

/** "23 December 2026", in South Africa's time. */
export function linkedOn(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" }).format(date);
}

export { problemText, type PaystackProblem, type ProblemText } from "@/lib/dashboard/payments-words";
