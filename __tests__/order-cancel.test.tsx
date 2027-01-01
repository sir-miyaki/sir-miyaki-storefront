// Step 9, helper E: EM-owner-new-order (queued once when an order turns
// paid), OR-cancel and OR-cancelled (the owner cancels a paid order, the row
// locked so two cancels can't both run, stock back once, the refund only
// sent back first through the store's own PayFast, fetch stubbed) and EM-order-cancelled, against the test database. Every row made
// here carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
}));

import { prisma } from "@/lib/db";
import OrderPage from "@/app/dashboard/[slug]/orders/[ref]/page";
import { publicUrl } from "@/lib/secret";
import { hit, resetRateLimits, LIMITS } from "@/lib/rate-limit";
import { markOrderPaid } from "@/lib/shop/paid";
import {
  lineRows,
  NEW_ORDER_KIND,
  ORDER_CANCELLED_KIND,
  orderCancelledEmail,
  ownerNewOrderEmail,
  providerName,
  queueOrderCancelled,
  queueOwnerNewOrder,
  shortName,
  townOf,
} from "@/lib/shop/order-emails";
import {
  backInStockDone,
  backInStockLine,
  cancelOrder,
  canConfirmCancelRefund,
  cleanOrderCancelReason,
  confirmCancelRefund,
  itemCount,
  orderCancelOpen,
  orderKicker,
  shopperFirst,
} from "@/lib/shop/order-cancel";
import CancelPage from "@/app/dashboard/[slug]/orders/[ref]/cancel/page";
import { CHECKED_UNCLEAR, STALE_SENDING_MS } from "@/lib/shop/refund";
import { encryptSecret } from "@/lib/crypto";
import { fakeKey } from "./support/fake-keys";
import { markSent } from "@/lib/dashboard/order-tracking";
import { markCollected, markReady } from "@/lib/dashboard/collection";
import { CANCEL_SENDING_LINE, cancelRefusedLine, cancelUnknownLine } from "@/lib/shop/refund-words";
import { cancelOrderAction, confirmCancelRefundAction } from "@/app/dashboard/[slug]/orders/[ref]/cancel/actions";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
const userIds: string[] = [];
let seq = 0;

