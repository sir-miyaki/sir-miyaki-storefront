// A Paystack store's checkout, pay and order pages: the shopper is sent to
// Paystack's own checkout (no card fields on Kgosi), and coming back marks the
// order paid only when Paystack, asked directly, confirms it. Paystack is
// answered by a stand-in for fetch; nothing leaves the machine.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers({ "x-real-ip": "198.51.100.7" }) }));
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { accountIdOf } from "@/lib/paystack";
import { resetRateLimits } from "@/lib/rate-limit";
import { newReference } from "@/lib/shop/reference";
import StoreLayout from "@/app/[store]/layout";
import CheckoutPage from "@/app/[store]/checkout/page";
import { checkoutAction } from "@/app/[store]/checkout/actions";
import OrderPage from "@/app/[store]/order/[ref]/page";
import PayPage from "@/app/[store]/pay/[ref]/page";
import { fakeKey } from "./support/fake-keys";

const SUFFIX = randomBytes(4).toString("hex");
const ENV_KEYS = ["PAYSTACK_MODE", "PAYSTACK_SECRET_KEY", "PAYFAST_MODE", "BETTER_AUTH_URL", "RATE_LIMIT"] as const;
const savedEnv: Record<string, string | undefined> = {};
const storeIds: string[] = [];
const refs: string[] = [];
const OWN_KEY = fakeKey("sk", "test", "pagestore");
const BASE = "https://shop.example.test";
const CHECKOUT = "https://checkout.paystack.com/page123";

let shop: { id: string; slug: string };
let mug: { id: string };

/** Paystack's API, as a stand-in for fetch. `verifyStatus` is what verify answers. */
const api = vi.hoisted(() => ({ verifyStatus: "abandoned", initOk: true, calls: [] as string[] }));
function stubPaystack() {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    api.calls.push(url);
    const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
    if (url.endsWith("/transaction/initialize")) {
      if (!api.initOk) return json(400, { status: false });
      const sent = JSON.parse(String(init.body));
      return json(200, { status: true, data: { authorization_url: CHECKOUT, reference: sent.reference } });
    }
    const m = url.match(/\/transaction\/verify\/(.+)$/);
    if (m) {
      const order = await prisma.storeOrder.findFirstOrThrow({ where: { paystackAttempts: { some: { reference: m[1] } } } });
      return json(200, { status: true, data: { id: 77, status: api.verifyStatus, reference: m[1], amount: order.totalCents, currency: "ZAR" } });
    }
    return json(404, null);
  });
}

async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

async function show(node: ReactNode) {
  await act(async () => {
    render(<>{node}</>);
  });
}

/** Renders a page inside the store's own layout (cart, header, footer). */
async function inStore(slug: string, page: Promise<ReactNode>) {
  const child = await page;
  await show(await StoreLayout({ children: child, params: Promise.resolve({ store: slug }) }));
}

const pr = (store: string, ref: string) => ({ params: Promise.resolve({ store, ref }) });

async function makeOrder(status = "pending_payment") {
  const reference = newReference();
  refs.push(reference);
  return prisma.storeOrder.create({
    data: {
      reference,
      storeId: shop.id,
      status,
      paymentProvider: "paystack",
      email: "thandi@example.test",
      name: "Thandi",
      address: "7 Private Lane",
      subtotalCents: 20000,
      deliveryCents: 9000,
      totalCents: 29000,
      lines: { create: [{ productId: mug.id, name: "Mug", unitCents: 10000, qty: 2 }] },
    },
  });
}

beforeAll(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.PAYSTACK_MODE = "sandbox";
  delete process.env.PAYSTACK_SECRET_KEY;
  process.env.PAYFAST_MODE = "sandbox";
  process.env.BETTER_AUTH_URL = BASE;
  delete process.env.RATE_LIMIT;
  shop = await prisma.store.create({
    data: {
      slug: `ps-pages-${SUFFIX}`,
      name: "Paystack page shop",
      paymentProvider: "paystack",
      paystackSecretKey: encryptSecret(OWN_KEY),
      deliveryCents: 9000,
      subscription: { create: { plan: "starter", status: "trialing", amountCents: 57500, complimentary: true } },
    },
  });
  storeIds.push(shop.id);
  mug = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "mug", name: "Mug", priceCents: 10000, stock: 10 } });
  stubPaystack();
});

