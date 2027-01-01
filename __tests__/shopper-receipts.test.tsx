// Step 10, helper F: the shopper after an order. ST-receipt, ST-receipt-sent
// and ST-receipt-error (every store), DOC-shop-invoice and DOC-shop-receipt,
// EM-receipt as the first receipt, the account's orders list (GR-account,
// ST-account's body) and GN-order-detail. Runs against the helper's own test
// database; next/headers is a cookie jar per "browser". Every row made here
// carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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
import { docDate } from "@/lib/plan-documents";
import { prisma } from "@/lib/db";
import * as auth from "@/lib/shop/shopper-auth";
import { resetRateLimits } from "@/lib/rate-limit";
import { markOrderPaid } from "@/lib/shop/paid";
import { buildAttachments } from "@/lib/email/send";
import { newReference } from "@/lib/shop/reference";
import { readCart } from "@/lib/shop/cart";
import { ORDER_RECEIPT_KIND, loadOrderDocument, orderDocFiles, receiptEmails, type OrderDocContext } from "@/lib/dashboard/order-documents";
import {
  COPY_ORDER_LIMIT,
  COPY_SENT_WINDOW_MS,
  COPY_VISITOR_LIMIT,
  SHOP_RECEIPT_COPY_KIND,
  copyRecentlyQueued,
  emailShopperCopy,
  isShopDocRef,
  queueShopReceipt,
  receiptErrorFacts,
  receiptPath,
  shopDocPath,
  shopInvoiceSpec,
  shopReceiptEmail,
  shopReceiptSpec,
  shopperOrderAccess,
} from "@/lib/shop/receipts";
import { deliveryWord, itemsWord, orderDetailPath, orderHref, orderTag, slotDay, slotWhen, trackPath } from "@/lib/shop/order-history-words";
import { MAX_LISTED, orderBagItems, shopperOrders, shopperPaidOrder } from "@/lib/shop/order-history";
import { AddAllAgain } from "@/components/storefront/account/AddAllAgain";
import ReceiptPage from "@/app/[store]/order/[ref]/receipt/page";
import { emailCopyAction } from "@/app/[store]/order/[ref]/receipt/actions";
import { GET as pdfGET } from "@/app/[store]/order/[ref]/[file]/route";
import AccountPage from "@/app/[store]/account/page";
import OrderDetailPage from "@/app/[store]/account/orders/[ref]/page";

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
async function show(node: ReactNode) {
  await act(async () => {
    render(<>{node}</>);
  });
}
const has = (t: string) => expect(screen.getAllByText((_, el) => el?.textContent === t).length).toBeGreaterThan(0);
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
  cleanup();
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

async function ctxOf(store: Store, id: string): Promise<OrderDocContext> {
  return (await loadOrderDocument(store.id, id))!;
}

describe("DOC-shop-invoice and DOC-shop-receipt", () => {
  it("are the drawn documents, with the shopper's full name and their own words", async () => {
    const ctx = await ctxOf(street, guestPaid.id);
    const code = guestPaid.reference.slice(3);
    const inv = shopInvoiceSpec(ctx);
    expect(inv).toMatchObject({
      brand: { kind: "store", name: "Sr st" },
      title: "Invoice",
      number: `INV-${code}`,
      parties: [
        { label: "From", name: street.name, detail: `kgosi.shop/${street.slug}` },
        { label: "To", name: "Thandi Mokoena", detail: "12 Jacaranda Street, Melville, Johannesburg 2092" },
      ],
      facts: [
        { label: "Invoice", value: `INV-${code}` },
        { label: "Order", value: guestPaid.reference },
        { label: "Date", value: "02 Dec 2026" },
      ],
      lines: [
        { label: "Meridian Tee × 1", amount: "R690" },
        { label: "Delivery", amount: "R160" },
      ],
      total: { label: "Total", amount: "R850" },
      stamp: "Paid in full on 02 Dec 2026",
      note: `Sold by ${street.name}. You paid the store on PayFast. This store runs on Kgosi.`,
    });
    const rct = shopReceiptSpec(ctx);
    expect(rct).toMatchObject({
      title: "Receipt",
      number: `RCT-${code}`,
      parties: [{ label: "From" }, { label: "Received from", name: "Thandi Mokoena" }],
      facts: [
        { label: "Receipt", value: `RCT-${code}` },
        { label: "For order", value: guestPaid.reference },
        { label: "Paid", value: "02 Dec 2026, 10:14" },
      ],
      lines: [
        { label: "Paid on PayFast", amount: "R850" },
        { label: "PayFast reference", amount: "2201 4471" },
      ],
      total: { label: "Amount received", amount: "R850" },
      stamp: "Payment received",
      note: `Thank you for your order. Questions? Use the Contact page at kgosi.shop/${street.slug}. This store runs on Kgosi.`,
    });
    // Never card details: only what the order holds.
    expect(JSON.stringify([inv, rct])).not.toMatch(/card/i);
  });

});