async function makeUser(tag: string, name = "Amahle Dube") {
  const id = `oc-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
const signIn = (u: { id: string; email: string; name: string; role: string } | null) => {
  session.current = u ? { user: u } : null;
};

async function makeStore(tag: string, owner: string, staff?: string) {
  const store = await prisma.store.create({
    data: {
      slug: `oc-${tag}-${SUFFIX}`,
      name: `Oc ${tag}`,
      status: "open",
      contactEmail: "hello@example.test",
      payfastMerchantId: "10000100",
      payfastMerchantKey: "test-merchant-key",
      members: { create: [{ userId: owner, role: "owner" }, ...(staff ? [{ userId: staff, role: "staff" }] : [])] },
      subscription: { create: { plan: "middle", status: "active", amountCents: 103500, trialEndsAt: null } },
    },
  });
  storeIds.push(store.id);
  const shirt = await prisma.storeProduct.create({
    data: { storeId: store.id, slug: "linen-shirt", name: "Linen shirt", priceCents: 42000, stock: 5, sizes: { create: [{ label: "M", stock: 2 }] } },
  });
  const socks = await prisma.storeProduct.create({ data: { storeId: store.id, slug: "socks", name: "Socks, 3 pack", priceCents: 14000, stock: 4 } });
  return { store, shirt, socks };
}

async function makeOrder(storeId: string, shirtId: string, socksId: string, extra: Record<string, unknown> = {}) {
  return prisma.storeOrder.create({
    data: {
      reference: `KS-${SUFFIX}${++seq}`,
      storeId,
      email: "thabo@example.test",
      name: "Thabo Pule",
      address: "12 Main Rd\nJohannesburg",
      subtotalCents: 56000,
      totalCents: 56000,
      createdAt: new Date("2026-12-19T06:20:00Z"),
      payfastPaymentId: "pf-1",
      lines: {
        create: [
          { productId: shirtId, name: "Linen shirt", size: "M", unitCents: 42000, qty: 1 },
          { productId: socksId, name: "Socks, 3 pack", size: "", unitCents: 14000, qty: 1 },
        ],
      },
      ...extra,
    },
    include: { lines: true },
  });
}

async function outcome(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "ok";
  } catch (err) {
    return (err as Error).message;
  }
}
const page = (slug: string, ref: string, done = false) =>
  CancelPage({ params: Promise.resolve({ slug, ref }), searchParams: Promise.resolve(done ? { done: "1" } : {}) }) as Promise<ReactElement>;
const formOf = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};

let owner: Awaited<ReturnType<typeof makeUser>>;
let staff: Awaited<ReturnType<typeof makeUser>>;

beforeAll(async () => {
  owner = await makeUser("owner");
  staff = await makeUser("staff", "Sipho");
});
// PayFast accepts every refund unless a test says otherwise (never reached).
const refundCalls: string[] = [];
beforeEach(() => {
  process.env.PAYFAST_MODE = "live";
  refundCalls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      refundCalls.push(url);
      return { status: 200, json: async () => ({ status: "success" }) };
    }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete process.env.PAYFAST_MODE;
  delete process.env.ORDER_CANCEL;
  delete process.env.RATE_LIMIT;
  resetRateLimits();
  signIn(null);
});
afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("words", () => {
  it("names shoppers, items and dates as drawn", () => {
    expect(shortName("Lerato Mokoena")).toBe("Lerato M.");
    expect(shortName("  lerato  van der berg ")).toBe("lerato B.");
    expect(shortName("Lerato")).toBe("Lerato");
    expect(shortName("   ")).toBe("The shopper");
    expect(shopperFirst("Thabo Pule")).toBe("Thabo");
    expect(shopperFirst(" ")).toBe("The shopper");
    expect(providerName("paystack")).toBe("Paystack");
    expect(providerName("payfast")).toBe("PayFast");
    expect(lineRows([{ name: "Bucket hat", size: "", qty: 2, unitCents: 12000 }])).toEqual([{ label: "Bucket hat × 2", value: "R240" }]);
    expect(itemCount([{ qty: 1 }, { qty: 2 }, { qty: -1 }])).toBe(3);
    expect(backInStockLine(2)).toBe("The 2 items go back in stock.");
    expect(backInStockLine(1)).toBe("The item goes back in stock.");
    expect(backInStockDone(2)).toBe("Both items are back in stock.");
    expect(backInStockDone(1)).toBe("The item is back in stock.");
    expect(backInStockDone(4)).toBe("All 4 items are back in stock.");
    expect(orderKicker(new Date("2026-12-19T06:20:00Z"))).toBe("Order · 19 Dec, 08:20");
    expect(cleanOrderCancelReason("asked")).toBe("asked");
    expect(cleanOrderCancelReason("refund-everything")).toBeNull();
    expect(orderCancelOpen({} as NodeJS.ProcessEnv)).toBe(true);
    expect(orderCancelOpen({ ORDER_CANCEL: "off" } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });

  it("EM-owner-new-order reads as drawn", () => {
    const facts = {
      storeName: "Kgosi demo: Streetwear",
      slug: "streetwear",
      ownerName: "Amahle Dube",
      reference: "KS-1052",
      shopper: "Lerato Mokoena",
      provider: "payfast",
      paidAt: new Date("2026-12-17T08:00:00Z"),
      lines: [
        { name: "Heavyweight tee", size: "M", qty: 1, unitCents: 38000 },
        { name: "Bucket hat", size: "", qty: 1, unitCents: 24000 },
      ],
      deliveryCents: 16000,
      discountCode: null,
      discountCents: 0,
      totalCents: 78000,
      collect: false,
      address: "4 Long St\nJohannesburg",
    };
    const e = ownerNewOrderEmail(facts, "https://kgosi.example");
    expect(e.subject).toBe("New order KS-1052, R780");
    expect(e.text).toContain("Kgosi demo: Streetwear · New order");
    expect(e.text).toContain("You have a new order, Amahle.");
    expect(e.text).toContain("Lerato M. paid R780 through PayFast on 17 December. The money goes to your PayFast account.");
    expect(e.text).toContain("Heavyweight tee, M × 1: R380\nBucket hat × 1: R240\nDelivery: R160\nTotal paid: R780");
    expect(e.text).toContain("Deliver to\nLerato M., Johannesburg\n");
    expect(e.text).not.toContain("4 Long St");
    expect(e.text).toContain("Open the order: https://kgosi.example/dashboard/streetwear/orders/KS-1052");
    expect(e.text).toContain("You keep 100% of your sales. You get this email because you have a store on Kgosi.");
    expect(e.html).toContain("font-weight:600");
    expect(e.html).toContain("kgosi-seal.png");
    const collected = ownerNewOrderEmail({ ...facts, collect: true, ownerName: "", provider: "paystack", discountCode: "SAVE", discountCents: 1000 }, "https://kgosi.example");
    expect(collected.text).not.toContain("Deliver to");
    expect(collected.text).toContain("You have a new order.");
    expect(collected.text).toContain("through Paystack");
    expect(collected.text).toContain("Discount · SAVE: −R10");
    const free = ownerNewOrderEmail({ ...facts, deliveryCents: 0, totalCents: 62000 }, "https://kgosi.example");
    expect(free.text).not.toContain("Delivery");
    expect(townOf("12 Jacaranda Street\nPretoria, 0083")).toBe("Pretoria");
    expect(townOf("4 Main Rd, Sandton, Johannesburg 2196")).toBe("Johannesburg");
    expect(townOf("0083")).toBe("");
    expect(ownerNewOrderEmail({ ...facts, address: " " }, "https://kgosi.example").text).toContain("Deliver to\nLerato M.\n");
  });

  it("EM-order-cancelled reads as drawn, with the refund words", () => {
    const facts = {
      storeName: "Kgosi demo: Streetwear",
      reference: "KS-1055",
      shopper: "Thabo Pule",
      provider: "payfast",
      cancelledAt: new Date("2026-12-19T10:00:00Z"),
      lines: [
        { name: "Linen shirt", size: "M", qty: 1, unitCents: 42000 },
        { name: "Socks, 3 pack", size: "", qty: 1, unitCents: 14000 },
      ],
      deliveryCents: 0,
      discountCode: null,
      discountCents: 0,
      refundCents: 56000,
    };
    const e = orderCancelledEmail(facts, "https://kgosi.example");
    expect(e.subject).toBe("Your order KS-1055 was cancelled");
    expect(e.text.startsWith("Kgosi demo: Streetwear\n\nOrder KS-1055 · Cancelled\n\nYour order was cancelled, Thabo.")).toBe(true);
    expect(e.text).toContain(
      "Kgosi demo: Streetwear cancelled your order on 19 December, so nothing will be sent. They refunded the full R560 through PayFast to the card or account you paid with. How long it takes depends on your bank.",
    );
    expect(e.text).toContain("Linen shirt, M × 1: R420\nSocks, 3 pack × 1: R140\nRefunded: R560");
    expect(e.text).toContain("Questions about why? Reply to this email and it goes to the store.");
    expect(e.text).toContain("Questions about your order? Reply to this email and it goes to Kgosi demo: Streetwear. You get this email because you bought from this store. Store runs on Kgosi.");
    const more = orderCancelledEmail({ ...facts, shopper: "", deliveryCents: 9500, discountCode: "X", discountCents: 500 }, "https://kgosi.example");
    expect(more.text).toContain("Your order was cancelled.");
    expect(more.text).toContain("Discount · X: −R5\nDelivery: R95");
  });
});

describe("EM-owner-new-order queueing", () => {
  it("goes once per order and owner, only once the order is paid", async () => {
    const { store, shirt, socks } = await makeStore("new", owner.id, staff.id);
    const order = await makeOrder(store.id, shirt.id, socks.id);
    expect(await queueOwnerNewOrder(order.id)).toBe(0);
    expect(await queueOwnerNewOrder("missing")).toBe(0);
    const lines = order.lines.map((l) => ({ productId: l.productId, size: l.size, qty: l.qty }));
    expect(await markOrderPaid({ id: order.id, storeId: store.id, lines }, { payfastPaymentId: "1" })).toBe(true);
    // A repeated notice changes nothing and queues nothing more.
    expect(await markOrderPaid({ id: order.id, storeId: store.id, lines }, { payfastPaymentId: "1" })).toBe(false);
    expect(await queueOwnerNewOrder(order.id)).toBe(0);
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: NEW_ORDER_KIND } });
    // Owners only: staff get none.
    expect(rows.map((r) => r.to)).toEqual([owner.email]);
    expect(rows[0].subject).toBe(`New order ${order.reference}, R560`);
    expect(rows[0].body).not.toMatch(/card number|cvv/i);
    expect(rows[0].body).toContain(`${publicUrl().replace(/\/+$/, "")}/dashboard/${store.slug}/orders/${order.reference}`);
  });

  it("never lets a mail problem undo a payment", async () => {
    const { store, shirt, socks } = await makeStore("newerr", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id);
    vi.spyOn(prisma.emailOutbox, "createMany").mockRejectedValue(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await markOrderPaid({ id: order.id, storeId: store.id, lines: [] }, {})).toBe(true);
    expect(err).toHaveBeenCalledWith("owner new order email not queued", "db down");
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
  });

  it("queues none for a store with no owner left", async () => {
    const { store, shirt, socks } = await makeStore("noowner", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", paidAt: new Date() });
    await prisma.storeMember.deleteMany({ where: { storeId: store.id } });
    expect(await queueOwnerNewOrder(order.id)).toBe(0);
  });
});

describe("cancelOrder", () => {
  it("cancels a paid order once: status, stock back, refund recorded, shopper emailed", async () => {
    const { store, shirt, socks } = await makeStore("cancel", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", paidAt: new Date() });
    const now = new Date("2026-12-19T10:00:00Z");
    expect(await cancelOrder(store.id, order.reference, "stock", owner.id, now)).toEqual({ ok: true, orderId: order.id });
    const after = await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(after).toMatchObject({ status: "cancelled", cancelledAt: now, cancelReason: "stock", refundCents: 56000, refundState: "sent" });
    expect(refundCalls).toEqual(["https://api.payfast.co.za/refunds/pf-1"]);
    expect(await prisma.refundAttempt.findMany({ where: { orderId: order.id }, select: { kind: true, cents: true, state: true, byUserId: true } })).toEqual([
      { kind: "cancel", cents: 56000, state: "sent", byUserId: owner.id },
    ]);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: shirt.id } })).stock).toBe(6);
    expect((await prisma.storeProductSize.findFirstOrThrow({ where: { productId: shirt.id, label: "M" } })).stock).toBe(3);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    // Again: refused, and stock stays where it is.
    expect(await cancelOrder(store.id, order.reference, "stock", owner.id)).toEqual({ ok: false, reason: "not_cancellable" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    expect(await queueOrderCancelled(order.id)).toBe(0);
    const mail = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } });
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ to: "thabo@example.test", replyTo: "hello@example.test", subject: `Your order ${order.reference} was cancelled` });
  });

  it("lets only one of two cancels at the same moment run", async () => {
    const { store, shirt, socks } = await makeStore("race", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", paidAt: new Date() });
    const results = await Promise.all([cancelOrder(store.id, order.reference, "stock", owner.id), cancelOrder(store.id, order.reference, "asked", owner.id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "not_cancellable" }]);
    // One refund only.
    expect(refundCalls).toHaveLength(1);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: shirt.id } })).stock).toBe(6);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } })).toBe(1);
  });

  it("refuses orders in any other state, of another store, or with a bad reference", async () => {
    const { store, shirt, socks } = await makeStore("refuse", owner.id);
    const other = await makeStore("refuse2", owner.id);
    for (const status of ["pending_payment", "failed", "fulfilled", "cancelled"]) {
      const o = await makeOrder(store.id, shirt.id, socks.id, { status });
      expect(await cancelOrder(store.id, o.reference, "other", owner.id)).toEqual({ ok: false, reason: "not_cancellable" });
    }
    const paid = await makeOrder(store.id, shirt.id, socks.id, { status: "paid" });
    expect(await cancelOrder(other.store.id, paid.reference, "other", owner.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await cancelOrder(store.id, "bad ref'", "other", owner.id)).toEqual({ ok: false, reason: "not_found" });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: paid.id } })).status).toBe("paid");
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(4);
  });

  it("skips lines with no product left, and a mail problem never undoes the cancel", async () => {
    const { store, shirt, socks } = await makeStore("orphan", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", email: "not-an-email" });
    await prisma.storeOrderLine.updateMany({ where: { orderId: order.id, productId: socks.id }, data: { productId: null } });
    expect((await cancelOrder(store.id, order.reference, "asked", owner.id)).ok).toBe(true);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(4);
    // A bad address queues nothing.
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } })).toBe(0);
    const second = await makeOrder(store.id, shirt.id, socks.id, { status: "paid" });
    vi.spyOn(prisma.emailOutbox, "createMany").mockRejectedValue(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await cancelOrder(store.id, second.reference, "asked", owner.id)).ok).toBe(true);
    expect(err).toHaveBeenCalledWith("order cancelled email not queued", "db down");
    expect(await queueOrderCancelled("missing")).toBe(0);
  });

  it("cancels nothing when PayFast refuses the refund, and shows the failure line", async () => {
    const { store, shirt, socks } = await makeStore("refused", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid" });
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 400, json: async () => ({ status: "failed" }) })));
    expect(await cancelOrder(store.id, order.reference, "stock", owner.id)).toEqual({ ok: false, reason: "refund_failed" });
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "paid", refundState: null, refundCents: null });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(4);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } })).toBe(0);
    expect(await prisma.refundAttempt.findFirst({ where: { orderId: order.id }, select: { state: true, code: true } })).toEqual({ state: "failed", code: "payfast_400" });
    signIn(owner);
    const target = `/dashboard/${store.slug}/orders/${order.reference}/cancel`;
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "stock" })))).toBe(`REDIRECT ${target}?failed=1`);
    const html = renderToStaticMarkup(
      (await CancelPage({ params: Promise.resolve({ slug: store.slug, ref: order.reference }), searchParams: Promise.resolve({ failed: "1" }) })) as ReactElement,
    );
    expect(html).toContain(cancelRefusedLine("PayFast"));
    expect(html).toContain("PayFast didn’t accept the refund, so the order isn’t cancelled.");
    expect(html).not.toContain("no money has moved");
    expect(html).toContain(`Cancel order ${order.reference}?`);
  });

  it("names the store's own payment company in the refused line (Paystack)", async () => {
    const { store, shirt, socks } = await makeStore("refusedps", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "4099" });
    signIn(owner);
    const html = renderToStaticMarkup(
      (await CancelPage({ params: Promise.resolve({ slug: store.slug, ref: order.reference }), searchParams: Promise.resolve({ failed: "1" }) })) as ReactElement,
    );
    expect(html).toContain("Paystack didn’t accept the refund, so the order isn’t cancelled.");
    expect(html).not.toContain("PayFast didn’t");
  });

  it("an unclear answer (a timeout) cancels nothing, refunds nothing, keeps the order held and says neither", async () => {
    const { store, shirt, socks } = await makeStore("unknown", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid" });
    const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(timeout)));
    expect(await cancelOrder(store.id, order.reference, "stock", owner.id)).toEqual({ ok: false, reason: "refund_unknown" });
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "paid", refundState: "unknown", cancelledAt: null });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(4);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } })).toBe(0);
    expect(await prisma.refundAttempt.findFirst({ where: { orderId: order.id }, select: { state: true, code: true } })).toEqual({ state: "unknown", code: "timeout" });
    // Held: it can't be sent meanwhile.
    expect(await markSent(store.id, order.reference, { courier: "The Courier Guy", tracking: "TCG1", email: false })).toEqual({ ok: false });
    signIn(owner);
    const target = `/dashboard/${store.slug}/orders/${order.reference}/cancel`;
    // Pressing again: PayFast can't be asked, so nothing is sent.
    const calls = vi.fn(async () => ({ status: 200, json: async () => ({ status: "success" }) }));
    vi.stubGlobal("fetch", calls);
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "stock" })))).toBe(`REDIRECT ${target}`);
    expect(calls).not.toHaveBeenCalled();
    for (const searchParams of [{}, { failed: "1" }]) {
      const html = renderToStaticMarkup((await CancelPage({ params: Promise.resolve({ slug: store.slug, ref: order.reference }), searchParams: Promise.resolve(searchParams) })) as ReactElement);
      expect(html).toContain(cancelUnknownLine("PayFast"));
      expect(html).not.toContain("no money has moved");
      expect(html).not.toContain("didn’t accept");
    }
    const page = renderToStaticMarkup((await OrderPage({ params: Promise.resolve({ slug: store.slug, ref: order.reference }), searchParams: Promise.resolve({}) })) as ReactElement);
    expect(page).toContain(cancelUnknownLine("PayFast"));
    expect(page).not.toContain("Mark as sent");
  });

  it("a status change tried during the refund call can't land: the order ends cancelled and refunded together", async () => {
    const { store, shirt, socks } = await makeStore("during", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid" });
    const collect = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", collect: true, paidAt: new Date() });
    const tried: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        // Mid-call: the order is held, so sending it is refused.
        tried.push(await markSent(store.id, order.reference, { courier: "The Courier Guy", tracking: "TCG1", email: false }));
        expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).refundState).toBe("sending");
        signIn(owner);
        const page = renderToStaticMarkup((await OrderPage({ params: Promise.resolve({ slug: store.slug, ref: order.reference }), searchParams: Promise.resolve({}) })) as ReactElement);
        tried.push(page.includes(CANCEL_SENDING_LINE));
        return { status: 200, json: async () => ({ status: "success" }) };
      }),
    );
    expect(await cancelOrder(store.id, order.reference, "stock", owner.id)).toMatchObject({ ok: true });
    expect(tried).toEqual([{ ok: false }, true]);
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "cancelled", refundState: "sent", sentAt: null });
    // A collect order held the same way can't be marked ready or collected.
    await prisma.storeOrder.update({ where: { id: collect.id }, data: { refundState: "sending" } });
    expect(await markReady(store.id, collect.reference)).toEqual({ ok: false });
    await prisma.storeOrder.update({ where: { id: collect.id }, data: { readyAt: new Date() } });
    expect(await markCollected(store.id, collect.reference)).toEqual({ ok: false });
  });

  it("stops a cancel while an earlier refund try is still in flight", async () => {
    const { store, shirt, socks } = await makeStore("inflight", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", refundState: "sending", refundCents: 56000 });
    expect(await cancelOrder(store.id, order.reference, "stock", owner.id)).toEqual({ ok: false, reason: "not_cancellable" });
    expect(refundCalls).toHaveLength(0);
  });
});

describe("a cancel left \"sending\" by a crash", () => {
  const old = () => new Date(Date.now() - STALE_SENDING_MS - 5000);
  async function crashed(tag: string, provider: "payfast" | "paystack", createdAt: Date) {
    const { store, shirt, socks } = await makeStore(tag, owner.id);
    const extra = provider === "paystack" ? { paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "4099" } : {};
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", refundState: "sending", refundCents: 56000, ...extra });
    await prisma.refundAttempt.create({ data: { storeId: store.id, orderId: order.id, kind: "cancel", reason: "asked", cents: 56000, provider, byUserId: owner.id, createdAt } });
    return { store, order, socks };
  }

  it("past the safe time it is re-checked on the next press (Paystack's list), and finishes when the list shows it went", async () => {
    process.env.DATA_ENCRYPTION_KEY = "k".repeat(40);
    process.env.PAYSTACK_MODE = "live";
    const { store, order, socks } = await crashed("stale", "paystack", old());
    await prisma.store.update({ where: { id: store.id }, data: { paystackSecretKey: encryptSecret(fakeKey("sk", "live", "stalecancel")) } });
    const listed = new Date(Date.now() - STALE_SENDING_MS).toISOString();
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => ({
      status: 200,
      json: async () => (init.method === "GET" ? { status: true, data: [{ amount: 56000, status: "processed", createdAt: listed }] } : { status: true, data: { status: "pending" } }),
    }));
    expect(await cancelOrder(store.id, order.reference, "asked", owner.id, new Date(), fetcher)).toEqual({ ok: true, orderId: order.id });
    expect(fetcher.mock.calls.filter(([, i]) => i.method === "POST")).toHaveLength(0);
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "cancelled", refundState: "sent" });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    expect(await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ state: "sent", code: "checked_sent" });
    delete process.env.PAYSTACK_MODE;
  });

  it("past the safe time it reads as unclear and the owner can confirm it (PayFast)", async () => {
    const { store, order, socks } = await crashed("stalepf", "payfast", old());
    signIn(owner);
    const html = renderToStaticMarkup(await page(store.slug, order.reference));
    expect(html).toContain(cancelUnknownLine("PayFast"));
    expect(html).toContain("I refunded in PayFast");
    const orderHtml = renderToStaticMarkup((await OrderPage({ params: Promise.resolve({ slug: store.slug, ref: order.reference }), searchParams: Promise.resolve({}) })) as ReactElement);
    expect(orderHtml).toContain("gave no clear answer");
    expect(orderHtml).not.toContain("refund is being sent");
    expect(await confirmCancelRefund(store.id, order.reference, owner.id)).toEqual({ ok: true, orderId: order.id });
    expect(refundCalls).toHaveLength(0);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    expect(await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ state: "owner", confirmedByUserId: owner.id });
  });

  it("a fresh sending try is still in flight: no cancel, no confirm, no unclear words", async () => {
    const { store, order } = await crashed("fresh", "payfast", new Date(Date.now() - 10_000));
    expect(await cancelOrder(store.id, order.reference, "stock", owner.id)).toEqual({ ok: false, reason: "not_cancellable" });
    expect(await confirmCancelRefund(store.id, order.reference, owner.id)).toEqual({ ok: false });
    expect(refundCalls).toHaveLength(0);
    signIn(owner);
    const html = renderToStaticMarkup(await page(store.slug, order.reference));
    expect(html).not.toContain("I refunded in");
    expect(html).not.toContain("gave no clear answer");
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
  });

  it("Paystack: the owner's button shows only after a check came back unclear, then confirms with no refund call", async () => {
    process.env.DATA_ENCRYPTION_KEY = "k".repeat(40);
    process.env.PAYSTACK_MODE = "live";
    const { store, order } = await crashed("psconf", "paystack", old());
    await prisma.store.update({ where: { id: store.id }, data: { paystackSecretKey: encryptSecret(fakeKey("sk", "live", "psconfirm")) } });
    signIn(owner);
    // Not yet checked: no button, and no confirm.
    expect(renderToStaticMarkup(await page(store.slug, order.reference))).not.toContain("I refunded in");
    expect(await confirmCancelRefund(store.id, order.reference, owner.id)).toEqual({ ok: false });
    // A check whose list can't be matched (a dashboard refund Kgosi doesn't know).
    const fetcher = vi.fn(async () => ({ status: 200, json: async () => ({ status: true, data: [{ amount: 1000, status: "processed", createdAt: new Date().toISOString() }] }) }));
    expect(await cancelOrder(store.id, order.reference, "asked", owner.id, new Date(), fetcher)).toEqual({ ok: false, reason: "refund_unknown" });
    expect(await prisma.refundAttempt.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ state: "unknown", code: CHECKED_UNCLEAR });
    const html = renderToStaticMarkup(await page(store.slug, order.reference));
    expect(html).toMatch(/<button type="submit" class="[^"]*btn[^"]* [^"]*quiet[^"]*">I refunded in Paystack<\/button>/);
    refundCalls.length = 0;
    expect(await confirmCancelRefund(store.id, order.reference, owner.id)).toEqual({ ok: true, orderId: order.id });
    expect(refundCalls).toHaveLength(0);
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "cancelled", refundState: "sent", refundCents: 56000 });
    delete process.env.PAYSTACK_MODE;
  });
});

describe("the order page's Cancel order button (FI-order)", () => {
  const orderPage = async (slug: string, ref: string) =>
    renderToStaticMarkup((await OrderPage({ params: Promise.resolve({ slug, ref }), searchParams: Promise.resolve({}) })) as ReactElement);
  it("shows to the owner only while the steps are open, on a paid order only", async () => {
    const { store, shirt, socks } = await makeStore("btn", owner.id, staff.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid" });
    const href = `href="/dashboard/${store.slug}/orders/${order.reference}/cancel"`;
    signIn(owner);
    // Shut (ORDER_CANCEL=off): nothing new is visible.
    process.env.ORDER_CANCEL = "off";
    let html = await orderPage(store.slug, order.reference);
    expect(html).not.toContain("Cancel order");
    expect(html).not.toContain(href);
    delete process.env.ORDER_CANCEL;
    html = await orderPage(store.slug, order.reference);
    expect(html).toContain(href);
    expect(html).toMatch(/cancel<\/span>Cancel order<\/a>/);
    expect(html.indexOf("Mark as sent")).toBeLessThan(html.indexOf("Cancel order"));
    // An order the steps don't accept shows no button.
    const waiting = await makeOrder(store.id, shirt.id, socks.id);
    expect(await orderPage(store.slug, waiting.reference)).not.toContain("Cancel order");
    // Staff never see it.
    signIn(staff);
    expect(await orderPage(store.slug, order.reference)).not.toContain("Cancel order");
  });
});

describe("OR-cancel and OR-cancelled pages", () => {
  it("opens for the store's owner only, and only while the steps are open", async () => {
    const { store, shirt, socks } = await makeStore("page", owner.id, staff.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid" });
    expect(await outcome(() => page(store.slug, order.reference))).toMatch(/^REDIRECT \/signin/);
    signIn(owner);
    // Shut with ORDER_CANCEL=off.
    process.env.ORDER_CANCEL = "off";
    expect(await outcome(() => page(store.slug, order.reference))).toBe("NOT_FOUND");
    delete process.env.ORDER_CANCEL;
    signIn(staff);
    expect(await outcome(() => page(store.slug, order.reference))).toBe("NOT_FOUND");
    signIn(owner);
    expect(await outcome(() => page(store.slug, "KS-NONE"))).toBe("NOT_FOUND");
    const html = renderToStaticMarkup(await page(store.slug, order.reference));
    expect(html).toContain(`Cancel order ${order.reference}?`);
    expect(html).toContain("Order · 19 Dec, 08:20");
    expect(html).toContain("Paid, not sent yet");
    expect(html).toContain("What happens");
    expect(html).toContain("Thabo P. gets R560 back through PayFast, to how they paid.");
    expect(html).toContain("The 2 items go back in stock.");
    expect(html).toContain("We email Thabo that the order is cancelled.");
    expect(html).toContain("You can’t undo this.");
    expect(html).toContain("Why are you cancelling?");
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    expect(html).toMatch(/checked="" value="stock"/);
    expect(html).toContain("The shopper asked");
    expect(html).toContain("Something else");
    expect(html).toContain("Cancel order and refund R560");
    expect(html).toContain(`href="/dashboard/${store.slug}/orders/${order.reference}"`);
    expect(html).toContain("Keep the order");
    // Another state goes back to the order's page.
    const waiting = await makeOrder(store.id, shirt.id, socks.id);
    expect(await outcome(() => page(store.slug, waiting.reference))).toBe(`REDIRECT /dashboard/${store.slug}/orders/${waiting.reference}`);
  });

  it("cancels through the action, then shows OR-cancelled", async () => {
    const { store, shirt, socks } = await makeStore("act", owner.id, staff.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", deliveryCents: 9500, totalCents: 65500, discountCode: "TEN", discountCents: 0 });
    const target = `/dashboard/${store.slug}/orders/${order.reference}`;
    signIn(staff);
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "stock" })))).toBe("NOT_FOUND");
    signIn(owner);
    // Shut: back to the order, nothing changes.
    process.env.ORDER_CANCEL = "off";
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "stock" })))).toBe(`REDIRECT ${target}`);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: shirt.id } })).stock).toBe(shirt.stock);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(socks.stock);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id } })).toBe(0);
    delete process.env.ORDER_CANCEL;
    // The success address on a paid order goes back to the order's page.
    expect(await outcome(() => page(store.slug, order.reference, true))).toBe(`REDIRECT ${target}`);
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "whatever" })))).toBe(`REDIRECT ${target}/cancel`);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "asked" })))).toBe(`REDIRECT ${target}/cancel?done=1`);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).cancelReason).toBe("asked");
    // A second press finds it cancelled.
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "asked" })))).toBe(`REDIRECT ${target}/cancel`);
    expect(await outcome(() => cancelOrderAction("BAD SLUG", "x y", formOf({ reason: "asked" })))).toBe("NOT_FOUND");

    const done = renderToStaticMarkup(await page(store.slug, order.reference, true));
    expect(done).toContain(`Order ${order.reference} cancelled. R655 sent back through PayFast and Thabo has been emailed.`);
    expect(done).toContain('role="status"');
    expect(done).toContain("Cancelled");
    expect(done).toContain("Refunded R655");
    expect(done).toContain("Linen shirt, M × 1");
    expect(done).toContain("Delivery");
    expect(done).toContain("Both items are back in stock.");
    expect(done).toContain("Back to orders");
    expect(done).toContain(`href="/dashboard/${store.slug}/orders"`);
    const later = renderToStaticMarkup(await page(store.slug, order.reference));
    expect(later).not.toContain('role="status"');
  });

  it("shows a discount line and rate-limits cancels per owner", async () => {
    const { store, shirt, socks } = await makeStore("limit", owner.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "cancelled", refundCents: 51000, cancelledAt: new Date(), discountCode: "SAVE", discountCents: 5000 });
    signIn(owner);
    delete process.env.ORDER_CANCEL;
    expect(renderToStaticMarkup(await page(store.slug, order.reference))).toContain("Discount · SAVE");
    process.env.RATE_LIMIT = "on";
    const target = `/dashboard/${store.slug}/orders/${order.reference}/cancel`;
    for (let i = 0; i < LIMITS.orderCancel.limit; i++) await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "asked" })));
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "asked" })))).toBe(`REDIRECT ${target}`);
    // And per store, whoever presses.
    resetRateLimits();
    for (let i = 0; i < LIMITS.orderCancel.limit; i++) hit(`order-cancel-store:${store.id}`, LIMITS.orderCancel);
    expect(await outcome(() => cancelOrderAction(store.slug, order.reference, formOf({ reason: "asked" })))).toBe(`REDIRECT ${target}`);
  });
});

describe("OR-cancel's \"I refunded in PayFast\" for an unclear PayFast cancel", () => {
  const timeout = () => Object.assign(new Error("slow"), { name: "TimeoutError" });
  async function unclearCancel(tag: string, extra: Record<string, unknown> = {}) {
    const { store, shirt, socks } = await makeStore(tag, owner.id, staff.id);
    const order = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", ...extra });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(timeout())));
    expect(await cancelOrder(store.id, order.reference, "asked", owner.id)).toEqual({ ok: false, reason: "refund_unknown" });
    // From here every call is counted: none may be made.
    refundCalls.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        refundCalls.push(url);
        return { status: 200, json: async () => ({ status: "success" }) };
      }),
    );
    return { store, shirt, socks, order };
  }

  it("shows the drawn button, with OR-refund-failed's look, only for an unclear PayFast cancel", async () => {
    const { store, order } = await unclearCancel("cbshow");
    signIn(owner);
    const html = renderToStaticMarkup(await page(store.slug, order.reference));
    expect(html).toContain("I refunded in PayFast");
    expect(html).toMatch(/<button type="submit" class="[^"]*btn[^"]* [^"]*quiet[^"]*">I refunded in PayFast<\/button>/);
    // Not for a plain paid order, nor a Paystack one (Paystack is asked instead).
    const { store: s2, shirt, socks } = await makeStore("cbplain", owner.id);
    const plain = await makeOrder(s2.id, shirt.id, socks.id, { status: "paid" });
    expect(renderToStaticMarkup(await page(s2.slug, plain.reference))).not.toContain("I refunded in");
    const ps = await makeOrder(s2.id, shirt.id, socks.id, { status: "paid", refundState: "unknown", paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "77" });
    expect(renderToStaticMarkup(await page(s2.slug, ps.reference))).not.toContain("I refunded in");
    const tryOf = (state: string, code: string | null, provider = "payfast", createdAt = new Date()) => ({ state, code, provider, createdAt });
    expect(canConfirmCancelRefund({ status: "paid", refundState: "unknown", paymentProvider: "payfast" }, tryOf("unknown", "timeout"))).toBe(true);
    expect(canConfirmCancelRefund({ status: "paid", refundState: null, paymentProvider: "payfast" }, tryOf("unknown", "timeout"))).toBe(false);
    expect(canConfirmCancelRefund({ status: "paid", refundState: "unknown", paymentProvider: "payfast" }, null)).toBe(false);
    // A fresh "sending" try is still in flight; a stale one is unclear.
    expect(canConfirmCancelRefund({ status: "paid", refundState: "sending", paymentProvider: "payfast" }, tryOf("sending", null))).toBe(false);
    expect(canConfirmCancelRefund({ status: "paid", refundState: "sending", paymentProvider: "payfast" }, tryOf("sending", null, "payfast", new Date(Date.now() - STALE_SENDING_MS - 1000)))).toBe(true);
    // Paystack: only once a check came back unclear; never across providers.
    const psOrd = { status: "paid", refundState: "unknown", paymentProvider: "paystack" };
    expect(canConfirmCancelRefund(psOrd, tryOf("unknown", "timeout", "paystack"))).toBe(false);
    expect(canConfirmCancelRefund(psOrd, tryOf("unknown", CHECKED_UNCLEAR, "paystack"))).toBe(true);
    expect(canConfirmCancelRefund(psOrd, tryOf("unknown", CHECKED_UNCLEAR, "payfast"))).toBe(false);
  });

  it("finishes the cancel as an accepted refund would, never calls PayFast, and names who confirmed", async () => {
    const { store, shirt, socks, order } = await unclearCancel("cbdone");
    const now = new Date("2027-01-01T18:00:00Z");
    expect(await confirmCancelRefund(store.id, order.reference, owner.id, now)).toEqual({ ok: true, orderId: order.id });
    expect(refundCalls).toHaveLength(0);
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
      status: "cancelled",
      cancelledAt: now,
      cancelReason: "asked",
      refundState: "sent",
      refundCents: 56000,
    });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: shirt.id } })).stock).toBe(6);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } })).toBe(1);
    expect(await prisma.refundAttempt.findMany({ where: { orderId: order.id }, select: { state: true, cents: true, byUserId: true, confirmedByUserId: true, doneAt: true } })).toEqual([
      { state: "owner", cents: 56000, byUserId: owner.id, confirmedByUserId: owner.id, doneAt: now },
    ]);
    // Twice: the try is no longer unknown, so nothing changes again.
    expect(await confirmCancelRefund(store.id, order.reference, owner.id)).toEqual({ ok: false });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } })).toBe(1);
    // The success line shows, and the button is gone.
    signIn(owner);
    const html = renderToStaticMarkup(await page(store.slug, order.reference, true));
    expect(html).toContain(`Order ${order.reference} cancelled. R560 sent back through PayFast`);
    expect(html).not.toContain("I refunded in");
  });

  it("two presses at once finish it once", async () => {
    const { store, socks, order } = await unclearCancel("cbrace");
    const results = await Promise.all([confirmCancelRefund(store.id, order.reference, owner.id), confirmCancelRefund(store.id, order.reference, owner.id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: socks.id } })).stock).toBe(5);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_CANCELLED_KIND } })).toBe(1);
  });

  it("never works on another store's order, a try that isn't unknown, or a non-PayFast order", async () => {
    const { order } = await unclearCancel("cbother");
    const { store: mine } = await makeStore("cbmine", owner.id);
    expect(await confirmCancelRefund(mine.id, order.reference, owner.id)).toEqual({ ok: false });
    expect(await confirmCancelRefund(mine.id, "bad ref'", owner.id)).toEqual({ ok: false });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
    // A try still sending (not unknown).
    const { store, shirt, socks } = await makeStore("cbsending", owner.id);
    const held = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", refundState: "unknown", refundCents: 56000 });
    await prisma.refundAttempt.create({ data: { storeId: store.id, orderId: held.id, kind: "cancel", cents: 56000, provider: "payfast", byUserId: owner.id, state: "sending" } });
    expect(await confirmCancelRefund(store.id, held.reference, owner.id)).toEqual({ ok: false });
    // A return's unknown try doesn't count as the cancel's.
    await prisma.refundAttempt.updateMany({ where: { orderId: held.id }, data: { state: "unknown", kind: "return" } });
    expect(await confirmCancelRefund(store.id, held.reference, owner.id)).toEqual({ ok: false });
    // Paystack.
    const ps = await makeOrder(store.id, shirt.id, socks.id, { status: "paid", refundState: "unknown", paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "78" });
    await prisma.refundAttempt.create({ data: { storeId: store.id, orderId: ps.id, kind: "cancel", cents: 56000, provider: "paystack", byUserId: owner.id, state: "unknown" } });
    expect(await confirmCancelRefund(store.id, ps.reference, owner.id)).toEqual({ ok: false });
    expect(await prisma.storeOrder.count({ where: { id: { in: [held.id, ps.id] }, status: "cancelled" } })).toBe(0);
    expect(refundCalls).toHaveLength(0);
  });

  it("the action: owner only, shut with the switch, rate limited, and sends no refund call", async () => {
    const { store, order } = await unclearCancel("cbaction");
    const target = `/dashboard/${store.slug}/orders/${order.reference}`;
    signIn(staff);
    expect(await outcome(() => confirmCancelRefundAction(store.slug, order.reference))).not.toBe(`REDIRECT ${target}/cancel?done=1`);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
    signIn(owner);
    process.env.ORDER_CANCEL = "off";
    expect(await outcome(() => confirmCancelRefundAction(store.slug, order.reference))).toBe(`REDIRECT ${target}`);
    delete process.env.ORDER_CANCEL;
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < LIMITS.orderCancel.limit; i++) hit(`order-cancel:${owner.id}`, LIMITS.orderCancel);
    expect(await outcome(() => confirmCancelRefundAction(store.slug, order.reference))).toBe(`REDIRECT ${target}/cancel`);
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
    resetRateLimits();
    expect(await outcome(() => confirmCancelRefundAction(store.slug, order.reference))).toBe(`REDIRECT ${target}/cancel?done=1`);
    expect(await outcome(() => confirmCancelRefundAction(store.slug, order.reference))).toBe(`REDIRECT ${target}/cancel`);
    expect(refundCalls).toHaveLength(0);
  });

  it("an owner-confirmed cancel try counts against what can still be refunded", async () => {
    const { store, order } = await unclearCancel("cbcount");
    await confirmCancelRefund(store.id, order.reference, owner.id);
    const { refundableCents } = await import("@/lib/shop/refund");
    expect(await refundableCents(prisma as never, order)).toBe(0);
  });
});