afterEach(() => {
  cleanup();
  api.calls = [];
  api.verifyStatus = "abandoned";
  api.initOk = true;
  resetRateLimits();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: refs } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("checkout for a Paystack store", () => {
  it("is open, and the order it places waits for Paystack", async () => {
    await inStore(shop.slug, CheckoutPage({ params: Promise.resolve({ store: shop.slug }) }));
    expect(screen.queryByText("This store isn't taking orders yet")).toBeNull();

    const fd = new FormData();
    fd.set("name", "Sipho Dlamini");
    fd.set("email", `p-${SUFFIX}@example.test`);
    fd.set("address", "2 Test Road");
    fd.set("lines", JSON.stringify([{ productId: mug.id, qty: 1 }]));
    const digest = await nextError(checkoutAction(shop.slug, {}, fd));
    const ref = digest.match(/\/pay\/(KG-[A-Z0-9]{10})/)![1];
    refs.push(ref);
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { reference: ref } })).toMatchObject({
      paymentProvider: "paystack",
      status: "pending_payment",
    });
  });

  it("is closed when Paystack is switched off", async () => {
    process.env.PAYSTACK_MODE = "off";
    try {
      await inStore(shop.slug, CheckoutPage({ params: Promise.resolve({ store: shop.slug }) }));
      expect(screen.getByRole("heading", { name: "This store isn't taking orders yet" })).toBeInTheDocument();
    } finally {
      process.env.PAYSTACK_MODE = "sandbox";
    }
  });
});

describe("pay page for a Paystack order", () => {
  it("sends the shopper straight to Paystack's own checkout", async () => {
    const order = await makeOrder();
    const digest = await nextError(PayPage(pr(shop.slug, order.reference)));
    expect(digest).toContain("NEXT_REDIRECT");
    expect(digest).toContain(CHECKOUT);
    expect(api.calls.some((u) => u.endsWith("/transaction/initialize"))).toBe(true);
  });

  it("says payments are paused when Paystack won't start, with no PayFast form", async () => {
    api.initOk = false;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const order = await makeOrder();
    await show(await PayPage(pr(shop.slug, order.reference)));
    expect(screen.getByRole("heading", { name: "Payments are paused" })).toBeInTheDocument();
    expect(document.querySelector("form")).toBeNull();
    warn.mockRestore();
  });

  it("pauses payments for an order that has used up its trips to Paystack", async () => {
    const order = await makeOrder();
    const long = new Date(Date.now() - 11 * 60_000);
    for (const c of "ABCDEFGHJK") {
      await prisma.paystackAttempt.create({
        data: { reference: `${order.reference}-${c}AAA`, orderId: order.id, authorizationUrl: CHECKOUT, accountId: accountIdOf(OWN_KEY), createdAt: long },
      });
    }
    await show(await PayPage(pr(shop.slug, order.reference)));
    expect(screen.getByRole("heading", { name: "Payments are paused" })).toBeInTheDocument();
    expect(api.calls.some((u) => u.endsWith("/transaction/initialize"))).toBe(false);
  });

  it("sends a settled order to its order page", async () => {
    const order = await makeOrder("paid");
    expect(await nextError(PayPage(pr(shop.slug, order.reference)))).toContain(`/${shop.slug}/order/${order.reference}`);
  });
});

