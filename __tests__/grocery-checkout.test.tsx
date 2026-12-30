// Step 8, a Grocery store's delivery times, checkout and PayFast payment
// (canvas 2: GN-slot, GN-checkout, GR-checkout-code, GR-pay, GR-pending,
// GR-failed, GR-cancelled, GN-order; design file 3: EM-payment-failed).
// Payment safety: an order is confirmed only by a verified PayFast notice.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createHash, randomBytes } from "node:crypto";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "198.51.100.9" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: nav.refresh, back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { paramString, pfEncode, type Fetcher } from "@/lib/payfast";
import { CartContext, type CartContextValue } from "@/app/cart/CartProvider";
import { placeOrder } from "@/lib/shop/checkout";
import { handleItn } from "@/lib/shop/itn";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { checkCode } from "@/lib/shop/discount";
import { appliedLine, discountCents, normalizeCode } from "@/lib/shop/discount-words";
import {
  arrivesLine,
  clock,
  dayAllowed,
  dayName,
  dayTab,
  deliveryDays,
  parseClosedDays,
  sastParts,
  slotLine,
  slotNote,
  slotRange,
  slotState,
} from "@/lib/shop/slots";
import { bookedCounts, checkSlot, nextSlot, slotDays, slotStillFits, storeSlots, SLOT_ERRORS } from "@/lib/shop/slots-data";
import { holdPaymentFailed, LEAVE_MS, queuePaymentFailed, reopenFailedOrder } from "@/lib/shop/payment-failed";
import { parseSlotChoice, slotCookieName } from "@/lib/shop/slot-choice";
import { checkoutPrefill, pickerDays } from "@/lib/shop/grocery-checkout-data";
import { paymentFailedEmail } from "@/lib/email/shopper-emails";
import { GROCERY_SHOWN } from "@/lib/shop/grocery-shown";
import { bagDeliveryTime, wantsCollect } from "@/lib/shop/bag-delivery-time";
import { keepSlotAction } from "@/app/[store]/checkout/slot/actions";
import { applyCodeAction, checkoutAction } from "@/app/[store]/checkout/actions";
import OrderPage from "@/app/[store]/order/[ref]/page";
import PayPage from "@/app/[store]/pay/[ref]/page";
import { tryAgainAction } from "@/app/[store]/order/[ref]/actions";
import CheckoutPage from "@/app/[store]/checkout/page";
import SlotPage from "@/app/[store]/checkout/slot/page";
import { SlotPicker, type PickerDay } from "@/components/storefront/grocery-checkout/SlotPicker";
import { GroceryCheckoutForm, groceryAddress } from "@/components/storefront/grocery-checkout/GroceryCheckoutForm";
import { PendingRefresh, REFRESH_MS, REFRESH_TRIES } from "@/components/storefront/grocery-checkout/PendingRefresh";
import { NextDeliveryCard } from "@/components/storefront/GroceryHome";
import { newReference } from "@/lib/shop/reference";
import { SHOPPER_COOKIE, startShopperSession } from "@/lib/shop/shopper-auth";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const refs: string[] = [];
// Merchant details made when the tests run (no key-shaped text in the repo).
const OWN = { id: "1" + "0".repeat(6) + "7", key: `merchant${SUFFIX}`, pass: `pass ${SUFFIX}!` };
const valid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));

/** Saturday 19 December 2026, 09:00 in South Africa (07:00 UTC), as GN-slot draws it. */
const SAT_9 = new Date("2026-12-19T07:00:00Z");
const SAT_12 = new Date("2026-12-19T10:00:00Z");
const RULES = { cutoffMinute: 660, closedDays: [0] };
const TIMES = [
  { id: "s08", startMinute: 480, endMinute: 600, capacity: 10 },
  { id: "s10", startMinute: 600, endMinute: 720, capacity: 10 },
  { id: "s12", startMinute: 720, endMinute: 840, capacity: 10 },
  { id: "s14", startMinute: 840, endMinute: 960, capacity: 10 },
  { id: "s16", startMinute: 960, endMinute: 1080, capacity: 10 },
];

let shop: { id: string; slug: string; name: string };
let other: { id: string; slug: string; name: string };
let straw: { id: string };
let box: { id: string };
let tee: { id: string };
let slot14: string;
let slot16: string;

