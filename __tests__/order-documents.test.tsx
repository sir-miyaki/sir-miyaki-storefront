// Step 9: a store order's invoice, receipt and receipt email (DOC-order-invoice,
// DOC-order-receipt, EM-order-receipt), the order page's states around them
// (FI-order, FI-emailed, FI-email-failed, FI-unpaid), the PDF and CSV
// downloads and "Email them again". Runs against this branch's own test DB;
// every row made here carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { markOrderPaid } from "@/lib/shop/paid";
import { buildAttachments, sendDueEmails } from "@/lib/email/send";
import { renderEmail } from "@/lib/email/frame";
import {
  EMAIL_AGAIN_LIMIT,
  ORDER_RECEIPT_AGAIN_KIND,
  ORDER_RECEIPT_KIND,
  addressLine,
  brandName,
  emailOrderAgain,
  hasDocuments,
  itemLabel,
  loadOrderDocument,
  loadOrderDocumentByRef,
  orderDocFiles,
  orderDocNumbers,
  orderInvoiceSpec,
  orderReceiptEmail,
  orderReceiptSpec,
  providerName,
  queueOrderReceipt,
  receiptEmails,
  type OrderDocContext,
} from "@/lib/dashboard/order-documents";
import { buckets, drawBars, filterOf, orderRangeOf, orderTag, orderViewOf, ordersCsv, ordersCsvName, chartAria, countWords } from "@/lib/dashboard/order-list";
import { GET as pdfGET } from "@/app/dashboard/[slug]/orders/[ref]/[file]/route";
import { GET as csvGET } from "@/app/dashboard/[slug]/orders/export/route";
import { emailOrderAgainAction } from "@/app/dashboard/[slug]/orders/actions";
import OrderPage from "@/app/dashboard/[slug]/orders/[ref]/page";

const SUFFIX = Math.random().toString(36).slice(2, 8).toUpperCase();
const storeIds: string[] = [];
const userIds: string[] = [];

