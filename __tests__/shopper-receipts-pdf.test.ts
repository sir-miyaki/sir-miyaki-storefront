// @vitest-environment node
// Step 10, helper F: the shopper's PDFs (DOC-shop-invoice, DOC-shop-receipt)
// from the download route and in EM-receipt's attachments, and "Email me a
// copy" sending straight away. In node, where the PDF maker's fonts load.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";

type Cookie = { name: string; value: string; maxAge?: number };
const browser = vi.hoisted(() => ({ jar: new Map<string, { value: string }>(), ip: "10.0.0.1", push: [] as string[] }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (browser.jar.has(name) ? { name, value: browser.jar.get(name)!.value } : undefined),
    set: (c: Cookie) => {
      if (c.maxAge === 0) browser.jar.delete(c.name);
      else browser.jar.set(c.name, { value: c.value });
    },
  }),
  headers: async () => new Headers({ "x-real-ip": browser.ip }),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push: (h: string) => browser.push.push(h), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import * as auth from "@/lib/shop/shopper-auth";
import { resetRateLimits } from "@/lib/rate-limit";
import { markOrderPaid } from "@/lib/shop/paid";
import { buildAttachments } from "@/lib/email/send";
import { newReference } from "@/lib/shop/reference";
import { ORDER_RECEIPT_KIND, loadOrderDocument, orderDocFiles, receiptEmails, type OrderDocContext } from "@/lib/dashboard/order-documents";
import {
  COPY_ORDER_LIMIT,
  COPY_VISITOR_LIMIT,
  SHOP_RECEIPT_COPY_KIND,
  emailShopperCopy,
  isShopDocRef,
  queueShopReceipt,
  receiptPath,
  shopDocPath,
  shopInvoiceSpec,
  shopReceiptEmail,
  shopReceiptSpec,
  shopperOrderAccess,
} from "@/lib/shop/receipts";
import { deliveryWord, itemsWord, orderDetailPath, orderHref, orderTag, slotDay, slotWhen, trackPath } from "@/lib/shop/order-history-words";
import { MAX_LISTED, orderBagItems, shopperOrders, shopperPaidOrder } from "@/lib/shop/order-history";
import { emailCopyAction } from "@/app/[store]/order/[ref]/receipt/actions";
import { GET as pdfGET } from "@/app/[store]/order/[ref]/[file]/route";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
type Store = { id: string; slug: string; name: string; kind: string };
let grocery: Store;
let street: Store;
let other: Store;
let held: Store;
const PASSWORD = "plenty of words here";
const PAID_AT = new Date("2026-12-02T08:14:00Z"); // 10:14 in South Africa

async function makeStore(tag: string, data: Record<string, unknown> = {}): Promise<Store> {
  const s = await prisma.store.create({
    data: {
      slug: `sr-${tag}-${SUFFIX}`,
      name: `Kgosi demo: Sr ${tag}`,
      isDemo: true,
      kind: "Grocery",
      contactEmail: "shop@example.test",
      ...data,
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } },
    },
  });
  storeIds.push(s.id);
  return { id: s.id, slug: s.slug, name: s.name, kind: s.kind ?? "" };
}

async function makeOrder(store: Store, data: Record<string, unknown> = {}, lines?: { name: string; unitCents: number; qty: number; productId?: string }[]) {
  return prisma.storeOrder.create({
    data: {
      reference: newReference(),
      storeId: store.id,
      email: `buyer-${SUFFIX}@example.test`,
      name: "Thandi Mokoena",
      address: "12 Jacaranda Street\nMelville, Johannesburg 2092",
      subtotalCents: 69000,
      deliveryCents: 16000,
      totalCents: 85000,
      ...data,
      lines: { create: lines ?? [{ name: "Meridian Tee", unitCents: 69000, qty: 1 }] },
    },
    include: { lines: true },
  });
}

/** Paid the only way an order can be: lib/shop/paid.ts after a verified notice. */
async function pay(store: Store, order: { id: string }, at = PAID_AT) {
  expect(await markOrderPaid({ id: order.id, storeId: store.id, lines: [] }, { payfastPaymentId: "2201 4471" })).toBe(true);
  await prisma.storeOrder.update({ where: { id: order.id }, data: { paidAt: at } });
}

async function makeShopper(store: Store, tag: string) {
  browser.jar.clear();
  const email = `${tag}-${SUFFIX}@example.com`;
  const res = await auth.createShopper(store.slug, { firstName: "Thandi", lastName: "Mokoena", email, password: PASSWORD }, new Headers({ "x-real-ip": browser.ip }));
  if (!res.ok) throw new Error(JSON.stringify(res));
  const mail = await prisma.emailOutbox.findFirstOrThrow({ where: { storeId: store.id, kind: "shopper_confirm", to: email }, orderBy: { createdAt: "desc" } });
  const done = await auth.confirmShopper(store.slug, mail.body.match(/confirm\?token=([A-Za-z0-9_-]{43})/)![1]);
  if (!done.ok) throw new Error("not confirmed");
  return (await auth.getShopper(store.slug))!;
}

