// The owner's Overview on a first visit (build plan step 3; designs OO-first,
// OO-first-3, OB-welcome and the quick tour OB-tour1 to OB-tour3): the to-do
// list "Get your store ready", the store so far, the welcome and the tour.
//
// It shows until the store's first paid order. After that the Overview shows
// the store's figures (TH-overview); until those are built the owner sees
// today's older overview page then (build plan, "Temporary links").
//
// Each to-do step opens the page it needs. Until that page's approved screen
// is built, the link goes to today's older page (build plan, "Temporary
// links"): Add your first product opens today's new-product page; Link
// PayFast opens today's settings page; Choose your colours opens Look.
import type { Store } from "@prisma/client";
import { onKgosiColours, type FrameColourSource } from "@/lib/platform/frame-colours";

export const TOTAL_STEPS = 5;

export interface TodoStep {
  label: string;
  done: boolean;
  href: string | null;
}

type TodoStore = Pick<Store, "slug" | "payfastMerchantId" | "payfastMerchantKey" | "paystackSecretKey" | "paystackLinkedAt" | "logoUrl" | "sharedAt"> &
  FrameColourSource;

/** Shoppers can pay the store: its own PayFast details are saved, or Paystack is linked. */
export function paymentsLinked(store: TodoStore): boolean {
  return Boolean((store.payfastMerchantId && store.payfastMerchantKey) || (store.paystackSecretKey && store.paystackLinkedAt));
}

export function todoSteps(store: TodoStore, products: number): TodoStep[] {
  const base = `/dashboard/${store.slug}`;
  return [
    { label: "Make your store", done: true, href: null },
    { label: "Add your first product", done: products > 0, href: `${base}/products/new` },
    { label: "Link PayFast so shoppers can pay you", done: paymentsLinked(store), href: `${base}/settings` },
    { label: "Choose your colours and logo", done: !onKgosiColours(store) || Boolean(store.logoUrl), href: `${base}/settings/look` },
    { label: "Share your store", done: Boolean(store.sharedAt), href: `${base}/share` },
  ];
}

/** The step the owner is on: the first one not done yet, or none. */
export function currentStep(steps: TodoStep[]): number {
  return steps.findIndex((s) => !s.done);
}

/** The line under the welcome title (OO-first; OO-first-done once all five steps are done). */
export function firstVisitLead(steps: TodoStep[]): string {
  return steps.every((s) => s.done)
    ? "Your store is made. Your store is ready for shoppers. Your first order shows here."
    : "Your store is made. A few steps and shoppers can buy from you.";
}

/** "Your store · Thursday 17 December", in South Africa's time. */
export function todayKick(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-ZA", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Johannesburg" }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `Your store · ${part("weekday")} ${part("day")} ${part("month")}`;
}

/** "Welcome, Amahle": the first word of the owner's name, or no name. */
export function welcomeTitle(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first ? `Welcome, ${first}` : "Welcome";
}

export interface TourStop {
  title: string;
  body: string;
}

export const TOUR: TourStop[] = [
  { title: "Your to-do list", body: "Work down this list and your store is ready to sell. Each step opens the page you need." },
  { title: "Your store so far", body: "Orders, customers and visits show here. Tap a row to see the list." },
  {
    title: "Where everything lives",
    body: "Products, Orders and Settings are in the menu. More has delivery, staff and security. You can take this tour again from Overview.",
  },
];

/** The tour stop in the address (?tour=1 to 3), or none. */
export function tourStop(param: string | string[] | undefined): number | null {
  const v = Array.isArray(param) ? param[0] : param;
  const n = v && /^[1-3]$/.test(v) ? Number(v) : null;
  return n;
}