type U = { id: string; email: string; name: string; role: string };
async function makeUser(tag: string, name = `Owner ${tag}`): Promise<U> {
  const id = `od-${tag}-${SUFFIX}`.toLowerCase();
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}
async function makeStore(tag: string, owner: U, staff?: U, extra: Record<string, unknown> = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `od-${tag}-${SUFFIX}`.toLowerCase(),
      name: `Kgosi demo: Od ${tag}`,
      isDemo: true,
      status: "open",
      contactEmail: "shop@example.test",
      members: { create: [{ userId: owner.id, role: "owner" }, ...(staff ? [{ userId: staff.id, role: "staff" }] : [])] },
      ...extra,
    },
  });
  storeIds.push(store.id);
  return store;
}
let seq = 0;
async function makeOrder(storeId: string, data: Record<string, unknown> = {}) {
  seq++;
  return prisma.storeOrder.create({
    data: {
      reference: `KG-${SUFFIX}${String(seq).padStart(4, "2")}`.slice(0, 13),
      storeId,
      email: "lerato@example.test",
      name: "Lerato Mokoena",
      address: "12 Jacaranda Street\nPretoria, 0083",
      subtotalCents: 62000,
      deliveryCents: 16000,
      totalCents: 78000,
      ...data,
      lines: { create: [{ name: "Heavyweight tee", size: "M", unitCents: 38000, qty: 1 }, { name: "Bucket hat", unitCents: 24000, qty: 1 }] },
    },
    include: { lines: true },
  });
}
const signIn = (u: U | null) => {
  session.current = u ? { user: u } : null;
};
const p = <T,>(v: T) => Promise.resolve(v);
async function err(pr: Promise<unknown>): Promise<string> {
  try {
    await pr;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}
const show = async (el: Promise<ReactElement>) => render(await el);

let owner: U;
let staff: U;
let other: U;
let store: Awaited<ReturnType<typeof makeStore>>;
let theirs: Awaited<ReturnType<typeof makeStore>>;
let paid: Awaited<ReturnType<typeof makeOrder>>;
let waiting: Awaited<ReturnType<typeof makeOrder>>;
let theirOrder: Awaited<ReturnType<typeof makeOrder>>;

const PAID_AT = new Date("2026-12-17T07:42:00Z"); // 09:42 in South Africa

beforeAll(async () => {
  owner = await makeUser("own", "Amahle Dlamini");
  staff = await makeUser("staff");
  other = await makeUser("other");
  store = await makeStore("main", owner, staff);
  theirs = await makeStore("theirs", other);
  waiting = await makeOrder(store.id);
  paid = await makeOrder(store.id);
  // Paid the only way an order can be: lib/shop/paid.ts after a verified notice.
  expect(await markOrderPaid({ id: paid.id, storeId: store.id, lines: [] }, { payfastPaymentId: "22148890" })).toBe(true);
  await prisma.storeOrder.update({ where: { id: paid.id }, data: { paidAt: PAID_AT } });
  theirOrder = await makeOrder(theirs.id, { status: "paid", paidAt: PAID_AT });
});

afterEach(() => {
  cleanup();
  resetRateLimits();
  delete process.env.RATE_LIMIT;
  signIn(null);
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

const CTX: OrderDocContext = {
  order: {
    id: "o1",
    reference: "KS-1052",
    status: "paid",
    name: "Lerato Mokoena",
    email: "lerato@example.test",
    address: "12 Jacaranda Street\nPretoria, 0083",
    subtotalCents: 62000,
    deliveryCents: 16000,
    discountCode: null,
    discountCents: 0,
    totalCents: 78000,
    paymentProvider: "payfast",
    payfastPaymentId: "PF 2214 8890",
    paystackTransactionId: null,
    paidAt: PAID_AT,
    lines: [
      { name: "Heavyweight tee", size: "M", qty: 1, unitCents: 38000 },
      { name: "Bucket hat", size: "", qty: 1, unitCents: 24000 },
    ],
  },
  store: { id: "s1", name: "Kgosi demo: Streetwear", slug: "streetwear", isDemo: true, contactEmail: null },
};

describe("the documents, as drawn", () => {
  it("DOC-order-invoice", () => {
    expect(orderInvoiceSpec(CTX)).toEqual({
      brand: { kind: "store", name: "Streetwear" },
      title: "Invoice",
      number: "INV-1052",
      parties: [
        { label: "From", name: "Kgosi demo: Streetwear", detail: "kgosi.shop/streetwear" },
        { label: "To", name: "Lerato M.", detail: "12 Jacaranda Street, Pretoria, 0083" },
      ],
      facts: [
        { label: "Invoice", value: "INV-1052" },
        { label: "Order", value: "KS-1052" },
        { label: "Date", value: "17 Dec 2026" },
      ],
      lines: [
        { label: "Heavyweight tee, M × 1", amount: "R380" },
        { label: "Bucket hat × 1", amount: "R240" },
        { label: "Delivery", amount: "R160" },
      ],
      total: { label: "Total", amount: "R780" },
      stamp: "Paid in full on 17 Dec 2026",
      note: "Sold by Kgosi demo: Streetwear. The shopper paid the store on PayFast. This store runs on Kgosi.",
    });
  });

  it("DOC-order-receipt", () => {
    expect(orderReceiptSpec(CTX)).toEqual({
      brand: { kind: "store", name: "Streetwear" },
      title: "Receipt",
      number: "RCT-1052",
      parties: [
        { label: "From", name: "Kgosi demo: Streetwear", detail: "kgosi.shop/streetwear" },
        { label: "Received from", name: "Lerato M.", detail: "12 Jacaranda Street, Pretoria, 0083" },
      ],
      facts: [
        { label: "Receipt", value: "RCT-1052" },
        { label: "For order", value: "KS-1052" },
        { label: "Paid", value: "17 Dec 2026, 09:42" },
      ],
      lines: [
        { label: "Paid on PayFast", amount: "R780" },
        { label: "PayFast reference", amount: "PF 2214 8890" },
      ],
      total: { label: "Amount received", amount: "R780" },
      stamp: "Payment received",
      note: "Thank you for your order. Questions? Use the Contact page at kgosi.shop/streetwear. This store runs on Kgosi.",
    });
  });

  it("a Paystack order, a discount and a missing payment reference (not drawn)", () => {
    const ctx: OrderDocContext = { ...CTX, order: { ...CTX.order, paymentProvider: "paystack", payfastPaymentId: null, paystackTransactionId: "T123", discountCode: "SAVE10", discountCents: 5000 } };
    expect(orderInvoiceSpec(ctx).lines).toContainEqual({ label: "Discount · SAVE10", amount: "−R50" });
    expect(orderReceiptSpec(ctx).lines).toEqual([
      { label: "Paid on Paystack", amount: "R780" },
      { label: "Paystack reference", amount: "T123" },
    ]);
    expect(orderReceiptSpec({ ...ctx, order: { ...ctx.order, paystackTransactionId: null } }).lines).toHaveLength(1);
  });

  it("EM-order-receipt", () => {
    const email = orderReceiptEmail(CTX, "https://kgosi.shop");
    expect(email.subject).toBe("Your receipt for order KS-1052");
    expect(email.text).toBe(
      [
        "Kgosi demo: Streetwear",
        "Order KS-1052 · Receipt",
        "Thank you, Lerato. Here's your receipt.",
        "We received your payment of R780 on PayFast on 17 December. Your invoice and receipt are attached as PDFs.",
        "Heavyweight tee, M × 1: R380\nBucket hat × 1: R240\nDelivery: R160\nTotal paid: R780",
        "Attached: INV-1052.pdf, RCT-1052.pdf",
        "Questions about your order? Reply to this email and it goes to Kgosi demo: Streetwear. Store runs on Kgosi.",
      ].join("\n\n"),
    );
    expect(email.html).toContain("font:500 15px");
    expect(email.html).not.toMatch(/cvv|card number/i);
    expect(orderReceiptEmail({ ...CTX, order: { ...CTX.order, name: "  " } }, "https://kgosi.shop").text).toContain("Thank you. Here's your receipt.");
  });

  it("the small helpers", () => {
    expect(orderDocNumbers("KG-ABCDEFGHJK")).toEqual({ invoice: "INV-ABCDEFGHJK", receipt: "RCT-ABCDEFGHJK" });
    expect(orderDocNumbers("PLAIN")).toEqual({ invoice: "INV-PLAIN", receipt: "RCT-PLAIN" });
    expect(orderDocFiles("KG-AB")).toEqual({ invoice: "INV-AB.pdf", receipt: "RCT-AB.pdf" });
    expect(brandName({ name: "Kgosi demo: Bakery", isDemo: true })).toBe("Bakery");
    expect(brandName({ name: "Kgosi demo: ", isDemo: true })).toBe("Kgosi demo: ");
    expect(brandName({ name: "Kgosi demo: Mine", isDemo: false })).toBe("Kgosi demo: Mine");
    expect(addressLine(" 1 Main Rd \r\n\nSoweto ")).toBe("1 Main Rd, Soweto");
    expect(itemLabel({ name: "Mug", size: "", qty: 2 })).toBe("Mug × 2");
    expect(providerName("paystack")).toBe("Paystack");
    expect(providerName("payfast")).toBe("PayFast");
    expect(hasDocuments({ status: "paid", paidAt: null })).toBe(false);
    expect(hasDocuments({ status: "cancelled", paidAt: PAID_AT })).toBe(false);
    expect(hasDocuments({ status: "fulfilled", paidAt: PAID_AT })).toBe(true);
  });

  it("the email frame's total row", () => {
    const e = renderEmail({ subject: "s", brand: { kind: "kgosi" }, kicker: "k", heading: "h", parts: [{ type: "rows", rows: [] }], footer: "f", siteUrl: "https://kgosi.shop" });
    expect(e.text).toContain("\n\n\n\nf");
  });
});

describe("only a paid order has documents", () => {
  it("the receipt is queued once when the order turns paid, to the shopper, with both PDFs (since step 10, EM-receipt with the shopper's copies)", async () => {
    const rows = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: ORDER_RECEIPT_KIND } });
    expect(rows).toHaveLength(1);
    expect(rows[0].to).toBe("lerato@example.test");
    expect(rows[0].replyTo).toBe("shop@example.test");
    expect(rows[0].attachments).toEqual([
      { kind: "shop-invoice", storeId: store.id, orderId: paid.id },
      { kind: "shop-receipt", storeId: store.id, orderId: paid.id },
    ]);
    await queueOrderReceipt(store.id, paid.id);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_RECEIPT_KIND } })).toBe(1);
  });

  it("a second paid notice for the same order queues no second receipt", async () => {
    expect(await markOrderPaid({ id: paid.id, storeId: store.id, lines: [] }, { payfastPaymentId: "22148890" })).toBe(false);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: ORDER_RECEIPT_KIND } })).toBe(1);
  });

  it("an unpaid order, another store's order and a bad reference are never found", async () => {
    expect(await loadOrderDocument(store.id, waiting.id)).toBeNull();
    expect(await loadOrderDocument(store.id, theirOrder.id)).toBeNull();
    expect(await loadOrderDocumentByRef(store.id, "bad ref!")).toBeNull();
    expect(await loadOrderDocumentByRef(store.id, "KG-NOPE")).toBeNull();
    await queueOrderReceipt(store.id, waiting.id);
    expect(await prisma.emailOutbox.count({ where: { dedupeKey: { startsWith: `${ORDER_RECEIPT_KIND}:${waiting.id}:` } } })).toBe(0);
    expect(await emailOrderAgain(store.id, waiting.reference, owner.id)).toEqual({ ok: false, reason: "not_found" });
    expect(await emailOrderAgain(store.id, theirOrder.reference, owner.id)).toEqual({ ok: false, reason: "not_found" });
  });

});