const params = (store: string, ref: string) => Promise.resolve({ store, ref });
const q = (o: Record<string, string> = {}) => Promise.resolve(o);
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
const pdf = (slug: string, ref: string, file: string, ip = browser.ip) =>
  pdfGET(new NextRequest(`http://localhost/${slug}/order/${ref}/${file}`, { headers: { "x-real-ip": ip } }), { params: Promise.resolve({ store: slug, ref, file }) });

let guestPaid: Awaited<ReturnType<typeof makeOrder>>;
let guestWaiting: Awaited<ReturnType<typeof makeOrder>>;

beforeAll(async () => {
  grocery = await makeStore("gr");
  street = await makeStore("st", { kind: "Clothing" });
  other = await makeStore("other");
  held = await makeStore("held", { status: "on_hold" });
  guestPaid = await makeOrder(street);
  await pay(street, guestPaid);
  guestWaiting = await makeOrder(street);
});

beforeEach(() => {
  browser.jar.clear();
  browser.push = [];
  browser.ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
});

afterEach(() => {
  resetRateLimits();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.$disconnect();
});

describe("the shopper's PDFs", () => {
  it("the sender builds the shopper's copies only for a paid order of that store", async () => {
    expect(isShopDocRef({ kind: "shop-invoice", storeId: "s", orderId: "o" })).toBe(true);
    expect(isShopDocRef({ kind: "shop-receipt", storeId: "s", orderId: 1 })).toBe(false);
    expect(isShopDocRef(null)).toBe(false);
    const files = await buildAttachments([
      { kind: "shop-invoice", storeId: street.id, orderId: guestPaid.id },
      { kind: "shop-receipt", storeId: street.id, orderId: guestPaid.id },
    ]);
    expect(files.map((f) => f.filename)).toEqual([orderDocFiles(guestPaid.reference).invoice, orderDocFiles(guestPaid.reference).receipt]);
    expect(Buffer.from(files[0].content, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    await expect(buildAttachments([{ kind: "shop-invoice", storeId: street.id, orderId: guestWaiting.id }])).rejects.toThrow("attachment_missing");
    await expect(buildAttachments([{ kind: "shop-receipt", storeId: other.id, orderId: guestPaid.id }])).rejects.toThrow("attachment_missing");
  });
});

describe("Email me a copy, sent now", () => {
  it("sends straight away where the sender is on, only the row it queued, and a failed pass leaves it", async () => {
    vi.stubEnv("RESEND_API_KEY", ["re", "test", "0".repeat(8)].join("_"));
    vi.stubEnv("EMAIL_FROM", "Kgosi <hello@example.test>");
    vi.stubEnv("APP_ENV", "staging");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await nextError(emailCopyAction(street.slug, guestPaid.reference))).toContain("?sent=1;");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.to).toEqual([`buyer-${SUFFIX}@example.test`]);
    expect(body.attachments.map((a: { filename: string }) => a.filename)).toEqual(Object.values(orderDocFiles(guestPaid.reference)));
    vi.spyOn(prisma.emailOutbox, "findMany").mockRejectedValueOnce(new Error("db"));
    expect(await nextError(emailCopyAction(street.slug, guestPaid.reference))).toContain("?sent=1;");
  });
});

describe("the PDF downloads", () => {
  it("give a paid order's copies; anything else is the same 404", async () => {
    const files = orderDocFiles(guestPaid.reference);
    for (const file of [files.invoice, files.receipt]) {
      const res = await pdf(street.slug, guestPaid.reference, file);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="${file}"`);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    }
    const w = orderDocFiles(guestWaiting.reference);
    for (const res of [
      await pdf(street.slug, guestWaiting.reference, w.invoice),
      await pdf(other.slug, guestPaid.reference, files.invoice),
      await pdf(held.slug, guestPaid.reference, files.invoice),
      await pdf(street.slug, guestPaid.reference, "INV-OTHER.pdf"),
      await pdf(street.slug, "not-a-ref", "INV-x.pdf"),
      await pdf("Bad Slug", guestPaid.reference, files.invoice),
    ]) {
      expect(res.status).toBe(404);
    }
    const s = await makeShopper(grocery, "pdf");
    const order = await makeOrder(grocery, { shopperId: s.id });
    await pay(grocery, order);
    const f = orderDocFiles(order.reference);
    expect((await pdf(grocery.slug, order.reference, f.receipt)).status).toBe(200);
    browser.jar.clear();
    expect((await pdf(grocery.slug, order.reference, f.receipt)).status).toBe(404);
  });

  it("are limited per visitor", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const missing = "KG-22222222NN";
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await pdf(street.slug, missing, orderDocFiles(missing).invoice, "10.9.9.9")).status;
    expect(last).toBe(429);
  });
});

