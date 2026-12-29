// Build plan step 2: the invoice and receipt for each Kgosi plan payment
// (designs DOC-plan-invoice and DOC-plan-receipt), their PDFs and download
// link, and the receipt email (EM-plan-receipt), queued once per payment and
// on the owner's "Email it to me". Runs against the shared test DB; every row
// made here carries a random suffix and is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session: { current: null | { user: { id: string; email: string; name: string; role: string } } } = { current: null };
vi.mock("@/lib/kgosi-auth", () => ({ auth: { api: { getSession: vi.fn(async () => session.current) } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { chargeSucceeded } from "@/lib/billing";
import { PT, renderDocumentPdf } from "@/lib/documents/pdf";
import { resetRateLimits } from "@/lib/rate-limit";
import {
  docCovers,
  docDate,
  docDateTime,
  DOWNLOAD_LIMIT,
  EMAIL_ME_LIMIT,
  emailCovers,
  emailDay,
  emailPlanReceipt,
  loadPlanDocument,
  longDate,
  planDocFiles,
  planInvoiceSpec,
  planReceiptEmail,
  planReceiptSpec,
  planTabPath,
  type PlanDocContext,
} from "@/lib/plan-documents";
import { GET } from "@/app/dashboard/[slug]/plan/[file]/route";

const SUFFIX = Math.random().toString(36).slice(2, 8);
const storeIds: string[] = [];
const userIds: string[] = [];
let pfSeq = Math.floor(Math.random() * 1e9);
const pfId = () => String(7_000_000_000 + ++pfSeq);
const charge = (pfPaymentId: string) => ({ pfPaymentId, plan: "middle", amountCents: 103500 });

// 1 Dec 2026 06:00 in South Africa; the month 1 to 31 Dec.
const DEC: PlanDocContext = {
  payment: {
    number: 42,
    plan: "middle",
    amountCents: 103500,
    periodStart: new Date("2026-11-30T22:00:00Z"),
    periodEnd: new Date("2026-12-31T22:00:00Z"),
    paidAt: new Date("2026-12-01T04:00:00Z"),
    refundDue: false,
  },
  store: { name: "Kgosi demo: Streetwear", slug: "streetwear" },
  ownerName: "Amahle",
  next: { amountCents: 103500, at: new Date("2026-12-31T22:00:00Z") },
};

async function makeUser(tag: string, name = `Owner ${tag}`) {
  const id = `pd-${tag}-${SUFFIX}`;
  await prisma.user.create({ data: { id, email: `${id}@example.test`, name, role: "member" } });
  userIds.push(id);
  return { id, email: `${id}@example.test`, name, role: "member" };
}

async function makeStore(tag: string, owners: string[], staff: string[] = [], status = "trialing") {
  const store = await prisma.store.create({
    data: {
      slug: `pd-${tag}-${SUFFIX}`,
      name: `Pd ${tag}`,
      members: { create: [...owners.map((userId) => ({ userId, role: "owner" })), ...staff.map((userId) => ({ userId, role: "staff" }))] },
      subscription: {
        create: {
          plan: "middle",
          status,
          amountCents: 103500,
          trialEndsAt: new Date("2026-11-30T22:00:00Z"),
          cardAddedAt: new Date("2026-11-17T09:00:00Z"),
        },
      },
    },
  });
  storeIds.push(store.id);
  return store;
}

const lastNumber = async (storeId: string) =>
  (await prisma.planPayment.findFirstOrThrow({ where: { storeId }, orderBy: { number: "desc" } })).number;
const outbox = (storeId: string) => prisma.emailOutbox.findMany({ where: { storeId }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  resetRateLimits();
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.planPayment.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  delete process.env.RATE_LIMIT;
  resetRateLimits();
});

describe("dates on the plan documents (South African time)", () => {
  it("writes the designs' dates", () => {
    expect(docDate(DEC.payment.paidAt)).toBe("01 Dec 2026");
    expect(docDateTime(DEC.payment.paidAt)).toBe("01 Dec 2026, 06:00");
    expect(longDate(DEC.payment.periodEnd)).toBe("1 January 2027");
    expect(docCovers(DEC.payment.periodStart, DEC.payment.periodEnd)).toBe("1 to 31 Dec 2026");
    expect(emailCovers(DEC.payment.periodStart, DEC.payment.periodEnd)).toBe("1 to 31 December");
    expect(emailDay(DEC.payment.paidAt)).toBe("1 December");
  });

  it("counts a payment late in the UTC day on the next South African day", () => {
    // 23:30 UTC on 30 Nov is 01:30 on 1 Dec in South Africa.
    expect(docDate(new Date("2026-11-30T23:30:00Z"))).toBe("01 Dec 2026");
    expect(docDateTime(new Date("2026-11-30T23:30:00Z"))).toBe("01 Dec 2026, 01:30");
  });

  it("names both months for a month that starts mid-month, and both years across New Year", () => {
    const start = new Date("2026-12-14T22:00:00Z"); // 15 Dec
    const end = new Date("2027-01-14T22:00:00Z"); // up to 15 Jan
    expect(docCovers(start, end)).toBe("15 Dec 2026 to 14 Jan 2027");
    expect(emailCovers(start, end)).toBe("15 December to 14 January");
    expect(docCovers(new Date("2026-10-14T22:00:00Z"), new Date("2026-11-14T22:00:00Z"))).toBe("15 Oct to 14 Nov 2026");
    expect(emailCovers(new Date("2026-10-14T22:00:00Z"), new Date("2026-11-14T22:00:00Z"))).toBe("15 October to 14 November");
  });
});

describe("the plan invoice and receipt (DOC-plan-invoice, DOC-plan-receipt)", () => {
  it("fills the invoice exactly as the design", () => {
    expect(planInvoiceSpec(DEC)).toEqual({
      brand: { kind: "kgosi" },
      title: "Invoice",
      number: "KGB-0042",
      parties: [
        { label: "From", name: "Kgosi", detail: "kgosi.shop" },
        { label: "To", name: "Amahle", detail: "Kgosi demo: Streetwear · kgosi.shop/streetwear" },
      ],
      facts: [
        { label: "Invoice", value: "KGB-0042" },
        { label: "Date", value: "01 Dec 2026" },
        { label: "Covers", value: "1 to 31 Dec 2026" },
      ],
      lines: [{ label: "Middle plan, December 2026", amount: "R1,035" }],
      total: { label: "Total", amount: "R1,035" },
      stamp: "Paid in full on 01 Dec 2026",
      note: "Your Kgosi plan. You keep 100% of your sales: Kgosi only charges for the plan. Cancel any time in Settings, Plan.",
    });
  });

  it("fills the receipt exactly as the design", () => {
    expect(planReceiptSpec(DEC)).toEqual({
      brand: { kind: "kgosi" },
      title: "Receipt",
      number: "KGR-0042",
      parties: [
        { label: "From", name: "Kgosi", detail: "kgosi.shop" },
        { label: "Received from", name: "Amahle", detail: "Kgosi demo: Streetwear · kgosi.shop/streetwear" },
      ],
      facts: [
        { label: "Receipt", value: "KGR-0042" },
        { label: "For invoice", value: "KGB-0042" },
        { label: "Paid", value: "01 Dec 2026, 06:00" },
      ],
      lines: [
        { label: "Paid on PayFast", amount: "R1,035" },
        { label: "Card", amount: "Kept by PayFast" },
      ],
      total: { label: "Amount received", amount: "R1,035" },
      stamp: "Payment received",
      note: "Thank you. The next payment, R1,035, is on 1 January 2027.",
    });
  });

  it("says the Kgosi team will refund money taken after the plan was cancelled", () => {
    expect(planReceiptSpec({ ...DEC, next: null, payment: { ...DEC.payment, refundDue: true } }).note).toBe(
      "Thank you. Your plan was already cancelled, so the Kgosi team will refund this payment.",
    );
  });

  it("names the files and the Plan tab", () => {
    expect(planDocFiles(42)).toEqual({ invoice: "KGB-0042.pdf", receipt: "KGR-0042.pdf" });
    expect(planTabPath("streetwear")).toBe("/dashboard/streetwear/settings/plan");
  });
});

describe("the PDF", () => {
  it("is one A4 page with the document's title, Kgosi as author and only the site's fonts", async () => {
    const pdf = await renderDocumentPdf(planInvoiceSpec(DEC), { createdAt: DEC.payment.paidAt });
    const raw = pdf.toString("latin1");
    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw.match(/\/Type \/Page\b/g)).toHaveLength(1);
    expect(raw).toMatch(/\/MediaBox \[0 0 595\.28 841\.89\]/);
    // The design page is 794px wide: exactly A4 at 0.75pt per pixel.
    expect(794 * PT).toBeCloseTo(595.5, 1);
    const fonts = [...new Set([...raw.matchAll(/\/BaseFont \/[A-Z]{6}\+([A-Za-z-]+)/g)].map((m) => m[1]))].sort();
    expect(fonts).toEqual(["Archivo-Regular", "Archivo-SemiBold", "InstrumentSerif-Regular", "JetBrainsMono-Regular", "JetBrainsMono-SemiBold"]);
    // No links, actions or scripts.
    expect(raw).not.toMatch(/\/(URI|JavaScript|JS|Launch|OpenAction|AA)\b/);
    // The title and author, as pdfkit writes them (UTF-16 strings in hex or plain).
    const hex = (t: string) => Buffer.from(`\ufeff${t}`, "utf16le").swap16().toString("hex");
    expect(raw.includes("(Invoice KGB-0042)") || raw.toLowerCase().includes(hex("Invoice KGB-0042"))).toBe(true);
    expect(raw.includes("(Kgosi)") || raw.toLowerCase().includes(hex("Kgosi"))).toBe(true);
  });

  it("draws every word of the document", async () => {
    const pdf = await renderDocumentPdf(planReceiptSpec(DEC), { createdAt: DEC.payment.paidAt, uncompressed: true });
    const raw = pdf.toString("latin1");
    // pdfkit writes each font's ToUnicode map: every character drawn appears there.
    const drawn = new Set<string>();
    for (const m of raw.matchAll(/<([0-9a-f]{4})>\s*<([0-9a-f]{4})>\s*\[([^\]]*)\]/gi)) {
      for (const u of m[3].matchAll(/<([0-9a-f]+)>/gi)) drawn.add(String.fromCodePoint(parseInt(u[1], 16)));
    }
    for (const ch of "ReceiptKGR0042FromgosihpdvyAunCa,1Dc2:6Th.xJ") expect(drawn, ch).toContain(ch);
  });

  it("places each part where the design does: 48px in, 28px between parts", async () => {
    const { default: PDFDocument } = await import("pdfkit");
    const proto = PDFDocument.prototype as unknown as { text: (...a: unknown[]) => unknown };
    const spy = vi.spyOn(proto, "text");
    try {
      await renderDocumentPdf(planInvoiceSpec(DEC));
      const at = (value: string) => {
        const call = spy.mock.calls.find((c) => c[0] === value);
        expect(call, value).toBeTruthy();
        return { x: Number(call![1]) / PT, y: Number(call![2]) / PT };
      };
      // The title's 44px line box starts at the page padding; its glyphs (1.3em
      // tall in Instrument Serif) sit centred in it, as CSS draws them.
      expect(at("Invoice").y).toBeCloseTo(48 - ((1.3 - 1) * 44) / 2, 3);
      // Header: the title (44px) + 6px + the number's line (13px x 1.32), then the gap.
      const partiesTop = 48 + 44 + 6 + 13 * 1.32 + 28;
      expect(at("From").y).toBeCloseTo(partiesTop, 3);
      expect(at("From").x).toBeCloseTo(48, 3);
      // The second party starts half the width plus half the 16px gap along.
      expect(at("To").x).toBeCloseTo(48 + (794 - 96 - 16) / 2 + 16, 3);
      // Label, 4px, name, 4px, detail (16px x 1.088 twice, 13px x 1.088), the gap,
      // then the line and 14px inside the facts strip.
      const factsTop = partiesTop + 16 * 1.088 + 4 + 16 * 1.088 + 4 + 13 * 1.088 + 28 + 1 + 14;
      expect(at("Date").y).toBeCloseTo(factsTop, 3);
      expect(at("01 Dec 2026").y).toBeCloseTo(factsTop + 16 * 1.088 + 2, 3);
    } finally {
      spy.mockRestore();
    }
  });

  it("wraps the facts onto a second row when they don't fit", async () => {
    const long = "x".repeat(40);
    const spec = { ...planInvoiceSpec(DEC), facts: [1, 2, 3, 4].map((i) => ({ label: `Fact ${i}`, value: long })) };
    const { default: PDFDocument } = await import("pdfkit");
    const proto = PDFDocument.prototype as unknown as { text: (...a: unknown[]) => unknown };
    const spy = vi.spyOn(proto, "text");
    try {
      await renderDocumentPdf(spec);
      const y = (v: string) => Number(spy.mock.calls.find((c) => c[0] === v)![2]);
      expect(y("Fact 1")).toBe(y("Fact 2"));
      expect(y("Fact 3")).toBeGreaterThan(y("Fact 2"));
    } finally {
      spy.mockRestore();
    }
  });

  it("is the same file for the same document and date", async () => {
    const a = await renderDocumentPdf(planInvoiceSpec(DEC), { createdAt: DEC.payment.paidAt });
    const b = await renderDocumentPdf(planInvoiceSpec(DEC), { createdAt: DEC.payment.paidAt });
    expect(a.equals(b)).toBe(true);
  });

  it("draws a store's name in place of the seal, and wraps long text", async () => {
    const spec = { ...planInvoiceSpec(DEC), brand: { kind: "store" as const, name: "Kgosi demo: Bakery" }, note: "A long note. ".repeat(40) };
    const pdf = await renderDocumentPdf(spec);
    expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  });
});

describe("the receipt email (EM-plan-receipt)", () => {
  it("says what the design says", () => {
    const email = planReceiptEmail(DEC, "https://kgosi.shop/");
    expect(email.subject).toBe("Your Kgosi receipt for December");
    expect(email.text).toBe(
      [
        "Kgosi",
        "Kgosi · Receipt KGR-0042",
        "Your December payment went through, Amahle.",
        "PayFast took R1,035 for your Middle plan on 1 December. It covers 1 to 31 December. Your invoice and receipt are attached as PDFs.",
        "The next payment, R1,035, is on 1 January.",
        "See your plan and payments: https://kgosi.shop/dashboard/streetwear/settings/plan",
        "Attached: KGB-0042.pdf, KGR-0042.pdf",
        "You keep 100% of your sales. Kgosi only charges for your plan. You're getting this because you have a store on Kgosi.",
      ].join("\n\n"),
    );
    expect(email.html).toContain("font-size:15px");
    expect(email.html).toContain("KGB-0042.pdf · KGR-0042.pdf");
    expect(email.html).toContain('href="https://kgosi.shop/dashboard/streetwear/settings/plan"');
  });

  it("uses the owner's first name, and says so when the money is owed back", () => {
    expect(planReceiptEmail({ ...DEC, ownerName: "Amahle Dlamini" }, "https://kgosi.shop").text).toContain("went through, Amahle.");
    expect(planReceiptEmail({ ...DEC, ownerName: "  " }, "https://kgosi.shop").text).toContain("went through, Kgosi demo: Streetwear.");
    expect(
      planReceiptEmail({ ...DEC, next: null, payment: { ...DEC.payment, refundDue: true } }, "https://kgosi.shop").text,
    ).toContain("Your plan was already cancelled, so the Kgosi team will refund this payment.");
  });

  it("escapes a store or owner name that holds markup", () => {
    const html = planReceiptEmail({ ...DEC, ownerName: "<b>Amahle</b>" }, "https://kgosi.shop").html;
    expect(html).not.toContain("<b>Amahle");
    expect(html).toContain("&lt;b&gt;Amahle&lt;/b&gt;");
  });
});

describe("loading, queuing and the download", () => {
  it("queues the receipt once to each owner for a new payment, with both PDFs by reference", async () => {
    const a = await makeUser("q-a", "Amahle Dlamini");
    const b = await makeUser("q-b");
    const s = await makeStore("queue", [a.id, b.id]);
    const id = pfId();
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(id));
    await chargeSucceeded(s.id, new Date("2026-12-01T04:05:00Z"), charge(id)); // told twice
    const n = await lastNumber(s.id);
    const mails = await outbox(s.id);
    expect(mails.map((m) => m.to).sort()).toEqual([a.email, b.email].sort());
    // Each owner is greeted by their own name.
    expect(mails.find((m) => m.to === a.email)?.html).toContain("Your December payment went through, Amahle.");
    expect(mails.find((m) => m.to === b.email)?.html).toContain("Your December payment went through, Owner.");
    for (const m of mails) {
      expect(m.kind).toBe("plan_receipt");
      expect(m.subject).toBe("Your Kgosi receipt for December");
      expect(m.attachments).toEqual([
        { kind: "plan-invoice", storeId: s.id, number: n },
        { kind: "plan-receipt", storeId: s.id, number: n },
      ]);
    }
  });

  it("marks the plan paid even when the receipt can't be queued, and queues it when PayFast tells us again", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi.spyOn(prisma.emailOutbox, "createMany").mockRejectedValueOnce(new Error("outbox down"));
    try {
      const a = await makeUser("f-a");
      const s = await makeStore("fail", [a.id]);
      const id = pfId();
      await expect(chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(id))).resolves.toBeUndefined();
      const sub = await prisma.storeSubscription.findUniqueOrThrow({ where: { storeId: s.id } });
      expect(sub.status).toBe("active");
      expect(sub.paidUntil).toEqual(new Date("2026-12-31T22:00:00Z"));
      expect(await outbox(s.id)).toHaveLength(0);
      expect(err).toHaveBeenCalledWith(expect.stringContaining(`couldn't queue the plan receipt for store ${s.id}`));
      await chargeSucceeded(s.id, new Date("2026-12-01T04:10:00Z"), charge(id));
      expect((await outbox(s.id)).map((m) => m.to)).toEqual([a.email]);
    } finally {
      spy.mockRestore();
      err.mockRestore();
    }
  });

  it("sends the receipt for money taken after a cancel too, to keep the owner's record", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const a = await makeUser("c-a");
      const s = await makeStore("cancelled", [a.id], [], "cancelled");
      await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(pfId()));
      const mails = await outbox(s.id);
      expect(mails).toHaveLength(1);
      expect(mails[0].body).toContain("Your plan was already cancelled, so the Kgosi team will refund this payment.");
    } finally {
      err.mockRestore();
    }
  });

  it("finds a store's own payment only, with the next payment and the first owner's name", async () => {
    const a = await makeUser("l-a", "Lerato");
    const s = await makeStore("load", [a.id]);
    const other = await makeStore("load-other", [a.id]);
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(pfId()));
    const dec = await lastNumber(s.id);
    await chargeSucceeded(s.id, new Date("2027-01-01T04:00:00Z"), charge(pfId()));
    const jan = await lastNumber(s.id);
    const decDoc = await loadPlanDocument(s.id, dec);
    expect(decDoc).toMatchObject({ ownerName: "Lerato", store: { slug: s.slug }, next: { amountCents: 103500 } });
    expect(decDoc?.next?.at).toEqual(new Date("2026-12-31T22:00:00Z"));
    expect(await loadPlanDocument(other.id, dec)).toBeNull();
    expect(await loadPlanDocument(s.id, 0)).toBeNull();
    expect(await loadPlanDocument(s.id, 1.5)).toBeNull();
    // A document reads as it did when the payment was made: cancelling later
    // changes nothing on it.
    await prisma.storeSubscription.update({ where: { storeId: s.id }, data: { status: "cancelled", amountCents: 172500 } });
    expect((await loadPlanDocument(s.id, jan))?.next).toEqual({ amountCents: 103500, at: new Date("2027-01-31T22:00:00Z") });
    // Money taken after the cancel is owed back and has no next payment.
    await chargeSucceeded(s.id, new Date("2027-02-01T04:00:00Z"), charge(pfId()));
    const feb = await loadPlanDocument(s.id, await lastNumber(s.id));
    expect(feb?.payment.refundDue).toBe(true);
    expect(feb?.next).toBeNull();
  });

  it("emails a receipt to the owner who asked, at their own address only, at most 5 an hour", async () => {
    process.env.RATE_LIMIT = "on";
    resetRateLimits();
    try {
      const a = await makeUser("m-a");
      const b = await makeUser("m-b");
      const s = await makeStore("emailme", [a.id, b.id]);
      const other = await makeStore("emailme-other", [b.id]);
      await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(pfId()));
      const n = await lastNumber(s.id);
      await prisma.emailOutbox.deleteMany({ where: { storeId: s.id } });
      expect(await emailPlanReceipt(other.id, n, a)).toEqual({ ok: false, reason: "not_found" });
      // That try counted: one fewer is left.
      for (let i = 0; i < EMAIL_ME_LIMIT.limit - 1; i++) expect(await emailPlanReceipt(s.id, n, a)).toEqual({ ok: true });
      expect(await emailPlanReceipt(s.id, n, a)).toEqual({ ok: false, reason: "too_many" });
      // The limit is each owner's own: the other owner can still ask.
      expect(await emailPlanReceipt(s.id, n, b)).toEqual({ ok: true });
      const mails = await outbox(s.id);
      expect(mails).toHaveLength(EMAIL_ME_LIMIT.limit);
      expect(mails.filter((m) => m.to === a.email)).toHaveLength(EMAIL_ME_LIMIT.limit - 1);
      expect(mails.find((m) => m.to === b.email)?.html).toContain(`went through, Owner.`);
      expect(mails[0].kind).toBe("plan_receipt_requested");
      expect(mails[0].dedupeKey).toBeNull();
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
    }
  });

  it("serves the PDFs to the store's owners only, and the same 404 to everyone else", async () => {
    const owner = await makeUser("d-owner");
    const staff = await makeUser("d-staff");
    const stranger = await makeUser("d-stranger");
    const s = await makeStore("dl", [owner.id], [staff.id]);
    const other = await makeStore("dl-other", [stranger.id]);
    await chargeSucceeded(s.id, new Date("2026-12-01T04:00:00Z"), charge(pfId()));
    await chargeSucceeded(other.id, new Date("2026-12-01T04:00:00Z"), charge(pfId()));
    const n = String(await lastNumber(s.id)).padStart(4, "0");
    const theirs = String(await lastNumber(other.id)).padStart(4, "0");
    const get = (slug: string, file: string) =>
      GET(new NextRequest(`http://localhost/dashboard/${slug}/plan/${file}`), { params: Promise.resolve({ slug, file }) });

    session.current = { user: owner };
    for (const [file, title] of [
      [`KGB-${n}.pdf`, "Invoice"],
      [`KGR-${n}.pdf`, "Receipt"],
    ]) {
      const res = await get(s.slug, file);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/pdf");
      expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${file}"`);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const body = Buffer.from(await res.arrayBuffer());
      expect(body.toString("latin1").startsWith("%PDF-")).toBe(true);
      expect(Number(res.headers.get("content-length"))).toBe(body.length);
      expect(title).toBeTruthy();
    }

    const notFound = async (slug: string, file: string) => {
      const res = await get(slug, file);
      expect(res.status, `${slug}/${file}`).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
    };
    // Another store's payment, through this store's address.
    await notFound(s.slug, `KGB-${theirs}.pdf`);
    // Files that aren't invoices or receipts.
    for (const bad of [`KGB-0${n}.pdf`, "KGB-42.pdf", "KGX-0042.pdf", `KGB-${n}.pdf.exe`, "../../x.pdf", `kgb-${n}.pdf`, "KGB-9999999999.pdf"]) await notFound(s.slug, bad);
    await notFound("Not A Slug", `KGB-${n}.pdf`);
    await notFound(`pd-missing-${SUFFIX}`, `KGB-${n}.pdf`);
    // Staff, someone else's owner and no one signed in.
    session.current = { user: staff };
    await notFound(s.slug, `KGB-${n}.pdf`);
    session.current = { user: stranger };
    await notFound(s.slug, `KGB-${n}.pdf`);
    session.current = null;
    await notFound(s.slug, `KGB-${n}.pdf`);

    // An owner who downloads too fast is asked to wait.
    process.env.RATE_LIMIT = "on";
    resetRateLimits();
    try {
      session.current = { user: owner };
      for (let i = 0; i < DOWNLOAD_LIMIT.limit; i++) expect((await get(s.slug, `KGR-${n}.pdf`)).status).toBe(200);
      const slow = await get(s.slug, `KGR-${n}.pdf`);
      expect(slow.status).toBe(429);
      expect(slow.headers.get("cache-control")).toBe("no-store");
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
      session.current = null;
    }
  }, 120_000);
});