describe("email them again", () => {
  it("is rate-limited per owner and per order", async () => {
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < EMAIL_AGAIN_LIMIT.limit; i++) expect((await emailOrderAgain(store.id, paid.reference, owner.id)).ok).toBe(true);
    expect(await emailOrderAgain(store.id, paid.reference, owner.id)).toEqual({ ok: false, reason: "too_many" });
    // Five an hour for one order, whoever asks.
    expect((await emailOrderAgain(store.id, paid.reference, "someone-else")).ok).toBe(true);
    expect((await emailOrderAgain(store.id, paid.reference, "someone-else")).ok).toBe(true);
    expect(await emailOrderAgain(store.id, paid.reference, "a-third")).toEqual({ ok: false, reason: "too_many" });
    await prisma.emailOutbox.deleteMany({ where: { storeId: store.id, kind: ORDER_RECEIPT_AGAIN_KIND } });
  });

  it("FI-email-failed: the latest email didn't go", async () => {
    signIn(owner);
    const r = await emailOrderAgain(store.id, paid.reference, owner.id);
    if (!r.ok) throw new Error("not queued");
    await prisma.emailOutbox.update({ where: { id: r.id }, data: { lastError: "http_500", sendAttempts: 1 } });
    expect((await receiptEmails(store.id, paid.id)).latest?.failed).toBe(true);
    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ emailed: "1" }) }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("The email to Lerato M. didn’t send");
    expect(alert).toHaveTextContent("Kgosi couldn’t reach the mail service. Nothing was lost. Try again in a minute, or download the PDFs and send them yourself.");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText(/Invoice and receipt emailed/)).toBeNull();
    expect(screen.queryByText(/again just now/)).toBeNull();
    // Sent later by the sender after all: no longer failed.
    await prisma.emailOutbox.update({ where: { id: r.id }, data: { sentAt: new Date() } });
    expect((await receiptEmails(store.id, paid.id)).latest?.failed).toBe(false);
    await prisma.emailOutbox.update({ where: { id: r.id }, data: { failedAt: new Date() } });
    expect((await receiptEmails(store.id, paid.id)).latest?.failed).toBe(true);
    await prisma.emailOutbox.deleteMany({ where: { storeId: store.id, kind: ORDER_RECEIPT_AGAIN_KIND } });
  });

  it("the action: owner only, queued, and the page shows FI-emailed", async () => {
    signIn(staff);
    expect(await err(emailOrderAgainAction(store.slug, paid.reference))).toBe("NOT_FOUND");
    signIn(other);
    expect(await err(emailOrderAgainAction(store.slug, paid.reference))).toBe("NOT_FOUND");
    signIn(owner);
    expect(await err(emailOrderAgainAction(store.slug, waiting.reference))).toBe(`REDIRECT /dashboard/${store.slug}/orders/${waiting.reference}`);
    expect(await err(emailOrderAgainAction(store.slug, paid.reference))).toBe(`REDIRECT /dashboard/${store.slug}/orders/${paid.reference}?emailed=1`);
    const mail = await receiptEmails(store.id, paid.id);
    expect(mail.firstAt).not.toBeNull();
    expect(mail.latest?.failed).toBe(false);

    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ emailed: "1" }) }));
    expect(screen.getByText(/^Emailed to Lerato M\. on 17 Dec|^Emailed to Lerato M\. on/)).toHaveTextContent(", and again just now.");
    expect(await screen.findByText(/Invoice and receipt emailed to Lerato M\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View email" })).toHaveAttribute("href", `/dashboard/${store.slug}/orders/${paid.reference}?emailed=1&doc=email`);
    cleanup();

    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ emailed: "1", doc: "email" }) }));
    const dialog = screen.getByRole("dialog", { name: `Email preview: Your receipt for order ${paid.reference}` });
    expect(within(dialog).getByText(`From ${store.name} to Lerato M. · Delivered just now`)).toBeInTheDocument();
    const frame = within(dialog).getByTitle("The email as it was sent");
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame.getAttribute("srcdoc")).toContain(`Your receipt for order ${paid.reference}`);
    expect(within(dialog).queryByRole("button")).toBeNull();
  });

  it("the action says when it's too many tries", async () => {
    process.env.RATE_LIMIT = "on";
    signIn(owner);
    for (let i = 0; i < EMAIL_AGAIN_LIMIT.limit; i++) await err(emailOrderAgainAction(store.slug, paid.reference));
    expect(await err(emailOrderAgainAction(store.slug, paid.reference))).toBe(`REDIRECT /dashboard/${store.slug}/orders/${paid.reference}?email=limit`);
    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ email: "limit" }) }));
    expect(screen.getByRole("alert")).toHaveTextContent("Too many tries. Wait a minute, then try again.");
  });

});

