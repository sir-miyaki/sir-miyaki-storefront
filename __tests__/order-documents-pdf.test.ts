// Step 9: the order invoice and receipt PDFs (DOC-order-invoice,
// DOC-order-receipt): the download route, the email's attachments and the
// send straight after "Email them again". In the node environment, where the
// PDF library reads its fonts (it can't under jsdom). Runs against this branch's own test DB;
// every row made here carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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
  resetRateLimits();
  delete process.env.RATE_LIMIT;
  signIn(null);
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("attachments and sending", () => {
  it("a cancelled order's waiting email can't carry the PDFs", async () => {
    await expect(buildAttachments([{ kind: "order-invoice", storeId: store.id, orderId: waiting.id }])).rejects.toThrow("attachment_missing");
    await expect(buildAttachments([{ kind: "order-other", storeId: store.id, orderId: paid.id }])).rejects.toThrow("bad_attachment");
    const files = await buildAttachments([
      { kind: "order-invoice", storeId: store.id, orderId: paid.id },
      { kind: "order-receipt", storeId: store.id, orderId: paid.id },
    ]);
    const n = orderDocFiles(paid.reference);
    expect(files.map((f) => f.filename)).toEqual([n.invoice, n.receipt]);
    expect(Buffer.from(files[0].content, "base64").subarray(0, 5).toString()).toBe("%PDF-");
  });
  it("sends straight away where the sender is on, and records when it didn't go", async () => {
    signIn(owner);
    const env = { ...process.env };
    process.env.RESEND_API_KEY = ["re", "test", "0".repeat(8)].join("_");
    process.env.EMAIL_FROM = "Kgosi <hello@example.test>";
    process.env.APP_ENV = "staging";
    const fetchMock = vi.fn(async () => new Response("down", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      // Another store's due email of the same kind is left for the sender.
      const stranger = await prisma.emailOutbox.create({
        data: { storeId: theirs.id, kind: ORDER_RECEIPT_AGAIN_KIND, to: "someone@example.test", subject: "x", body: "x", dedupeKey: `stranger-${SUFFIX}` },
      });
      expect(await err(emailOrderAgainAction(store.slug, paid.reference))).toMatch(/emailed=1$/);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const left = await prisma.emailOutbox.findUnique({ where: { id: stranger.id } });
      expect(left).toMatchObject({ sentAt: null, failedAt: null, sendAttempts: 0 });
      const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(body.to).toEqual(["lerato@example.test"]);
      expect(body.attachments.map((a: { filename: string }) => a.filename)).toEqual(Object.values(orderDocFiles(paid.reference)));
      expect((await receiptEmails(store.id, paid.id)).latest?.failed).toBe(true);

      // The next try goes.
      fetchMock.mockImplementation(async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }));
      expect(await err(emailOrderAgainAction(store.slug, paid.reference))).toMatch(/emailed=1$/);
      expect((await receiptEmails(store.id, paid.id)).latest).toMatchObject({ failed: false });
      // A pass that throws leaves the row for the sender.
      vi.spyOn(prisma.emailOutbox, "findMany").mockRejectedValueOnce(new Error("db"));
      expect(await err(emailOrderAgainAction(store.slug, paid.reference))).toMatch(/emailed=1$/);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      process.env = env;
    }
  });
});

describe("the PDF download", () => {
  const get = (slug: string, ref: string, file: string) =>
    pdfGET(new NextRequest(`http://localhost/dashboard/${slug}/orders/${ref}/${file}`), { params: Promise.resolve({ slug, ref, file }) });

  it("gives the owner the invoice and receipt of a paid order", async () => {
    signIn(owner);
    const n = orderDocFiles(paid.reference);
    for (const file of [n.invoice, n.receipt]) {
      const res = await get(store.slug, paid.reference, file);
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe("application/pdf");
      expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="${file}"`);
      expect(res.headers.get("Cache-Control")).toBe("private, no-store");
      expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    }
  });

  it("is the same plain 404 for everyone and everything else", async () => {
    const n = orderDocFiles(paid.reference);
    signIn(null);
    expect((await get(store.slug, paid.reference, n.invoice)).status).toBe(404);
    signIn(staff);
    expect((await get(store.slug, paid.reference, n.invoice)).status).toBe(404);
    signIn(other);
    expect((await get(store.slug, paid.reference, n.invoice)).status).toBe(404);
    signIn(owner);
    expect((await get(store.slug, waiting.reference, orderDocFiles(waiting.reference).invoice)).status).toBe(404);
    expect((await get(store.slug, theirOrder.reference, orderDocFiles(theirOrder.reference).invoice)).status).toBe(404);
    expect((await get(store.slug, paid.reference, "INV-OTHER.pdf")).status).toBe(404);
    expect((await get(store.slug, "bad ref", n.invoice)).status).toBe(404);
    expect((await get("Bad Slug", paid.reference, n.invoice)).status).toBe(404);
    expect((await get("od-none-store", paid.reference, n.invoice)).status).toBe(404);
  });

  it("is rate-limited", async () => {
    process.env.RATE_LIMIT = "on";
    signIn(owner);
    const n = orderDocFiles(waiting.reference);
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await get(store.slug, waiting.reference, n.invoice)).status;
    expect(last).toBe(429);
  });
});


describe("the build", () => {
  it("ships the PDF fonts with the download route and the order page", async () => {
    const { default: config } = await import("@/next.config");
    for (const route of ["/dashboard/[slug]/orders/[ref]/[file]", "/dashboard/[slug]/orders/[ref]"]) {
      expect(config.outputFileTracingIncludes?.[route]).toEqual(["./lib/documents/fonts/*.ttf", "./lib/documents/kgosi-seal.png"]);
    }
  });
});