function signed(pairs: Array<[string, string]>, passphrase = OWN.pass): Array<[string, string]> {
  const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode(passphrase)}`).digest("hex");
  return [...pairs, ["signature", sig]];
}
function notice(reference: string, amount: string, status = "COMPLETE", merchantId = OWN.id): Array<[string, string]> {
  return [
    ["m_payment_id", `o_${reference}`],
    ["pf_payment_id", "1089250"],
    ["payment_status", status],
    ["item_name", `Order ${reference}`],
    ["amount_gross", amount],
    ["merchant_id", merchantId],
  ];
}

const baseInput = {
  name: "Thandi Mokoena",
  email: "thandi@example.com",
  phone: "082 000 0000",
  address: "14 Example Street, Johannesburg, 2001, Gauteng",
};
function lines() {
  return [
    { productId: straw.id, qty: 1 },
    { productId: box.id, qty: 1 },
  ];
}

async function paidOrder(storeId: string, data: Record<string, unknown>) {
  const reference = newReference();
  refs.push(reference);
  return prisma.storeOrder.create({
    data: { reference, storeId, status: "paid", email: "x@example.com", name: "X", subtotalCents: 100, totalCents: 100, ...data },
  });
}

beforeAll(async () => {
  process.env.PAYFAST_MODE = "sandbox";
  const create = (slug: string, kind: string, extra: Record<string, unknown> = {}) =>
    prisma.store.create({
      data: {
        slug,
        name: kind === "Grocery" ? "Test Grocer" : "Test Tees",
        kind,
        deliveryCents: 9500,
        contactEmail: "hello@grocer.example",
        payfastMerchantId: OWN.id,
        payfastMerchantKey: OWN.key,
        payfastPassphrase: encryptSecret(OWN.pass),
        subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
        ...extra,
      },
    });
  shop = await create(`gc-${SUFFIX}`, "Grocery", { slotCutoffMinute: 660, slotClosedDays: "0", slotArea: "Johannesburg" });
  other = await create(`gc-tee-${SUFFIX}`, "Streetwear", { slotCutoffMinute: 660 });
  storeIds.push(shop.id, other.id);
  straw = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "straw", name: "Strawberries", priceCents: 4500, stock: 50 } });
  box = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "box", name: "Seasonal fruit box", priceCents: 18900, stock: 50 } });
  tee = await prisma.storeProduct.create({ data: { storeId: other.id, slug: "tee", name: "Tee", priceCents: 50000, stock: 5 } });
  let i = 0;
  for (const t of TIMES) {
    const row = await prisma.deliverySlot.create({ data: { storeId: shop.id, startMinute: t.startMinute, endMinute: t.endMinute, capacity: t.capacity, sortOrder: i++ } });
    if (t.id === "s14") slot14 = row.id;
    if (t.id === "s16") slot16 = row.id;
  }
  await prisma.deliverySlot.create({ data: { storeId: other.id, startMinute: 480, endMinute: 600, capacity: 1 } });
  await prisma.discountCode.create({ data: { storeId: shop.id, code: "WELCOME10", percentOff: 10, usesPerEmail: 1 } });
  await prisma.discountCode.create({ data: { storeId: shop.id, code: "OLD5", percentOff: 5, expiresAt: new Date("2026-01-01T00:00:00Z") } });
  await prisma.discountCode.create({ data: { storeId: shop.id, code: "OFF", percentOff: 10, active: false } });
  await prisma.discountCode.create({ data: { storeId: shop.id, code: "HALFOFF", percentOff: 500 } });
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: refs } } });
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

afterEach(() => {
  cleanup();
  jar.clear();
  vi.useRealTimers();
});

describe("delivery times, pure (GN-slot)", () => {
  it("reads South African dates and the drawn labels", () => {
    expect(sastParts(SAT_9)).toEqual({ date: "2026-12-19", minute: 540, weekday: 6 });
    expect(clock(840)).toBe("14:00");
    expect(slotRange(840, 960)).toBe("14:00 to 16:00");
    expect(dayTab("2026-12-19", SAT_9)).toEqual({ name: "Today", date: "Sat 19 Dec" });
    expect(dayTab("2026-12-21", SAT_9)).toEqual({ name: "Monday", date: "21 Dec" });
    expect(dayName("2026-12-22", SAT_9)).toBe("Tuesday 22 Dec");
    expect(slotLine("2026-12-19", 840, 960, SAT_9)).toBe("Today, 14:00 to 16:00");
    expect(arrivesLine("2026-12-19", 840, 960, SAT_9)).toBe("today between 14:00 and 16:00");
    expect(arrivesLine("2026-12-21", 840, 960, SAT_9)).toBe("on Monday 21 Dec between 14:00 and 16:00");
  });

  it("offers today, Monday and Tuesday, skipping Sunday; today only before the cut-off", () => {
    expect(deliveryDays(SAT_9, RULES, TIMES)).toEqual(["2026-12-19", "2026-12-21", "2026-12-22"]);
    expect(deliveryDays(SAT_12, RULES, TIMES)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23"]);
    expect(dayAllowed("2026-12-20", SAT_9, RULES, TIMES)).toBe(false);
    expect(dayAllowed("2026-12-19", SAT_12, RULES, TIMES)).toBe(false);
    expect(dayAllowed("nope", SAT_9, RULES, TIMES)).toBe(false);
  });

  it("writes the drawn note under the times", () => {
    expect(slotNote(RULES)).toBe("We don’t deliver on Sundays. Order by 11:00 for a same-day time.");
    expect(slotNote({ cutoffMinute: 660, closedDays: [] })).toBe("Order by 11:00 for a same-day time.");
    expect(slotNote({ cutoffMinute: 600, closedDays: [6, 0] })).toBe("We don’t deliver on Sundays or Saturdays. Order by 10:00 for a same-day time.");
    expect(parseClosedDays("")).toEqual([]);
    expect(parseClosedDays("0, 6,9,x")).toEqual([0, 6]);
  });

  it("marks a time full, few left (3 or fewer) or open", () => {
    const t = TIMES[3];
    expect(slotState("2026-12-21", t, 10, SAT_9, RULES)).toBe("full");
    expect(slotState("2026-12-21", t, 7, SAT_9, RULES)).toBe("few");
    expect(slotState("2026-12-21", t, 6, SAT_9, RULES)).toBe("open");
    // Today: a time that has started, or anything past the cut-off, is full.
    expect(slotState("2026-12-19", TIMES[0], 0, SAT_9, RULES)).toBe("full");
    expect(slotState("2026-12-19", t, 0, SAT_12, RULES)).toBe("full");
    expect(slotState("2026-12-19", t, 0, SAT_9, RULES)).toBe("open");
  });
});

describe("discount codes, pure (GR-checkout-code)", () => {
  it("normalizes codes and takes whole rand off the items", () => {
    expect(normalizeCode(" welcome10 ")).toBe("WELCOME10");
    expect(normalizeCode("no!")).toBeNull();
    expect(normalizeCode(5)).toBeNull();
    expect(normalizeCode("x".repeat(41))).toBeNull();
    expect(discountCents(23400, 10)).toBe(2300);
    expect(discountCents(23400, 500)).toBe(21000);
    expect(discountCents(23400, -5)).toBe(0);
    expect(appliedLine("WELCOME10", 10)).toBe("WELCOME10 applied: 10% off");
  });
});

describe("delivery times on the server", () => {
  it("loads a store's times, counts bookings and finds the next time", async () => {
    const s = await storeSlots(await prisma.store.findUniqueOrThrow({ where: { id: shop.id } }));
    expect(s?.slots).toHaveLength(5);
    expect(s?.rules).toEqual(RULES);
    expect(await storeSlots({ id: shop.id, slotCutoffMinute: null, slotClosedDays: "" })).toBeNull();
    const empty = await prisma.store.create({ data: { slug: `gc-empty-${SUFFIX}`, name: "E", kind: "Grocery", slotCutoffMinute: 600 } });
    storeIds.push(empty.id);
    expect(await storeSlots(empty)).toBeNull();
    const next = await nextSlot(shop.id, s!, SAT_9);
    expect(next?.date).toBe("2026-12-19");
    expect(next?.slot.startMinute).toBe(600);
    const days = await slotDays(shop.id, s!, SAT_9);
    expect(days.map((d) => d.date)).toEqual(["2026-12-19", "2026-12-21", "2026-12-22"]);
    expect(days[0].slots.map((x) => x.state)).toEqual(["full", "open", "open", "open", "open"]);
    const picker = await pickerDays(shop.id, s!, SAT_9);
    expect(picker.note).toBe("We don’t deliver on Sundays. Order by 11:00 for a same-day time.");
    expect(picker.days[0].tab).toEqual({ name: "Today", date: "Sat 19 Dec" });
    expect(picker.days[1].summaryDay).toBe("Monday 21 Dec");
    expect(picker.days[0].slots[3]).toEqual({ id: slot14, label: "14:00 to 16:00", state: "open" });
  });

  it("refuses a time that filled up or passed its cut-off, and holds waiting orders an hour", async () => {
    const s = (await storeSlots(await prisma.store.findUniqueOrThrow({ where: { id: shop.id } })))!;
    expect(await checkSlot(shop.id, s, "2026-12-22", "", SAT_9)).toEqual({ ok: false, error: SLOT_ERRORS.missing });
    expect(await checkSlot(shop.id, s, "2026-12-22", "nope", SAT_9)).toEqual({ ok: false, error: SLOT_ERRORS.missing });
    expect(await checkSlot(shop.id, s, 7, slot14, SAT_9)).toEqual({ ok: false, error: SLOT_ERRORS.missing });
    expect(await checkSlot(shop.id, s, "2026-12-20", slot14, SAT_9)).toEqual({ ok: false, error: SLOT_ERRORS.gone });
    expect(await checkSlot(shop.id, s, "2026-12-19", slot14, SAT_12)).toEqual({ ok: false, error: SLOT_ERRORS.gone });
    for (let n = 0; n < 10; n++) await paidOrder(shop.id, { slotDate: "2026-12-22", slotId: slot16 });
    expect(await checkSlot(shop.id, s, "2026-12-22", slot16, SAT_9)).toEqual({ ok: false, error: SLOT_ERRORS.gone });
    expect((await checkSlot(shop.id, s, "2026-12-22", slot14, SAT_9)).ok).toBe(true);
    // A waiting order holds its place for an hour from now.
    const now = new Date();
    const waiting = await paidOrder(shop.id, { status: "pending_payment", slotDate: "2026-12-23", slotId: slot14 });
    expect((await bookedCounts(shop.id, ["2026-12-23"], now)).get(`2026-12-23|${slot14}`)).toBe(1);
    expect((await bookedCounts(shop.id, ["2026-12-23"], new Date(now.getTime() + 2 * 3_600_000))).get(`2026-12-23|${slot14}`)).toBeUndefined();
    expect((await bookedCounts(shop.id, ["2026-12-23"], now, waiting.id)).get(`2026-12-23|${slot14}`)).toBeUndefined();
  });

  it("checks the time again when paid: a full time is logged, never refused", async () => {
    expect(await slotStillFits({ id: "x", storeId: shop.id, slotDate: null, slotId: null })).toBe(true);
    expect(await slotStillFits({ id: "x", storeId: shop.id, slotDate: "2026-12-22", slotId: "gone" })).toBe(false);
    expect(await slotStillFits({ id: "x", storeId: shop.id, slotDate: "2026-12-22", slotId: slot16 })).toBe(false);
    expect(await slotStillFits({ id: "x", storeId: shop.id, slotDate: "2026-12-22", slotId: slot14 })).toBe(true);
  });
});

describe("placing a Grocery order (GN-checkout)", () => {
  it("needs a delivery time that can still be booked", async () => {
    const none = await placeOrder(shop.slug, { ...baseInput, lines: lines() }, { now: SAT_9 });
    expect(none).toEqual({ ok: false, error: SLOT_ERRORS.missing, fieldErrors: { slot: SLOT_ERRORS.missing } });
    const full = await placeOrder(shop.slug, { ...baseInput, lines: lines(), slotDate: "2026-12-22", slotId: slot16 }, { now: SAT_9 });
    expect(full.ok).toBe(false);
    const late = await placeOrder(shop.slug, { ...baseInput, lines: lines(), slotDate: "2026-12-19", slotId: slot14 }, { now: SAT_12 });
    expect(late).toMatchObject({ ok: false, error: SLOT_ERRORS.gone });
  });

  it("keeps the time and prices R234 + R95 = R329, as drawn", async () => {
    const r = await placeOrder(shop.slug, { ...baseInput, lines: lines(), slotDate: "2026-12-19", slotId: slot14 }, { now: SAT_9 });
    expect(r).toMatchObject({ ok: true, totalCents: 32900 });
    if (!r.ok) return;
    refs.push(r.reference);
    const o = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.reference } });
    expect(o).toMatchObject({ status: "pending_payment", slotDate: "2026-12-19", slotId: slot14, slotStartMinute: 840, slotEndMinute: 960, subtotalCents: 23400, deliveryCents: 9500, discountCents: 0, collect: false });
  });

  it("applies one discount code, checked on the server", async () => {
    const at = { ...baseInput, lines: lines(), slotDate: "2026-12-21", slotId: slot14 };
    const r = await placeOrder(shop.slug, { ...at, code: "welcome10" }, { now: SAT_9 });
    expect(r).toMatchObject({ ok: true, totalCents: 23400 - 2300 + 9500 });
    if (r.ok) refs.push(r.reference);
    for (const code of ["NOPE1", "OLD5", "OFF", "!!"]) {
      expect(await placeOrder(shop.slug, { ...at, code }, { now: SAT_9 })).toMatchObject({ ok: false, fieldErrors: { code: "That code doesn’t work." } });
    }
    // A code never takes the total below the delivery fee.
    const big = await placeOrder(shop.slug, { ...at, code: "HALFOFF" }, { now: SAT_9 });
    expect(big).toMatchObject({ ok: true, totalCents: 23400 - 21000 + 9500 });
    if (big.ok) refs.push(big.reference);
  });

  it("refuses WELCOME10 again for an email that already paid with it", async () => {
    await paidOrder(shop.id, { email: "used@example.com", discountCode: "WELCOME10" });
    expect(await checkCode(shop.id, "WELCOME10", "used@example.com", SAT_9)).toEqual({ ok: false, error: "That code doesn’t work." });
    expect(await checkCode(shop.id, "WELCOME10", "USED@example.com ", SAT_9)).toEqual({ ok: false, error: "That code doesn’t work." });
    expect(await checkCode(shop.id, "WELCOME10", "new@example.com", SAT_9)).toEqual({ ok: true, code: "WELCOME10", percentOff: 10 });
    expect(await checkCode(shop.id, "WELCOME10", null, SAT_9)).toMatchObject({ ok: true });
    const again = await placeOrder(shop.slug, { ...baseInput, email: "used@example.com", lines: lines(), slotDate: "2026-12-21", slotId: slot14, code: "WELCOME10" }, { now: SAT_9 });
    expect(again).toMatchObject({ ok: false });
  });

  it("collects only where the store collects, with no fee, time or address", async () => {
    const noCollect = await placeOrder(shop.slug, { ...baseInput, address: "", how: "collect", lines: lines() }, { now: SAT_9 });
    expect(noCollect).toMatchObject({ ok: false });
    await prisma.store.update({ where: { id: shop.id }, data: { collectionOn: true } });
    const r = await placeOrder(shop.slug, { ...baseInput, address: "", how: "collect", lines: lines() }, { now: SAT_9 });
    await prisma.store.update({ where: { id: shop.id }, data: { collectionOn: false } });
    expect(r).toMatchObject({ ok: true, totalCents: 23400 });
    if (r.ok) {
      refs.push(r.reference);
      expect(await prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.reference } })).toMatchObject({ collect: true, deliveryCents: 0, slotDate: null });
    }
  });

  it("leaves every other store's checkout as it was", async () => {
    const r = await placeOrder(other.slug, { ...baseInput, lines: [{ productId: tee.id, qty: 1 }], code: "WELCOME10", slotDate: "2026-12-22", slotId: "x", how: "collect" });
    expect(r).toMatchObject({ ok: true, totalCents: 59500 });
    if (r.ok) {
      refs.push(r.reference);
      expect(await prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.reference } })).toMatchObject({ collect: false, slotDate: null, discountCode: null });
    }
    const noAddress = await placeOrder(other.slug, { ...baseInput, address: "", name: "", lines: [{ productId: tee.id, qty: 1 }] });
    expect(noAddress).toMatchObject({ ok: false, fieldErrors: { name: "Please add your name.", address: "Please add a delivery address." } });
  });

  it("sends a Grocery shopper who cancels on PayFast to GR-cancelled", async () => {
    const form = orderPayForm({ merchantId: OWN.id, merchantKey: OWN.key, passphrase: OWN.pass, mode: "sandbox" as const }, shop, { reference: "KG-TEST01", name: "Thandi M", email: "t@example.com", totalCents: 100 }, { grocery: true });
    expect(form.fields.find(([k]) => k === "cancel_url")?.[1]).toMatch(new RegExp(`/${shop.slug}/order/KG-TEST01\\?cancelled=1$`));
    const plain = orderPayForm({ merchantId: OWN.id, merchantKey: OWN.key, passphrase: OWN.pass, mode: "sandbox" as const }, other, { reference: "KG-TEST01", name: "T", email: "t@example.com", totalCents: 100 });
    expect(plain.fields.find(([k]) => k === "cancel_url")?.[1]).toMatch(new RegExp(`/${other.slug}/cart$`));
  });
});

async function groceryOrder(code?: string, email = baseInput.email) {
  const r = await placeOrder(shop.slug, { ...baseInput, email, lines: lines(), slotDate: "2026-12-22", slotId: slot14, ...(code ? { code } : {}) }, { now: SAT_9 });
  if (!r.ok) throw new Error(r.error);
  refs.push(r.reference);
  return prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.reference } });
}
const failedRows = (orderId: string) => prisma.emailOutbox.findMany({ where: { dedupeKey: `payment_failed:${orderId}` } });

describe("payment safety: only a verified PayFast notice confirms an order", () => {
  it("refuses a wrong amount, merchant or signature and leaves the order waiting", async () => {
    const o = await groceryOrder();
    const wrongAmount = await handleItn(signed(notice(o.reference, "1.00")), { fetcher: valid });
    expect(wrongAmount.valid).toBe(false);
    const wrongMerchant = await handleItn(signed(notice(o.reference, "329.00", "COMPLETE", "10000999")), { fetcher: valid });
    expect(wrongMerchant.valid).toBe(false);
    const badSig = await handleItn(signed(notice(o.reference, "329.00"), "not the passphrase"), { fetcher: valid });
    expect(badSig).toMatchObject({ valid: false, reason: "bad_signature" });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("pending_payment");
    const ok = await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid });
    expect(ok).toMatchObject({ valid: true, applied: "order_paid" });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("paid");
  });

  it("charges the discounted total: the notice must carry it", async () => {
    const o = await groceryOrder("WELCOME10", "discounted@example.com");
    expect(o.totalCents).toBe(30600);
    expect((await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid })).valid).toBe(false);
    expect(await handleItn(signed(notice(o.reference, "306.00")), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
  });

  it("logs a payment into a time that filled up meanwhile, and keeps it paid", async () => {
    const o = await groceryOrder();
    for (let n = 0; n < 10; n++) await paidOrder(shop.id, { slotDate: "2026-12-22", slotId: slot14 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid_slot_full" });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    await prisma.storeOrder.deleteMany({ where: { storeId: shop.id, slotDate: "2026-12-22", slotId: slot14, email: "x@example.com" } });
  });
});

describe("EM-payment-failed: once, only if the shopper leaves without trying again", () => {
  it("is queued once, 30 minutes after a failed payment, with the drawn words", async () => {
    const o = await groceryOrder();
    const before = Date.now();
    expect(await handleItn(signed(notice(o.reference, "329.00", "FAILED")), { fetcher: valid })).toMatchObject({ applied: "order_failed" });
    await handleItn(signed(notice(o.reference, "329.00", "FAILED")), { fetcher: valid });
    await queuePaymentFailed(o.id);
    const rows = await failedRows(o.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].sendAfter.getTime()).toBeGreaterThanOrEqual(before + LEAVE_MS - 1000);
    expect(rows[0]).toMatchObject({ to: "thandi@example.com", kind: "payment_failed", replyTo: "hello@grocer.example" });
    expect(rows[0].subject).toBe(`Your payment for order ${o.reference} didn’t go through`);
    expect(rows[0].body).toContain("Your payment didn’t go through, Thandi.");
    expect(rows[0].body).toContain("PayFast couldn’t take the payment, so no money left your account and your order isn’t placed. Your bag is saved.");
    expect(rows[0].body).toContain("Total: R329");
    expect(rows[0].body).toContain("Questions about your order? Reply to this email and it goes to Test Grocer. You get this email because you bought from this store. Store runs on Kgosi.");
    expect(rows[0].html).toContain(`/${shop.slug}/pay/${o.reference}`);

    // Trying again takes it back; a second failure puts the same row back.
    expect(await reopenFailedOrder(o)).toBe(true);
    expect(await reopenFailedOrder(o)).toBe(false);
    expect((await failedRows(o.id))[0]).toMatchObject({ lastError: "tried_again", sentAt: null });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("pending_payment");
    await handleItn(signed(notice(o.reference, "329.00", "FAILED")), { fetcher: valid });
    const again = await failedRows(o.id);
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ failedAt: null, lastError: null });

    // Paying in the end takes it back for good.
    await reopenFailedOrder(o);
    expect(await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid })).toMatchObject({ applied: "order_paid" });
    await queuePaymentFailed(o.id);
    expect((await failedRows(o.id))[0]).toMatchObject({ lastError: "tried_again", sentAt: null });
  });

  it("isn't taken back once sent, and isn't sent for other stores", async () => {
    const o = await groceryOrder();
    await handleItn(signed(notice(o.reference, "329.00", "FAILED")), { fetcher: valid });
    await prisma.emailOutbox.updateMany({ where: { dedupeKey: `payment_failed:${o.id}` }, data: { sentAt: new Date() } });
    await holdPaymentFailed(o.id);
    expect((await failedRows(o.id))[0].failedAt).toBeNull();
    const r = await placeOrder(other.slug, { ...baseInput, lines: [{ productId: tee.id, qty: 1 }] });
    if (!r.ok) throw new Error(r.error);
    refs.push(r.reference);
    const tOrder = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: r.reference } });
    await handleItn(signed(notice(r.reference, "595.00", "FAILED")), { fetcher: valid });
    expect(await failedRows(tOrder.id)).toHaveLength(0);
    await queuePaymentFailed("missing");
  });

  it("shows a discount line only when the order has one", () => {
    const base = { storeName: "S", firstName: "", reference: "KG-1", subtotal: "R234", delivery: "R95", total: "R306", payUrl: "https://x.test/p" };
    const plain = paymentFailedEmail({ ...base, discount: null }, "https://x.test");
    expect(plain.text).toContain("Your payment didn’t go through.");
    expect(plain.text).not.toContain("Discount");
    expect(paymentFailedEmail({ ...base, discount: { code: "WELCOME10", amount: "R23" } }, "https://x.test").text).toContain("Discount · WELCOME10: −R23");
  });
});

async function page(node: Promise<ReactNode>) {
  return renderToStaticMarkup(<>{await node}</>);
}
const orderPage = (ref: string, query: Record<string, string> = {}) =>
  page(OrderPage({ params: Promise.resolve({ store: shop.slug, ref }), searchParams: Promise.resolve(query) }));

describe("the payment pages (GR-pay, GR-pending, GR-cancelled, GR-failed, GN-order)", () => {
  it("never says the order is in before a verified notice", async () => {
    const o = await groceryOrder();
    const pending = await orderPage(o.reference);
    expect(pending).toContain("Checking your payment");
    expect(pending).toContain(`Order ${o.reference} · Waiting for PayFast`);
    expect(pending).toContain("You&#x27;re back from PayFast. We&#x27;re waiting for PayFast to confirm your payment, which usually takes under a minute. This page updates by itself. Please don&#x27;t pay again.");
    expect(pending).toContain("Check again");
    expect(pending).not.toContain("Thank you");
    expect(pending).not.toContain("see a payment that didn");

    const cancelled = await orderPage(o.reference, { cancelled: "1" });
    expect(cancelled).toContain("You cancelled the payment");
    expect(cancelled).toContain(`Order ${o.reference} · Cancelled`);
    expect(cancelled).toContain("Nothing was charged and your order isn&#x27;t placed. Your bag is still here when you&#x27;re ready.");
    expect(cancelled).toContain(`/${shop.slug}/pay/${o.reference}`);
    expect(cancelled).toContain("Pay now");

    // Not a demo store: the demo link changes nothing.
    expect(await orderPage(o.reference, { view: "failed" })).toContain("Checking your payment");

    await handleItn(signed(notice(o.reference, "329.00", "FAILED")), { fetcher: valid });
    const failed = await orderPage(o.reference);
    expect(failed).toContain("Your payment didn&#x27;t go through");
    expect(failed).toContain(`Order ${o.reference} · Not paid`);
    expect(failed).toContain("You can try again with another card or Instant EFT.");
    expect(failed).toContain("Try again on PayFast");
    expect(failed).toContain("Back to your bag");

    // Opening GR-pay (a GET) changes nothing: it sends the shopper to GR-failed.
    const outboxBefore = await failedRows(o.id);
    await expect(page(PayPage({ params: Promise.resolve({ store: shop.slug, ref: o.reference }) }))).rejects.toThrow("NEXT_REDIRECT");
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("failed");
    expect(await failedRows(o.id)).toEqual(outboxBefore);
    expect(failed).toContain('type="submit"');

    // GR-failed's "Try again on PayFast" (a POST) reopens it for another try.
    await expect(tryAgainAction(shop.slug, o.reference)).rejects.toThrow("NEXT_REDIRECT");
    expect((await failedRows(o.id))[0]).toMatchObject({ lastError: "tried_again" });
    const pay = await page(PayPage({ params: Promise.resolve({ store: shop.slug, ref: o.reference }) }));
    expect(pay).toContain("Pay on PayFast");
    expect(pay).toContain(`Order ${o.reference} · Secure payment`);
    expect(pay).toContain("Changed your mind? Cancel payment and keep your bag");
    expect(pay).toContain("Pay with PayFast");
    expect(pay).toContain("Secure payment on PayFast");
    expect(pay).not.toContain("Demo store");
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("pending_payment");

    await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid });
    const done = await orderPage(o.reference);
    expect(done).toContain("Thank you. Your order is in.");
    expect(done).toContain(`Order ${o.reference} · Paid`);
    expect(done).toContain("PayFast confirmed your payment. Your order arrives on Tuesday 22 Dec between 14:00 and 16:00. If anything sells out before we pack, we follow the choice you made for that item.");
    expect(done).toContain("See your orders");
    expect(done).toContain("R329");
  });

  it("draws GR-order-collect for a paid order to collect", async () => {
    await prisma.store.update({
      where: { id: shop.id },
      data: { collectionOn: true, collectionWhere: "4 Example Road, Melville, Johannesburg", collectionWhen: "Monday to Saturday, 8 AM to 5 PM", collectionReadyIn: "About 2 hours" },
    });
    try {
      const r = await placeOrder(shop.slug, { ...baseInput, address: "", how: "collect", lines: lines() }, { now: SAT_9 });
      if (!r.ok) throw new Error(r.error);
      refs.push(r.reference);
      await handleItn(signed(notice(r.reference, "234.00")), { fetcher: valid });
      const done = await orderPage(r.reference);
      expect(done).toContain("Thank you. Your order is in.");
      expect(done).toContain("PayFast confirmed your payment. The store is packing it now. We’ll email you when it’s ready to collect, usually in about 2 hours.");
      expect(done).toContain("Collect from");
      expect(done).toContain(`${shop.name}, 4 Example Road, Melville, Johannesburg`);
      expect(done).toContain(`Open for collection Monday to Saturday, 8 AM to 5 PM. Bring your order number, ${r.reference}.`);
      expect(done).toContain("Collection");
      expect(done).toContain(">Free<");
      expect(done).not.toContain("If anything sells out");
    } finally {
      await prisma.store.update({ where: { id: shop.id }, data: { collectionOn: false, collectionWhere: "", collectionWhen: "", collectionReadyIn: "" } });
    }
  });

  it("shows the demo store's failed preview and line", async () => {
    await prisma.store.update({ where: { id: shop.id }, data: { isDemo: true } });
    try {
      const o = await groceryOrder("HALFOFF");
      expect(await orderPage(o.reference)).toContain("see a payment that didn");
      const preview = await orderPage(o.reference, { view: "failed" });
      expect(preview).toContain("Your payment didn&#x27;t go through");
      expect(preview).toContain("Discount · HALFOFF");
      expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("pending_payment");
      expect(await page(PayPage({ params: Promise.resolve({ store: shop.slug, ref: o.reference }) }))).toContain("Demo store: PayFast&#x27;s test mode, nothing is charged.");
    } finally {
      await prisma.store.update({ where: { id: shop.id }, data: { isDemo: false } });
    }
  });

  it("refreshes the waiting page by itself for a few minutes", () => {
    vi.useFakeTimers();
    nav.refresh.mockClear();
    render(<PendingRefresh />);
    act(() => void vi.advanceTimersByTime(REFRESH_MS * 2));
    expect(nav.refresh).toHaveBeenCalledTimes(2);
    act(() => void vi.advanceTimersByTime(REFRESH_MS * (REFRESH_TRIES + 5)));
    expect(nav.refresh).toHaveBeenCalledTimes(REFRESH_TRIES);
  });
});

function cartValue(over: Partial<CartContextValue> = {}): CartContextValue {
  const cartLines = [
    { id: `${straw.id}|`, productId: straw.id, name: "Strawberries", size: "", qty: 1, price: 4500, image: "/x.jpg" },
    { id: `${box.id}|`, productId: box.id, name: "Seasonal fruit box", size: "", qty: 1, price: 18900, image: "/y.jpg" },
  ];
  return {
    cart: { lines: cartLines, subtotal: 23400, shipping: 9500, total: 32900 },
    loading: false,
    busy: false,
    error: null,
    count: 2,
    drawerOpen: false,
    openDrawer: vi.fn(),
    closeDrawer: vi.fn(),
    refresh: vi.fn(async () => undefined),
    add: vi.fn(async () => undefined),
    setQty: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    ...over,
  } as CartContextValue;
}
const withCart = (node: ReactNode, value = cartValue()) => <CartContext.Provider value={value}>{node}</CartContext.Provider>;

const DAYS: PickerDay[] = [
  {
    date: "2026-12-19",
    tab: { name: "Today", date: "Sat 19 Dec" },
    summaryDay: "Today",
    slots: [
      { id: "a", label: "08:00 to 10:00", state: "full" },
      { id: "b", label: "14:00 to 16:00", state: "open" },
      { id: "c", label: "16:00 to 18:00", state: "few" },
    ],
  },
  { date: "2026-12-21", tab: { name: "Monday", date: "21 Dec" }, summaryDay: "Monday 21 Dec", slots: [{ id: "a", label: "08:00 to 10:00", state: "open" }] },
];

describe("GN-slot", () => {
  it("draws the days, times, Full, Few left, the note and the card", async () => {
    const action = vi.fn(async () => ({}));
    render(withCart(<SlotPicker days={DAYS} initial={null} note="We don’t deliver on Sundays. Order by 11:00 for a same-day time." addressLine="To 14 Example Street, Melville." deliveryCents={9500} collectHref="/s/checkout?how=collect" backHref="/s/cart" action={action} />));
    expect(screen.getByRole("heading", { name: "Choose a delivery time" })).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["TodaySat 19 Dec", "Monday21 Dec"]);
    expect(screen.getByText("Full")).toBeTruthy();
    expect(screen.getByText("Few left")).toBeTruthy();
    expect(screen.getByText("Today, 14:00 to 16:00")).toBeTruthy();
    expect(screen.getByText("To 14 Example Street, Melville. Delivery R95.")).toBeTruthy();
    expect(screen.getByText("Collect from the store instead")).toBeTruthy();
    expect(screen.getByText("We don’t deliver on Sundays. Order by 11:00 for a same-day time.")).toBeTruthy();
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios[0].disabled).toBe(true);
    fireEvent.click(radios[2]);
    expect(screen.getByText("Today, 16:00 to 18:00")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("tab")[1]);
    expect(screen.getByText("Monday 21 Dec, 08:00 to 10:00")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("tab")[0]);
    expect(screen.getByText("Today, 16:00 to 18:00")).toBeTruthy();
  });

  it("starts on the kept time, and has no collect button when the store doesn't collect", () => {
    render(withCart(<SlotPicker days={DAYS} initial={{ date: "2026-12-21", slotId: "a" }} note="" addressLine={null} deliveryCents={9500} collectHref={null} backHref="/s/cart" action={vi.fn(async () => ({}))} />, cartValue({ cart: { lines: [], subtotal: 0, shipping: 0, total: 0 } })));
    expect(screen.getByText("Monday 21 Dec, 08:00 to 10:00")).toBeTruthy();
    expect(screen.getByText("Delivery R95.")).toBeTruthy();
    expect(screen.queryByText("Collect from the store instead")).toBeNull();
  });

  it("keeps a time that can be booked, and refuses one that can't", async () => {
    const fd = (date: string, slotId: string) => {
      const f = new FormData();
      f.set("date", date);
      f.set("slotId", slotId);
      return f;
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAT_9);
    expect(await keepSlotAction(shop.slug, {}, fd("2026-12-22", slot16))).toEqual({ error: SLOT_ERRORS.gone });
    await expect(keepSlotAction(shop.slug, {}, fd("2026-12-21", slot14))).rejects.toThrow(/NEXT_REDIRECT/);
    expect(jar.get(slotCookieName(shop.slug))).toBe(`2026-12-21|${slot14}`);
    expect(await keepSlotAction(other.slug, {}, fd("2026-12-21", slot14))).toEqual({ error: "We couldn't find this store." });
    expect(parseSlotChoice("2026-12-21|abc")).toEqual({ date: "2026-12-21", slotId: "abc" });
    for (const bad of [null, "", "x|y", "2026-12-21|a|b", "2026-12-21|bad id", "x".repeat(61)]) expect(parseSlotChoice(bad)).toBeNull();
  });
});

describe("GN-checkout and GR-checkout-code", () => {
  const props = () => ({
    prefill: null,
    slot: { date: "2026-12-19", slotId: "b", line: "Today, 14:00 to 16:00" },
    slotHref: "/s/checkout/slot",
    collect: null as string | null,
    initialHow: "deliver" as const,
    groups: { [straw.id]: "Fruit", [box.id]: "Fruit" },
    action: vi.fn(async () => ({})),
    applyCode: vi.fn(async (code: string) =>
      code.toUpperCase() === "WELCOME10" ? ({ ok: true, code: "WELCOME10", percentOff: 10 } as const) : ({ ok: false, error: "That code doesn’t work." } as const),
    ),
  });

  it("draws the three steps, the bag and the summary", () => {
    render(withCart(<GroceryCheckoutForm {...props()} />));
    for (const h of ["Contact", "Delivery", "Pay"]) expect(screen.getByRole("heading", { name: h })).toBeTruthy();
    expect(screen.getByText("Today, 14:00 to 16:00")).toBeTruthy();
    expect(screen.getByText("Change").getAttribute("href")).toBe("/s/checkout/slot");
    expect(screen.getByText("You pay on PayFast's secure page with a card, Instant EFT or another method the store accepts. Your card details never reach this store.")).toBeTruthy();
    expect(screen.getByText("If something sells out before we pack, we follow the choice you made for that item, and you only pay for what you get.")).toBeTruthy();
    expect(screen.getByText("R329")).toBeTruthy();
    expect(screen.getAllByText("Fruit")).toHaveLength(2);
    expect(screen.getByPlaceholderText("you@email.com")).toBeTruthy();
    expect((screen.getByLabelText("Province") as HTMLSelectElement).value).toBe("Gauteng");
    expect(screen.queryByText("Collect from the store")).toBeNull();
    // Nothing card-shaped on this page.
    expect(document.body.innerHTML).not.toMatch(/card number|cvv|expiry/i);
  });

  it("applies WELCOME10 as drawn and takes it off again", async () => {
    const p = props();
    render(withCart(<GroceryCheckoutForm {...p} prefill={{ email: "t@example.com", phone: "", name: "T", street: "1 A St", city: "Jhb", code: "2001", province: "Gauteng" }} />));
    fireEvent.change(screen.getByLabelText("Discount code"), { target: { value: "nope" } });
    await act(async () => void fireEvent.click(screen.getByText("Apply")));
    expect(screen.getByText("That code doesn’t work.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Discount code"), { target: { value: "welcome10" } });
    await act(async () => void fireEvent.click(screen.getByText("Apply")));
    expect(p.applyCode).toHaveBeenLastCalledWith("welcome10", "t@example.com");
    expect(screen.getByText("WELCOME10 applied: 10% off")).toBeTruthy();
    expect(screen.getByText("Discount · WELCOME10")).toBeTruthy();
    expect(screen.getByText("−R23")).toBeTruthy();
    expect(screen.getByText("R306")).toBeTruthy();
    expect((document.querySelector('input[name="code"]') as HTMLInputElement).value).toBe("WELCOME10");
    fireEvent.click(screen.getByText("Remove", { selector: "button[class*=appliedRemove]" }));
    expect(screen.getByText("R329")).toBeTruthy();
  });

  it("draws GR-checkout-collect: the Collect from card, who's collecting and Collection, Free", () => {
    const from = { place: "Kgosi demo: Grocery, 4 Example Road, Melville, Johannesburg", open: "Open for collection Monday to Saturday, 8 AM to 5 PM." };
    render(withCart(<GroceryCheckoutForm {...props()} sameDayBy="11:00" collect="Free. Ready in about 2 hours in Melville. We email you when it’s ready." collectFrom={from} initialHow="collect" />));
    expect(screen.getByText("Collect from")).toBeTruthy();
    expect(screen.getByText("Same day if you order by 11:00, otherwise the next day. R95")).toBeTruthy();
    expect(screen.getByText(from.place)).toBeTruthy();
    expect(screen.getByText("Open for collection Monday to Saturday, 8 AM to 5 PM. Bring your order number. You can also show the email we send you.")).toBeTruthy();
    expect(screen.getByLabelText("Who’s collecting?")).toBeTruthy();
    expect(screen.getByText("Someone else collecting? Put their name here so the store knows who to give it to.")).toBeTruthy();
    expect(screen.getByText("Collection")).toBeTruthy();
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.queryByText(/If something sells out before we pack/)).toBeNull();
    fireEvent.click(screen.getByText("Deliver to me"));
    expect(screen.queryByText("Collect from")).toBeNull();
    expect(screen.getByLabelText("Full name")).toBeTruthy();
    expect(screen.getByText(/If something sells out before we pack/)).toBeTruthy();
    // GN-checkout: with Deliver picked, the kept time stays as drawn.
    expect(screen.getByText("Today, 14:00 to 16:00. R95")).toBeTruthy();
  });

  it("offers collection when the store collects, and sends what the server needs", () => {
    const v = cartValue();
    render(withCart(<GroceryCheckoutForm {...props()} collect="Free. Saturdays, 09:00 to 12:00. We email you when it’s ready." initialHow="collect" />, v));
    expect(screen.getByRole("heading", { name: "Delivery or collection" })).toBeTruthy();
    expect(screen.getByText("Today, 14:00 to 16:00. R95")).toBeTruthy();
    expect(screen.getByText("Free. Saturdays, 09:00 to 12:00. We email you when it’s ready.")).toBeTruthy();
    expect((document.querySelector('input[name="how"]') as HTMLInputElement).value).toBe("collect");
    expect(screen.queryByLabelText("Street address")).toBeNull();
    expect(screen.getAllByText("R234")).toHaveLength(2);
    fireEvent.click(screen.getByText("Deliver to me"));
    expect((document.querySelector('input[name="how"]') as HTMLInputElement).value).toBe("deliver");
    expect((document.querySelector('input[name="slotId"]') as HTMLInputElement).value).toBe("b");
    fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "14 Example Street" } });
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Johannesburg" } });
    expect((document.querySelector('input[name="address"]') as HTMLInputElement).value).toBe("14 Example Street, Johannesburg, Gauteng");
    fireEvent.click(screen.getByLabelText("One more Strawberries"));
    expect(v.setQty).toHaveBeenCalledWith(`${straw.id}|`, 2);
    fireEvent.click(screen.getAllByText("Remove")[0]);
    expect(v.remove).toHaveBeenCalledWith(`${straw.id}|`);
  });

  it("asks for a time when none is kept, and shows the server's errors", async () => {
    const p = props();
    p.action = vi.fn(async () => ({ error: SLOT_ERRORS.gone, fieldErrors: { slot: SLOT_ERRORS.gone, email: "Please check your email address." } }));
    render(withCart(<GroceryCheckoutForm {...p} slot={null} />));
    expect(screen.getByText("Choose a delivery time")).toBeTruthy();
    await act(async () => void fireEvent.submit(screen.getByText("Continue to PayFast").closest("form")!));
    expect(screen.getByText(SLOT_ERRORS.gone)).toBeTruthy();
    expect(screen.getByText("Please check your email address.")).toBeTruthy();
    expect(groceryAddress({ street: " ", city: "A", code: "", province: "B" })).toBe("A, B");
  });

  it("places the order through the action, and checks codes on Apply", async () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ ...baseInput, how: "deliver", slotDate: "2026-12-22", slotId: slot14, code: "" })) f.set(k, v);
    f.set("lines", JSON.stringify(lines()));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAT_9);
    let target = "";
    try {
      await checkoutAction(shop.slug, {}, f);
    } catch (err) {
      target = String((err as { digest?: string }).digest ?? "");
    }
    expect(target).toMatch(new RegExp(`/${shop.slug}/pay/KG-`));
    refs.push(target.match(/KG-[A-Z0-9]+/)![0]);
    expect(await applyCodeAction(shop.slug, "welcome10", "fresh@example.com")).toEqual({ ok: true, code: "WELCOME10", percentOff: 10 });
    expect(await applyCodeAction(other.slug, "welcome10", "")).toEqual({ ok: false, error: "That code doesn’t work." });
  });
});

describe("signed-in shoppers and the home card", () => {
  it("prefills a signed-in shopper's details and default address", async () => {
    expect(await checkoutPrefill(shop.slug)).toBeNull();
    const shopper = await prisma.shopper.create({ data: { storeId: shop.id, email: `p${SUFFIX}@example.com`, firstName: "Thandi", lastName: "Mokoena", passwordHash: "x", phone: "0820000000", confirmedAt: new Date() } });
    const token = await startShopperSession(shopper);
    jar.set(SHOPPER_COOKIE, token);
    expect(await checkoutPrefill(shop.slug)).toMatchObject({ email: shopper.email, name: "Thandi Mokoena", phone: "0820000000", street: "", addressLine: null });
    await prisma.shopperAddress.create({ data: { shopperId: shopper.id, storeId: shop.id, label: "Home", recipient: "T M", phone: "0831111111", street: "14 Example Street", suburb: "Melville", city: "Johannesburg", province: "Gauteng", postalCode: "2092", isDefault: true } });
    expect(await checkoutPrefill(shop.slug)).toMatchObject({ name: "T M", phone: "0831111111", street: "14 Example Street, Melville", city: "Johannesburg", code: "2092", province: "Gauteng", addressLine: "To 14 Example Street, Melville." });
  });

  it("draws GA-home's Next delivery card and turns it on", () => {
    expect(GROCERY_SHOWN.nextDelivery).toBe(true);
    render(<NextDeliveryCard line="Today, 14:00 to 16:00" note="Order by 11:00 for same-day delivery in Johannesburg." href="/s/checkout/slot" />);
    expect(screen.getByText("Next delivery")).toBeTruthy();
    expect(screen.getByText("Today, 14:00 to 16:00")).toBeTruthy();
    expect(screen.getByText("Order by 11:00 for same-day delivery in Johannesburg.")).toBeTruthy();
    expect(screen.getByText("See all delivery times").getAttribute("href")).toBe("/s/checkout/slot");
  });

  it("loads an order with what the pages need", async () => {
    const o = await groceryOrder();
    expect(await loadOrder(shop.id, o.reference)).toMatchObject({ slotDate: "2026-12-22", slotStartMinute: 840, collect: false, discountCents: 0 });
  });
});

describe("the Grocery checkout and slot pages", () => {
  it("draws GN-slot and GN-checkout with the kept time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAT_9);
    render(withCart(await SlotPage({ params: Promise.resolve({ store: shop.slug }) })));
    expect(await screen.findByRole("heading", { name: "Choose a delivery time" })).toBeTruthy();
    expect(screen.getByText("We don’t deliver on Sundays. Order by 11:00 for a same-day time.")).toBeTruthy();
    cleanup();
    jar.set(slotCookieName(shop.slug), `2026-12-21|${slot14}`);
    render(withCart(await CheckoutPage({ params: Promise.resolve({ store: shop.slug }), searchParams: Promise.resolve({}) })));
    expect(await screen.findByText("Monday 21 Dec, 14:00 to 16:00")).toBeTruthy();
    cleanup();
    await prisma.store.update({
      where: { id: shop.id },
      data: { collectionOn: true, collectionWhere: "4 Example Road, Melville, Johannesburg", collectionWhen: "Monday to Saturday, 8 AM to 5 PM", collectionReadyIn: "About 2 hours" },
    });
    try {
      render(withCart(await CheckoutPage({ params: Promise.resolve({ store: shop.slug }), searchParams: Promise.resolve({ how: "collect" }) })));
      // GR-checkout-collect, word for word.
      expect(await screen.findByText("Free. Ready in about 2 hours in Melville. We email you when it’s ready.")).toBeTruthy();
      expect(screen.getByText(`${shop.name}, 4 Example Road, Melville, Johannesburg`)).toBeTruthy();
      expect(screen.getByText("Open for collection Monday to Saturday, 8 AM to 5 PM. Bring your order number. You can also show the email we send you.")).toBeTruthy();
      cleanup();
      // The bag's "Collect, free" link: ?way=collect opens with collect picked.
      render(withCart(await CheckoutPage({ params: Promise.resolve({ store: shop.slug }), searchParams: Promise.resolve({ way: "collect" }) })));
      const radios = (await screen.findAllByRole("radio")) as HTMLInputElement[];
      expect(radios.map((r) => r.checked)).toEqual([false, true]);
    } finally {
      await prisma.store.update({ where: { id: shop.id }, data: { collectionOn: false, collectionWhere: "", collectionWhen: "", collectionReadyIn: "" } });
    }
    // A store that doesn't collect ignores ?way=collect and opens on delivery.
    cleanup();
    render(withCart(await CheckoutPage({ params: Promise.resolve({ store: shop.slug }), searchParams: Promise.resolve({ way: "collect" }) })));
    expect(await screen.findByText("Monday 21 Dec, 14:00 to 16:00")).toBeTruthy();
    expect(screen.queryByText(/We email you when it’s ready/)).toBeNull();
    await expect(SlotPage({ params: Promise.resolve({ store: other.slug }) })).rejects.toThrow();
  });

  it("wantsCollect reads ?way=collect and ?how=collect only", () => {
    expect(wantsCollect({ way: "collect" })).toBe(true);
    expect(wantsCollect({ how: "collect" })).toBe(true);
    expect(wantsCollect({ way: "deliver" })).toBe(false);
    expect(wantsCollect({ way: ["collect"] })).toBe(false);
    expect(wantsCollect({})).toBe(false);
  });

  it("the bag's Delivery time: the kept time, else the next open time, else none", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAT_9);
    const store = await prisma.store.findUniqueOrThrow({ where: { id: shop.id } });
    jar.set(slotCookieName(shop.slug), `2026-12-21|${slot14}`);
    expect(await bagDeliveryTime(store)).toEqual({ line: "Monday 21 Dec, 14:00 to 16:00", href: `/${shop.slug}/checkout/slot` });
    jar.set(slotCookieName(shop.slug), `2026-12-20|${slot14}`);
    const next = await bagDeliveryTime(store);
    expect(next?.line.startsWith("Today, ")).toBe(true);
    jar.delete(slotCookieName(shop.slug));
    expect(await bagDeliveryTime(store)).toEqual(next);
    expect(await bagDeliveryTime({ ...store, slotCutoffMinute: null })).toBeNull();
    const closed = await prisma.store.create({ data: { slug: `gc-shut-${SUFFIX}`, name: "S", kind: "Grocery", slotCutoffMinute: 600, slotClosedDays: "0,1,2,3,4,5,6" } });
    storeIds.push(closed.id);
    await prisma.deliverySlot.create({ data: { storeId: closed.id, startMinute: 600, endMinute: 720, capacity: 5 } });
    expect(await bagDeliveryTime(closed)).toBeNull();
    vi.useRealTimers();
  });
});

describe("step 8 review: races and payment anomalies", () => {
  // Room in the 14:00 time for this block's orders (earlier tests fill it).
  beforeAll(async () => void (await prisma.deliverySlot.update({ where: { id: slot14 }, data: { capacity: 100 } })));
  afterAll(async () => void (await prisma.deliverySlot.update({ where: { id: slot14 }, data: { capacity: 10 } })));
  it("gives the last place in a delivery time to only one of two checkouts at once", async () => {
    const last = await prisma.deliverySlot.create({ data: { storeId: shop.id, startMinute: 1080, endMinute: 1200, capacity: 1, sortOrder: 9 } });
    try {
      const at = { ...baseInput, lines: lines(), slotDate: "2026-12-21", slotId: last.id };
      const results = await Promise.all([
        placeOrder(shop.slug, { ...at, email: "first@example.com" }, { now: SAT_9 }),
        placeOrder(shop.slug, { ...at, email: "second@example.com" }, { now: SAT_9 }),
      ]);
      for (const r of results) if (r.ok) refs.push(r.reference);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toEqual({ ok: false, error: SLOT_ERRORS.gone, fieldErrors: { slot: SLOT_ERRORS.gone } });
      expect(await prisma.storeOrder.count({ where: { storeId: shop.id, slotId: last.id } })).toBe(1);
    } finally {
      await prisma.storeOrder.deleteMany({ where: { storeId: shop.id, slotId: last.id } });
      await prisma.deliverySlot.delete({ where: { id: last.id } });
    }
  });

  it("lets only one of two orders placed at once use a one-use WELCOME10", async () => {
    const at = { ...baseInput, email: "twice@example.com", lines: lines(), slotDate: "2026-12-21", slotId: slot14, code: "WELCOME10" };
    const results = await Promise.all([placeOrder(shop.slug, at, { now: SAT_9 }), placeOrder(shop.slug, at, { now: SAT_9 })]);
    for (const r of results) if (r.ok) refs.push(r.reference);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ ok: false, fieldErrors: { code: "That code doesn’t work." } });
    // A waiting order holds the code, as Apply now says too.
    expect(await checkCode(shop.id, "WELCOME10", "twice@example.com", SAT_9)).toEqual({ ok: false, error: "That code doesn’t work." });
  });

  it("keeps a verified payment whose one-use code another paid order used first, and notes it", async () => {
    const email = "overlimit@example.com";
    const a = await groceryOrder("WELCOME10", email);
    // A second order with the code, placed once the first one's hold had run out.
    const reference = newReference();
    refs.push(reference);
    const b = await prisma.storeOrder.create({
      data: { reference, storeId: shop.id, status: "pending_payment", email, name: "O", subtotalCents: a.subtotalCents, deliveryCents: a.deliveryCents, discountCode: "WELCOME10", discountCents: a.discountCents, totalCents: a.totalCents, slotDate: "2026-12-22", slotId: slot14 },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await handleItn(signed(notice(a.reference, "306.00")), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
    expect(await handleItn(signed(notice(b.reference, "306.00")), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid_code_over_limit" });
    warn.mockRestore();
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ status: "paid", paymentNote: "code_over_limit" });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: a.id } })).paymentNote).toBeNull();
    expect(await prisma.paymentEvent.findFirst({ where: { refId: b.reference } })).toMatchObject({ valid: true, reason: "ok:order_paid_code_over_limit" });
  });

  it("marks a failed order paid when PayFast then confirms the payment, and takes back its email", async () => {
    const o = await groceryOrder();
    await handleItn(signed(notice(o.reference, "329.00", "FAILED")), { fetcher: valid });
    expect(await failedRows(o.id)).toHaveLength(1);
    expect(await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ status: "paid", paymentNote: null });
    expect((await failedRows(o.id))[0]).toMatchObject({ lastError: "tried_again", sentAt: null });
  });

  it("never reopens a cancelled order for a verified payment: it is noted instead", async () => {
    const o = await groceryOrder();
    await prisma.storeOrder.update({ where: { id: o.id }, data: { status: "cancelled" } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid })).toMatchObject({ valid: true, applied: "paid_after_cancel" });
    expect(await handleItn(signed(notice(o.reference, "329.00")), { fetcher: valid })).toMatchObject({ applied: "paid_after_cancel" });
    warn.mockRestore();
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({ status: "cancelled", paymentNote: "paid_after_cancel", paidAt: null });
    expect(await prisma.paymentEvent.findFirst({ where: { refId: o.reference } })).toMatchObject({ reason: "ok:paid_after_cancel" });
    // A paid order's repeated notice still changes nothing.
    const p = await groceryOrder();
    await handleItn(signed(notice(p.reference, "329.00")), { fetcher: valid });
    expect(await handleItn(signed(notice(p.reference, "329.00")), { fetcher: valid })).toMatchObject({ applied: "none" });
  });

  it("only reopens a failed Grocery order through the Try again button", async () => {
    await expect(tryAgainAction("no-such-store", "KG-AAAAAA")).rejects.toThrow("NEXT_REDIRECT");
    await expect(tryAgainAction(shop.slug, "not a ref")).rejects.toThrow("NEXT_REDIRECT");
    await expect(tryAgainAction(shop.slug, "KG-ZZZZZZ")).rejects.toThrow("NEXT_REDIRECT");
    const o = await groceryOrder();
    await expect(tryAgainAction(shop.slug, o.reference)).rejects.toThrow("NEXT_REDIRECT");
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("pending_payment");
  });

  it("limits delivery-time checks per visitor, like the checkout", async () => {
    const { resetRateLimits } = await import("@/lib/rate-limit");
    const { CHECKOUT_PER_IP } = await import("@/lib/shop/checkout-limit");
    vi.stubEnv("RATE_LIMIT", "on");
    resetRateLimits();
    try {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(SAT_9);
      const fd = new FormData();
      fd.set("date", "2026-12-22");
      fd.set("slotId", slot16);
      for (let n = 0; n < CHECKOUT_PER_IP.limit; n++) expect(await keepSlotAction(shop.slug, {}, fd)).toEqual({ error: SLOT_ERRORS.gone });
      expect(await keepSlotAction(shop.slug, {}, fd)).toEqual({ error: "Too many tries from here just now. Please wait a few minutes and try again." });
      // Past the limit the checkout shows no kept time instead of counting bookings.
      jar.set(slotCookieName(shop.slug), `2026-12-21|${slot14}`);
      render(withCart(await CheckoutPage({ params: Promise.resolve({ store: shop.slug }), searchParams: Promise.resolve({}) })));
      expect(screen.queryByText("Monday 21 Dec, 14:00 to 16:00")).toBeNull();
    } finally {
      vi.unstubAllEnvs();
      resetRateLimits();
    }
  });
});