describe("the order page's drawers", () => {
  it("FI-order: View opens the invoice and the receipt, with Email again and Download PDF", async () => {
    signIn(owner);
    const n = orderDocNumbers(paid.reference);
    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ doc: n.invoice }) }));
    let dialog = screen.getByRole("dialog", { name: `Invoice: ${n.invoice} for order ${paid.reference}` });
    expect(within(dialog).getByText(`From ${store.name} to Lerato M. · 17 Dec 2026`)).toBeInTheDocument();
    expect(within(dialog).getByRole("article", { name: `Invoice ${n.invoice}` })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Email to Lerato again/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Download PDF/ })).toHaveAttribute("href", `/dashboard/${store.slug}/orders/${paid.reference}/${n.invoice}.pdf`);
    cleanup();
    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ doc: n.receipt }) }));
    dialog = screen.getByRole("dialog", { name: `Receipt: ${n.receipt} for order ${paid.reference}` });
    expect(within(dialog).getByText("Paid on PayFast · 17 Dec 2026, 09:42")).toBeInTheDocument();
    expect(within(dialog).getByText("22148890")).toBeInTheDocument();
    expect(screen.getByText("Paid on PayFast · 17 Dec, 09:42")).toBeInTheDocument();
    cleanup();
    // A document name that isn't this order's opens nothing.
    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ doc: "INV-OTHER" }) }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the email preview needs an email sent again", async () => {
    signIn(owner);
    await prisma.emailOutbox.deleteMany({ where: { storeId: store.id, kind: ORDER_RECEIPT_AGAIN_KIND } });
    await show(OrderPage({ params: p({ slug: store.slug, ref: paid.reference }), searchParams: p({ emailed: "1", doc: "email" }) }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/^Emailed to Lerato M\./)).toHaveTextContent(/\.$/);
    expect(screen.queryByText(/again just now/)).toBeNull();
  });

  it("another store's order is a 404, and a cancelled order shows no documents", async () => {
    signIn(owner);
    expect(await err(OrderPage({ params: p({ slug: store.slug, ref: theirOrder.reference }), searchParams: p({}) }))).toBe("NOT_FOUND");
    const cancelled = await makeOrder(store.id, { status: "cancelled" });
    await show(OrderPage({ params: p({ slug: store.slug, ref: cancelled.reference }), searchParams: p({}) }));
    expect(screen.queryByRole("heading", { name: "Invoice and receipt" })).toBeNull();
    expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0);
  });
});