describe("EM-receipt", () => {
  it("is the drawn email, with a button to ST-receipt and both PDFs named", async () => {
    const ctx = await ctxOf(street, guestPaid.id);
    const e = shopReceiptEmail(ctx, "https://kgosi.shop");
    expect(e.subject).toBe(`Your receipt for order ${guestPaid.reference}`);
    const files = orderDocFiles(guestPaid.reference);
    for (const words of [
      street.name,
      `Order ${guestPaid.reference} · Receipt`,
      "Thank you, Thandi. Here&#39;s your receipt.",
      "We received your payment of R850 on PayFast on 2 December. Your invoice and receipt are attached as PDFs, and you can see them any time in your account.",
      "View your receipt",
      `href="https://kgosi.shop/${street.slug}/order/${guestPaid.reference}/receipt"`,
      "Meridian Tee × 1",
      "Total paid",
      `${files.invoice} · ${files.receipt}`,
      `Questions about your order? Reply to this email and it goes to ${street.name}. You get this email because you bought from this store. Store runs on Kgosi.`,
    ]) {
      expect(e.html).toContain(words);
    }
    expect(e.text).toContain(`View your receipt: https://kgosi.shop/${street.slug}/order/${guestPaid.reference}/receipt`);
    const nameless = shopReceiptEmail({ ...ctx, order: { ...ctx.order, name: " " } }, "https://kgosi.shop");
    expect(nameless.html).toContain("Thank you. Here&#39;s your receipt.");
  });

  it("is the first receipt: queued once when the order turns paid, with the shopper's copies, under the owner's first key", async () => {
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: street.id, dedupeKey: `${ORDER_RECEIPT_KIND}:${guestPaid.id}:first` } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: ORDER_RECEIPT_KIND, to: `buyer-${SUFFIX}@example.test`, replyTo: "shop@example.test", subject: `Your receipt for order ${guestPaid.reference}` });
    expect(rows[0].html).toContain("View your receipt");
    expect(rows[0].attachments).toEqual([
      { kind: "shop-invoice", storeId: street.id, orderId: guestPaid.id },
      { kind: "shop-receipt", storeId: street.id, orderId: guestPaid.id },
    ]);
    await queueShopReceipt(street.id, guestPaid.id);
    expect(await prisma.emailOutbox.count({ where: { storeId: street.id, dedupeKey: { startsWith: `${ORDER_RECEIPT_KIND}:${guestPaid.id}:` } } })).toBe(1);
    // The owner's order page still reads when it went.
    expect((await receiptEmails(street.id, guestPaid.id)).firstAt).not.toBeNull();
    // An unpaid order has no receipt to send.
    await queueShopReceipt(street.id, guestWaiting.id);
    expect(await prisma.emailOutbox.count({ where: { dedupeKey: { startsWith: `${ORDER_RECEIPT_KIND}:${guestWaiting.id}:` } } })).toBe(0);
  });

  it("an order whose email can't be used queues nothing", async () => {
    const bad = await makeOrder(street, { email: "not an email" });
    await pay(street, bad);
    expect(await prisma.emailOutbox.count({ where: { dedupeKey: { startsWith: `${ORDER_RECEIPT_KIND}:${bad.id}:` } } })).toBe(0);
  });
});