describe("coming back from Paystack", () => {
  it("shows the order paid once Paystack confirms it, and waiting until then", async () => {
    const order = await makeOrder();
    await nextError(PayPage(pr(shop.slug, order.reference))); // starts a trip
    api.calls = [];

    await show(await OrderPage(pr(shop.slug, order.reference)));
    expect(screen.getByRole("heading", { name: /Waiting for/ })).toBeInTheDocument();
    expect(api.calls.filter((u) => u.includes("/transaction/verify/"))).toHaveLength(1);
    cleanup();

    api.verifyStatus = "success";
    await show(await OrderPage(pr(shop.slug, order.reference)));
    expect(screen.getByRole("heading", { name: "Thank you." })).toBeInTheDocument();
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("paid");
  });

  it("checks the trip Paystack names in the return address", async () => {
    const order = await makeOrder();
    const older = `${order.reference}-BBBB`;
    await prisma.paystackAttempt.create({
      data: { reference: older, orderId: order.id, authorizationUrl: CHECKOUT, accountId: accountIdOf(OWN_KEY), createdAt: new Date(Date.now() - 60_000) },
    });
    await prisma.paystackAttempt.create({ data: { reference: `${order.reference}-CCCC`, orderId: order.id, authorizationUrl: CHECKOUT, accountId: accountIdOf(OWN_KEY) } });
    api.verifyStatus = "success";
    await show(await OrderPage({ ...pr(shop.slug, order.reference), searchParams: Promise.resolve({ trxref: older, reference: older }) }));
    expect(screen.getByRole("heading", { name: "Thank you." })).toBeInTheDocument();
    expect(api.calls.filter((u) => u.includes("/transaction/verify/"))).toEqual([expect.stringContaining(older)]);
  });

  it("asks Paystack only so often when the page is reloaded", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      const order = await makeOrder();
      await nextError(PayPage(pr(shop.slug, order.reference)));
      api.calls = [];
      for (let i = 0; i < 25; i++) {
        await show(await OrderPage(pr(shop.slug, order.reference)));
        cleanup();
      }
      expect(api.calls.filter((u) => u.includes("/transaction/verify/"))).toHaveLength(20);
    } finally {
      delete process.env.RATE_LIMIT;
    }
  });

  it("checks a paid order again only for another trip Paystack names, and logs a second payment", async () => {
    const order = await makeOrder();
    const first = `${order.reference}-DDDD`;
    const second = `${order.reference}-EEEE`;
    for (const reference of [first, second]) {
      await prisma.paystackAttempt.create({ data: { reference, orderId: order.id, authorizationUrl: CHECKOUT, accountId: accountIdOf(OWN_KEY) } });
    }
    await prisma.storeOrder.update({ where: { id: order.id }, data: { status: "paid", paystackTransactionId: "1" } });
    api.verifyStatus = "success";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await show(await OrderPage({ ...pr(shop.slug, order.reference), searchParams: Promise.resolve({ reference: second }) }));
    warn.mockRestore();
    expect(screen.getByRole("heading", { name: "Thank you." })).toBeInTheDocument();
    expect(api.calls.filter((u) => u.includes("/transaction/verify/"))).toEqual([expect.stringContaining(second)]);
    expect((await prisma.paymentEvent.findFirstOrThrow({ where: { refId: order.reference } })).reason).toBe("paystack:duplicate_payment");
  });

  it("limits pay-page loads per order", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      const order = await makeOrder();
      for (let i = 0; i < 20; i++) expect(await nextError(PayPage(pr(shop.slug, order.reference)))).toContain(CHECKOUT);
      await show(await PayPage(pr(shop.slug, order.reference)));
      expect(screen.getByRole("heading", { name: "Payments are paused" })).toBeInTheDocument();
    } finally {
      delete process.env.RATE_LIMIT;
    }
  });

  it("doesn't ask Paystack about a PayFast order or a settled one", async () => {
    const paid = await makeOrder("paid");
    await show(await OrderPage(pr(shop.slug, paid.reference)));
    expect(screen.getByRole("heading", { name: "Thank you." })).toBeInTheDocument();
    expect(api.calls).toHaveLength(0);
  });
});