describe("Export CSV", () => {
  const get = (slug: string) => csvGET(new NextRequest(`http://localhost/dashboard/${slug}/orders/export`), { params: Promise.resolve({ slug }) });

  it("gives the owner every order, with formula cells defused", async () => {
    await makeOrder(store.id, { name: "=HYPERLINK(1)" });
    signIn(owner);
    const res = await get(store.slug);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(new RegExp(`filename="${store.slug}-orders-\\d{4}-\\d{2}-\\d{2}\\.csv"`));
    const text = await res.text();
    expect(text.replace(/^\uFEFF/, "").startsWith('"Order","Date","Name"')).toBe(true);
    expect(text).toContain(`"${paid.reference}"`);
    expect(text).toContain("\"'=HYPERLINK(1)\"");
    expect(text).toContain("\"780.00\",\"Paid\"");
    expect(text).not.toContain(theirOrder.reference);
    expect(ordersCsvName("x", new Date("2026-12-30T10:00:00Z"))).toBe("x-orders-2026-12-30.csv");
    expect(await ordersCsv("no-such-store")).toContain("Order");
  });

  it("is a 404 for everyone else", async () => {
    signIn(null);
    expect((await get(store.slug)).status).toBe(404);
    signIn(staff);
    expect((await get(store.slug)).status).toBe(404);
    signIn(other);
    expect((await get(store.slug)).status).toBe(404);
    expect((await get("Bad Slug")).status).toBe(404);
    expect((await get("od-none-store")).status).toBe(404);
  });

  it("is rate-limited", async () => {
    process.env.RATE_LIMIT = "on";
    signIn(owner);
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await get(store.slug)).status;
    expect(last).toBe(429);
  });
});