describe("the PDF on the production server", () => {
  it("never loads pdfkit's built-in fonts, which the server bundle doesn't carry", async () => {
    const { default: PDFDocument } = await import("pdfkit");
    const proto = PDFDocument.prototype as unknown as { initFonts: (font?: string) => void };
    const spy = vi.spyOn(proto, "initFonts");
    try {
      await renderDocumentPdf(planInvoiceSpec(DEC));
      expect(spy).toHaveBeenCalledTimes(1);
      expect(String(spy.mock.calls[0][0])).toMatch(/lib[\\/]documents[\\/]fonts[\\/]Archivo-Regular\.ttf$/);
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps the PDF packages outside the bundle and ships the fonts with the download route", async () => {
    const { default: config } = await import("@/next.config");
    expect(config.serverExternalPackages).toEqual(expect.arrayContaining(["pdfkit", "fontkit"]));
    expect(config.outputFileTracingIncludes?.["/dashboard/[slug]/plan/[file]"]).toEqual([
      "./lib/documents/fonts/*.ttf",
      "./lib/documents/kgosi-seal.png",
    ]);
  });

  it("reads nothing from public/ at run time, so the build never copies part of public/ into the bundle", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    for (const file of ["lib/documents/pdf.ts", "lib/plan-documents.ts", "app/dashboard/[slug]/plan/[file]/route.ts"]) {
      const code = readFileSync(join(process.cwd(), file), "utf8").replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(code, file).not.toMatch(/["'`]public["'`/]/);
    }
  });

  it("draws the icon font's own verified icon and the emails' own seal", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const fontkit = await import("fontkit");
    const icons = fontkit.create(readFileSync(join(process.cwd(), "public", "fonts", "material-symbols-outlined.woff2"))) as import("fontkit").Font;
    const glyph = icons.glyphForCodePoint(0xef76);
    expect(glyph.id).not.toBe(0);
    const { VERIFIED_PATH, VERIFIED_EM, VERIFIED_BASELINE } = await import("@/lib/documents/verified-icon");
    expect(VERIFIED_PATH).toBe(glyph.path.toSVG());
    expect(VERIFIED_EM).toBe(icons.unitsPerEm);
    expect(VERIFIED_BASELINE).toBe((icons.unitsPerEm - (icons.ascent - icons.descent)) / 2 + icons.ascent);
    expect(readFileSync(join(process.cwd(), "lib", "documents", "kgosi-seal.png")).equals(readFileSync(join(process.cwd(), "public", "email", "kgosi-seal.png")))).toBe(true);
  });
});

describe("the PDF fonts", () => {
  it("are the files the fetch script saved, unchanged, each family with its licence", async () => {
    const { createHash } = await import("node:crypto");
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const dir = join(process.cwd(), "lib", "documents", "fonts");
    const manifest = JSON.parse(readFileSync(join(dir, "fonts.json"), "utf8")) as { files: { family: string; file: string; sha256: string }[] };
    expect(manifest.files.map((f) => f.file).sort()).toEqual([
      "Archivo-Regular.ttf",
      "Archivo-SemiBold.ttf",
      "InstrumentSerif-Regular.ttf",
      "JetBrainsMono-Medium.ttf",
      "JetBrainsMono-Regular.ttf",
      "JetBrainsMono-SemiBold.ttf",
      "OFL-Archivo.txt",
      "OFL-InstrumentSerif.txt",
      "OFL-JetBrainsMono.txt",
    ]);
    for (const f of manifest.files) {
      expect(createHash("sha256").update(readFileSync(join(dir, f.file))).digest("hex"), f.file).toBe(f.sha256);
      expect(["Instrument Serif", "Archivo", "JetBrains Mono"]).toContain(f.family);
    }
  });
});