describe("who may see an order's documents", () => {
  it("an order placed signed out: anyone with its reference, while paid; nothing else", async () => {
    const ok = await shopperOrderAccess(street, guestPaid.reference);
    expect(ok.ok && ok.accountEmail).toBe(null);
    expect(await shopperOrderAccess(street, guestWaiting.reference)).toEqual({ ok: false, reason: "not_found" });
    expect(await shopperOrderAccess(other, guestPaid.reference)).toEqual({ ok: false, reason: "not_found" });
    expect(await shopperOrderAccess(street, "KG-NOTREAL22")).toEqual({ ok: false, reason: "not_found" });
    expect(await shopperOrderAccess(street, "../etc")).toEqual({ ok: false, reason: "not_found" });
  });

  it("an order placed signed in: only that shopper, signed in to this store", async () => {
    const thandi = await makeShopper(grocery, "own");
    const order = await makeOrder(grocery, { shopperId: thandi.id });
    await pay(grocery, order);
    const ok = await shopperOrderAccess(grocery, order.reference);
    expect(ok.ok && ok.accountEmail).toBe(thandi.email);
    browser.jar.clear();
    expect(await shopperOrderAccess(grocery, order.reference)).toEqual({ ok: false, reason: "sign_in" });
    await makeShopper(grocery, "someone-else");
    expect(await shopperOrderAccess(grocery, order.reference)).toEqual({ ok: false, reason: "sign_in" });
  });
});

describe("Email me a copy", () => {
  it("goes to the account's email (or the order's), with its own kind and the shopper's copies", async () => {
    const access = await shopperOrderAccess(street, guestPaid.reference);
    if (!access.ok) throw new Error("no access");
    const res = await emailShopperCopy(access, "v1");
    expect(res.ok).toBe(true);
    const row = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: (res as { id: string }).id } });
    expect(row).toMatchObject({ kind: SHOP_RECEIPT_COPY_KIND, to: `buyer-${SUFFIX}@example.test` });
    expect(row.dedupeKey?.startsWith(`shop_receipt:${guestPaid.id}:`)).toBe(true);
    expect(row.attachments).toEqual([
      { kind: "shop-invoice", storeId: street.id, orderId: guestPaid.id },
      { kind: "shop-receipt", storeId: street.id, orderId: guestPaid.id },
    ]);
    // The owner's FI-emailed never reads a shopper's copy.
    expect((await receiptEmails(street.id, guestPaid.id)).latest).toBeNull();
    const toAccount = await emailShopperCopy({ ...access, accountEmail: `acct-${SUFFIX}@example.test` }, "v2");
    expect((await prisma.emailOutbox.findUniqueOrThrow({ where: { id: (toAccount as { id: string }).id } })).to).toBe(`acct-${SUFFIX}@example.test`);
    expect(await emailShopperCopy({ ...access, accountEmail: "nope" }, "v3")).toEqual({ ok: false, reason: "not_found" });
  });

  it("is limited per visitor and per order", async () => {
    vi.stubEnv("RATE_LIMIT", "on");
    const access = await shopperOrderAccess(street, guestPaid.reference);
    if (!access.ok) throw new Error("no access");
    for (let i = 0; i < COPY_VISITOR_LIMIT.limit; i++) expect((await emailShopperCopy(access, "same")).ok).toBe(true);
    expect(await emailShopperCopy(access, "same")).toEqual({ ok: false, reason: "too_many" });
    resetRateLimits();
    for (let i = 0; i < COPY_ORDER_LIMIT.limit; i++) expect((await emailShopperCopy(access, `v${i}`)).ok).toBe(true);
    expect(await emailShopperCopy(access, "fresh")).toEqual({ ok: false, reason: "too_many" });
  });

  it("the action queues it and opens ST-receipt-sent; too often says so; no access is a 404 or GR-signin", async () => {
    expect(await nextError(emailCopyAction(street.slug, guestPaid.reference))).toContain(`;${receiptPath(street.slug, guestPaid.reference)}?sent=1;`);
    vi.stubEnv("RATE_LIMIT", "on");
    for (let i = 0; i < COPY_VISITOR_LIMIT.limit; i++) await nextError(emailCopyAction(street.slug, guestPaid.reference));
    expect(await nextError(emailCopyAction(street.slug, guestPaid.reference))).toContain("?email=limit;");
    vi.unstubAllEnvs();
    expect(await nextError(emailCopyAction(street.slug, guestWaiting.reference))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(emailCopyAction(held.slug, guestPaid.reference))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(emailCopyAction("no-such-store-x", guestPaid.reference))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    const s = await makeShopper(grocery, "act");
    const order = await makeOrder(grocery, { shopperId: s.id });
    await pay(grocery, order);
    expect(await nextError(emailCopyAction(grocery.slug, order.reference))).toContain("?sent=1;");
    browser.jar.clear();
    expect(await nextError(emailCopyAction(grocery.slug, order.reference))).toContain(`/${grocery.slug}/account/signin?next=`);
  });

});