describe("the list's helpers", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  it("filters, ranges and views from the address", () => {
    expect(filterOf(["sent", "x"])).toBe("sent");
    expect(filterOf("nope")).toBe("all");
    expect(orderRangeOf(["12m"])).toBe("12m");
    expect(orderRangeOf("7d")).toBe("7d");
    expect(orderRangeOf(undefined)).toBe("30d");
    expect(orderViewOf(["table"])).toBe("table");
    expect(orderViewOf(undefined)).toBe("chart");
    expect(countWords(1)).toBe("1 order");
  });

  it("tags, Not paid after 48 hours", () => {
    expect(orderTag("pending_payment", new Date(now.getTime() - 49 * 3_600_000), now).label).toBe("Not paid");
    expect(orderTag("pending_payment", new Date(now.getTime() - 3_600_000), now).label).toBe("Waiting for payment");
    expect(orderTag("refunded", now, now).label).toBe("Cancelled");
  });

  it("buckets and bars, as OwnerOrders draws them", () => {
    const orders = [
      { createdAt: new Date("2026-12-17T06:00:00Z"), totalCents: 78000 },
      { createdAt: new Date("2026-12-16T06:00:00Z"), totalCents: 1000 },
      { createdAt: new Date("2026-12-16T07:00:00Z"), totalCents: 1000 },
      { createdAt: new Date("2025-01-01T07:00:00Z"), totalCents: 1000 },
    ];
    const days = buckets(orders, "30d", now);
    expect(days[0].label).toBe("18 Nov");
    expect(days[29]).toEqual({ label: "17 Dec", count: 1, cents: 78000 });
    const d = drawBars(days, "30d");
    expect(d.ticks.map((t) => t.label)).toEqual(["3", "2", "1", "0"]);
    expect(d.bars[29].path).toBe("M1044.1,170.0 L1044.1,122.7 Q1044.1,118.7 1048.1,118.7 L1061.5,118.7 Q1065.5,118.7 1065.5,122.7 L1065.5,170.0 Z");
    expect(d.bars[0].path).toBe("");
    expect(d.labels.map((l) => l.text)).toEqual(["18 Nov", "25 Nov", "2 Dec", "9 Dec", "17 Dec"]);
    expect(d.labels[0].x).toBeCloseTo(57.2, 1);
    const months = buckets(orders, "12m", now);
    expect(months.map((m) => m.label)[11]).toBe("Dec");
    expect(months[11].count).toBe(3);
    expect(drawBars(months, "12m").labels).toHaveLength(12);
    expect(chartAria(months, "12m")).toBe("Orders each month for 12 months, 3 in total");
    expect(drawBars(buckets([], "7d", now), "7d").ticks[0].label).toBe("3");
  });
});