describe("ST-receipt, ST-receipt-sent and ST-receipt-error", () => {
  it("shows the receipt (chosen) and the invoice, and the four ways to get copies", async () => {
    await show(await ReceiptPage({ params: params(street.slug, guestPaid.reference), searchParams: q() }));
    has(`Order ${guestPaid.reference} · 02 Dec 2026`);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Receipt and invoice");
    has(`From ${street.name}, for the order you paid on PayFast.`);
    const code = guestPaid.reference.slice(3);
    expect(screen.getByRole("article", { name: `Receipt RCT-${code}` })).toBeTruthy();
    expect(screen.getByRole("article", { name: `Invoice INV-${code}` })).toBeTruthy();
    expect((screen.getByLabelText("Receipt") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Invoice") as HTMLInputElement).checked).toBe(false);
    has("Your copies");
    has("Download them as PDFs or have them emailed to you.");
    const files = orderDocFiles(guestPaid.reference);
    expect(screen.getByRole("link", { name: "Download receipt PDF" }).getAttribute("href")).toBe(shopDocPath(street.slug, guestPaid.reference, files.receipt));
    expect(screen.getByRole("link", { name: "Download invoice PDF" }).getAttribute("href")).toBe(shopDocPath(street.slug, guestPaid.reference, files.invoice));
    expect(screen.getByRole("button", { name: "Email me a copy" })).toBeTruthy();
    // No accounts in this kind of store yet: back to the order's own page.
    expect(screen.getByRole("link", { name: "Back to your orders" }).getAttribute("href")).toBe(`/${street.slug}/order/${guestPaid.reference}`);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("ST-receipt-sent says where both PDFs went; the limit gets a plain line", async () => {
    // A typed ?sent=1 with no copy queued claims nothing.
    await prisma.emailOutbox.deleteMany({ where: { dedupeKey: { startsWith: `shop_receipt:${guestPaid.id}:` } } });
    await show(await ReceiptPage({ params: params(street.slug, guestPaid.reference), searchParams: q({ sent: "1" }) }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/We emailed/)).toBeNull();
    cleanup();
    const res = await emailShopperCopy({ ctx: (await loadOrderDocument(street.id, guestPaid.id))!, accountEmail: null }, "sent-check");
    expect(res.ok).toBe(true);
    expect(await copyRecentlyQueued(guestPaid.id, new Date(Date.now() + COPY_SENT_WINDOW_MS + 1000))).toBe(false);
    await show(await ReceiptPage({ params: params(street.slug, guestPaid.reference), searchParams: q({ sent: "1" }) }));
    expect(screen.getByRole("status").textContent).toBe("We emailed both PDFs to the email on your account.");
    cleanup();
    await show(await ReceiptPage({ params: params(street.slug, guestPaid.reference), searchParams: q({ email: "limit" }) }));
    expect(screen.getByRole("status").textContent).toBe("Too many emails for this order. Try again in a few minutes.");
  });

  it("ST-receipt-error when it can't be read: the order and payment are safe, and Try again", async () => {
    await prisma.storeOrder.update({ where: { id: guestPaid.id }, data: { paymentProvider: "paystack" } });
    vi.spyOn(prisma.storeOrder, "findFirst").mockRejectedValueOnce(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await show(await ReceiptPage({ params: params(street.slug, guestPaid.reference), searchParams: undefined }));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Your receipt didn't loadYour order and payment are safe. Try again in a minute.Try again");
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe(receiptPath(street.slug, guestPaid.reference));
    expect(screen.queryByRole("article")).toBeNull();
    has("Your copies");
    // The kicker keeps the paid date and the line names the real provider (a light query).
    has(`Order ${guestPaid.reference} · ${docDate(PAID_AT)}`);
    has(`From ${street.name}, for the order you paid on Paystack.`);
    // The downloads still point at this order's own PDFs.
    const files = orderDocFiles(guestPaid.reference);
    expect(screen.getByRole("link", { name: "Download receipt PDF" }).getAttribute("href")).toBe(shopDocPath(street.slug, guestPaid.reference, files.receipt));
    expect(screen.getByRole("link", { name: "Download invoice PDF" }).getAttribute("href")).toBe(shopDocPath(street.slug, guestPaid.reference, files.invoice));
    await prisma.storeOrder.update({ where: { id: guestPaid.id }, data: { paymentProvider: "payfast" } });
  });

  it("ST-receipt-error leaves the date and provider out when even the light query fails", async () => {
    vi.spyOn(prisma.storeOrder, "findFirst").mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await show(await ReceiptPage({ params: params(street.slug, guestPaid.reference), searchParams: q({ sent: "1" }) }));
    has(`Order ${guestPaid.reference}`);
    has(`From ${street.name}, for the order you paid.`);
    expect(screen.queryByText(/PayFast|Paystack/)).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    vi.restoreAllMocks();
    expect(await receiptErrorFacts(street, "nope")).toBeNull();
  });

  it("an unpaid, missing or another store's order is a 404; a held store draws nothing; an account order asks to sign in", async () => {
    expect(await nextError(ReceiptPage({ params: params(street.slug, guestWaiting.reference) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(ReceiptPage({ params: params(other.slug, guestPaid.reference) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(ReceiptPage({ params: params(street.slug, "%E0%A4%A") }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(ReceiptPage({ params: params("no-such-store-x", guestPaid.reference) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await ReceiptPage({ params: params(held.slug, guestPaid.reference) })).toBeNull();
    const s = await makeShopper(grocery, "page");
    const order = await makeOrder(grocery, { shopperId: s.id });
    await pay(grocery, order);
    await show(await ReceiptPage({ params: params(grocery.slug, order.reference) }));
    // A store with accounts: back to the account's orders.
    expect(screen.getByRole("link", { name: "Back to your orders" }).getAttribute("href")).toBe(`/${grocery.slug}/account`);
    browser.jar.clear();
    expect(await nextError(ReceiptPage({ params: params(grocery.slug, order.reference) }))).toContain(
      `;/${grocery.slug}/account/signin?next=${encodeURIComponent(receiptPath(grocery.slug, order.reference))};`,
    );
  });
});

describe("the words of a shopper's orders", () => {
  it("counts lines, tags and links each order as drawn", () => {
    expect(itemsWord(1)).toBe("1 item");
    expect(itemsWord(3)).toBe("3 items");
    expect(orderTag("paid", "Grocery")).toEqual({ word: "Paid", tone: "soft" });
    const sentAt = new Date("2026-12-17T12:05:00Z");
    expect(orderTag("fulfilled", "Grocery", { sentAt, deliveredAt: new Date("2026-12-18T08:00:00Z") })).toEqual({ word: "Delivered", tone: "live" });
    expect(orderTag("fulfilled", "Grocery", { sentAt })).toEqual({ word: "Sent", tone: "live" });
    expect(orderTag("fulfilled", "Clothing", { sentAt })).toEqual({ word: "Shipped", tone: "live" });
    expect(orderTag("fulfilled", "Clothing")).toEqual({ word: "Shipped", tone: "live" });
    // ST-account: a paid order outside Grocery opens its order page (ST-order).
    expect(orderHref("s", { reference: "KG-A", status: "paid" }, "Clothing")).toBe("/s/order/KG-A");
    expect(orderTag("cancelled", "Grocery")).toEqual({ word: "Cancelled", tone: "soft" });
    expect(orderTag("pending_payment", "Grocery")).toEqual({ word: "Not paid", tone: "soft" });
    expect(orderTag("failed", null)).toEqual({ word: "Not paid", tone: "soft" });
    expect(orderHref("g", { reference: "KG-A", status: "paid" }, "Grocery")).toBe(orderDetailPath("g", "KG-A"));
    expect(orderHref("g", { reference: "KG-A", status: "fulfilled" }, "Grocery")).toBe(trackPath("g", "KG-A"));
    expect(trackPath("g", "KG-A")).toBe("/g/track/KG-A");
    expect(orderHref("s", { reference: "KG-A", status: "paid" }, "Clothing")).toBe("/s/order/KG-A");
    expect(orderHref("g", { reference: "KG-A", status: "failed" }, "Grocery")).toBe("/g/order/KG-A");
    expect(deliveryWord(0)).toBe("Free");
    expect(deliveryWord(9500)).toBe("R95");
    expect(slotDay("2026-12-18")).toBe("18 Dec");
    expect(slotDay("2026-12-08")).toBe("8 Dec");
    expect(slotDay("nonsense")).toBe("nonsense");
    expect(slotWhen("2026-12-18", 480, 600)).toBe("18 Dec, 08:00 to 10:00");
  });
});

describe("the account's orders (GR-account, ST-account's body)", () => {
  it("lists only this shopper's orders in this store, newest first, as drawn", async () => {
    const s = await makeShopper(grocery, "list");
    const older = await makeOrder(grocery, { shopperId: s.id, createdAt: new Date("2026-12-02T08:00:00Z"), totalCents: 18900, status: "fulfilled", paidAt: PAID_AT, sentAt: new Date("2026-12-02T12:00:00Z"), deliveredAt: new Date("2026-12-03T08:00:00Z") });
    const newer = await makeOrder(
      grocery,
      { shopperId: s.id, createdAt: new Date("2026-12-17T08:00:00Z"), totalCents: 23400 },
      [
        { name: "Free-range eggs, 18", unitCents: 8900, qty: 1 },
        { name: "Sourdough loaf", unitCents: 6500, qty: 1 },
      ],
    );
    await pay(grocery, newer);
    const waiting = await makeOrder(grocery, { shopperId: s.id, createdAt: new Date("2026-12-01T08:00:00Z") });
    // Another shopper's and a guest order never show.
    await makeOrder(grocery, { createdAt: new Date("2026-12-18T08:00:00Z") });
    const list = await shopperOrders(grocery.id, s.id);
    expect(list.map((o) => o.reference)).toEqual([newer.reference, older.reference, waiting.reference]);
    expect(list[0]).toMatchObject({ status: "paid", lines: 2, totalCents: 23400 });
    expect(MAX_LISTED).toBe(100);
    expect(await shopperOrders(other.id, s.id)).toEqual([]);

    await show(await AccountPage({ params: Promise.resolve({ store: grocery.slug }) }));
    expect(screen.getByRole("link", { name: "Orders" }).getAttribute("aria-current")).toBe("page");
    const paidRow = screen.getByRole("link", { name: `Order ${newer.reference}` });
    expect(paidRow.getAttribute("href")).toBe(orderDetailPath(grocery.slug, newer.reference));
    expect(paidRow.textContent).toBe(`${newer.reference}17 Dec 2026 · 2 itemsPaidR234Viewarrow_forward`);
    // A sent order: its reference and View open tracking.
    const refLinks = screen.getAllByRole("link", { name: older.reference });
    expect(refLinks[0].getAttribute("href")).toBe(trackPath(grocery.slug, older.reference));
    has("02 Dec 2026 · 1 item");
    has("Delivered");
    has("R189");
    const views = screen.getAllByRole("link", { name: "View" });
    expect(views.map((v) => v.getAttribute("href"))).toEqual([trackPath(grocery.slug, older.reference)]);
    expect(screen.getByRole("link", { name: `Order ${waiting.reference}` }).getAttribute("href")).toBe(`/${grocery.slug}/order/${waiting.reference}`);
    has("Not paid");
  });

  it("a paid order the store cancelled: no documents, no detail page, tagged Cancelled", async () => {
    const s = await makeShopper(grocery, "cancelled");
    const order = await makeOrder(grocery, { shopperId: s.id });
    await pay(grocery, order);
    await prisma.storeOrder.update({ where: { id: order.id }, data: { status: "cancelled", cancelledAt: new Date(), refundCents: 100, refundState: "owed" } });
    expect(await shopperOrderAccess(grocery, order.reference)).toEqual({ ok: false, reason: "not_found" });
    expect(await nextError(OrderDetailPage({ params: params(grocery.slug, order.reference) }))).toBe("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(orderTag("cancelled", "Grocery", { sentAt: new Date() })).toEqual({ word: "Cancelled", tone: "soft" });
    expect(orderHref(grocery.slug, { reference: order.reference, status: "cancelled" }, "Grocery")).toBe(`/${grocery.slug}/order/${order.reference}`);
  });
});

describe("GN-order-detail", () => {
  it("shows the shopper's paid order as drawn", async () => {
    const s = await makeShopper(grocery, "detail");
    const product = await prisma.storeProduct.create({ data: { storeId: grocery.id, name: "Baby spinach, 250 g", slug: `spinach-${SUFFIX}`, priceCents: 4000, stock: 9, active: true } });
    const order = await makeOrder(
      grocery,
      {
        shopperId: s.id,
        createdAt: new Date("2026-12-17T07:00:00Z"),
        subtotalCents: 23400,
        deliveryCents: 0,
        totalCents: 23400,
        slotDate: "2026-12-18",
        slotStartMinute: 480,
        slotEndMinute: 600,
      },
      [
        { name: "Free-range eggs, 18", unitCents: 8900, qty: 1 },
        { name: "Sourdough loaf", unitCents: 6500, qty: 1 },
        { name: "Baby spinach, 250 g", unitCents: 4000, qty: 2, productId: product.id },
      ],
    );
    await pay(grocery, order, new Date("2026-12-17T07:12:00Z"));
    // Shut with refunds (ORDER_CANCEL=off): no "Return or report a problem".
    process.env.ORDER_CANCEL = "off";
    await show(await OrderDetailPage({ params: params(grocery.slug, order.reference) }));
    delete process.env.ORDER_CANCEL;
    expect(screen.queryByText("Return or report a problem")).toBeNull();
    cleanup();
    await show(await OrderDetailPage({ params: params(grocery.slug, order.reference) }));
    has(`Order ${order.reference}`);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(`Order ${order.reference}`);
    has(`Placed 17 Dec 2026 · 3 items · R234`);
    expect(screen.getByRole("link", { name: "All orders" }).getAttribute("href")).toBe(`/${grocery.slug}/account`);
    const steps = screen.getByRole("list", { name: "Order progress" });
    expect(steps.textContent).toBe("checkPaid17 Dec, 09:12schedulePackedscheduleSentscheduleDeliveredExpected 18 Dec");
    has("Free-range eggs, 18");
    has("Qty 2");
    has("R80");
    has("ItemsR234");
    has("DeliveryFree");
    has("Total paidR234");
    has("Delivery time18 Dec, 08:00 to 10:00");
    has("Delivery addressThandi Mokoena12 Jacaranda StreetMelville, Johannesburg 2092");
    has("PaymentPaid with PayFast on 17 DecView receipt");
    expect(screen.getByRole("link", { name: "View receipt" }).getAttribute("href")).toBe(shopDocPath(grocery.slug, order.reference, orderDocFiles(order.reference).receipt));
    expect(screen.getByRole("link", { name: /Track this order/ }).getAttribute("href")).toBe(trackPath(grocery.slug, order.reference));
    // Step 12: Return or report a problem opens GR-return-new.
    expect(screen.getByRole("link", { name: "Return or report a problem" }).getAttribute("href")).toBe(`/${grocery.slug}/account/returns/new?order=${order.reference}`);
    // Get help opens GR-contact (step 15).
    expect(screen.getByRole("link", { name: "Get help" }).getAttribute("href")).toBe(`/${grocery.slug}/contact`);
    // Add all to bag again: what can be added now goes into the bag.
    expect(await orderBagItems(grocery.id, order.lines)).toEqual([{ productId: product.id, size: "", qty: 2, max: 9 }]);
    const add = screen.getByRole("button", { name: /Add all to bag again/ });
    await act(async () => {
      fireEvent.click(add);
    });
    expect(readCart(grocery.slug)).toEqual([{ productId: product.id, size: "", qty: 2 }]);
    expect(browser.push).toEqual([`/${grocery.slug}/cart`]);
  });

  it("a sent order, a discount and collecting are shown; nothing to add hides the button", async () => {
    const s = await makeShopper(grocery, "sent");
    const order = await makeOrder(grocery, { shopperId: s.id, collect: true, discountCode: "HELLO", discountCents: 1000, deliveryCents: 9500 });
    await pay(grocery, order);
    await prisma.storeOrder.update({ where: { id: order.id }, data: { status: "fulfilled", sentAt: new Date("2026-12-17T12:05:00Z") } });
    await show(await OrderDetailPage({ params: params(grocery.slug, order.reference) }));
    // Sent shows the time the owner marked it, as drawn; Packed has no time (no owner step records it).
    expect(screen.getByRole("list", { name: "Order progress" }).textContent).toBe("checkPaid2 Dec, 10:14checkPackedcheckSent17 Dec, 14:05scheduleDelivered");
    cleanup();
    await prisma.storeOrder.update({ where: { id: order.id }, data: { deliveredAt: new Date("2026-12-18T07:30:00Z") } });
    await show(await OrderDetailPage({ params: params(grocery.slug, order.reference) }));
    expect(screen.getByRole("list", { name: "Order progress" }).textContent).toBe("checkPaid2 Dec, 10:14checkPackedcheckSent17 Dec, 14:05checkDelivered18 Dec, 09:30");
    has("Discount · HELLO−R10");
    has("DeliveryR95");
    expect(screen.queryByText("Delivery time")).toBeNull();
    expect(screen.queryByText("Delivery address")).toBeNull();
    expect(screen.queryByRole("button", { name: /Add all to bag again/ })).toBeNull();
  });

  it("is a 404 for another shopper's, an unpaid, another store's or a non-Grocery order; signed out opens GR-signin", async () => {
    const owner = await makeShopper(grocery, "owner2");
    const order = await makeOrder(grocery, { shopperId: owner.id });
    await pay(grocery, order);
    const waiting = await makeOrder(grocery, { shopperId: owner.id });
    expect(await shopperPaidOrder(grocery.id, owner.id, "bad")).toBeNull();
    expect(await nextError(OrderDetailPage({ params: params(grocery.slug, waiting.reference) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    await makeShopper(grocery, "intruder");
    expect(await nextError(OrderDetailPage({ params: params(grocery.slug, order.reference) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    browser.jar.clear();
    expect(await nextError(OrderDetailPage({ params: params(grocery.slug, order.reference) }))).toContain(
      `;/${grocery.slug}/account/signin?next=${encodeURIComponent(orderDetailPath(grocery.slug, order.reference))};`,
    );
    expect(await nextError(OrderDetailPage({ params: params(street.slug, order.reference) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await OrderDetailPage({ params: params(held.slug, order.reference) })).toBeNull();
  });
});

describe("AddAllAgain", () => {
  it("adds onto what the bag already has, never past stock", async () => {
    window.localStorage.clear();
    const slug = `x-${SUFFIX}`;
    await show(<AddAllAgain slug={slug} className="b" items={[{ productId: "p1", size: "", qty: 2, max: 3 }]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button"));
    });
    expect(readCart(slug)).toEqual([{ productId: "p1", size: "", qty: 3 }]);
  });
});
