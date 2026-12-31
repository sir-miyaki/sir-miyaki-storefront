// Step 15, store help, policies and store states (canvas 2 and design file
// 3, approved): GR-contact, GR-shipping, GR-faq, GR-privacy, GR-terms,
// GR-cookies, GR-data, GR-data-sent, GR-404, GR-onhold and the emails
// EM-store-onhold, EM-store-ended, EM-store-reopened, EM-owner-data and
// EM-data-copy. Done when a cancelled store goes on hold after its paid month
// (never deleted) and a POPIA request reaches the owner. Every row made here
// carries a random suffix and is removed in afterAll; the demo is only read.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));
const visits = vi.hoisted(() => ({ recorded: [] as string[] }));
vi.mock("@/lib/visits", () => ({ recordStoreView: async (id: string) => void visits.recorded.push(id) }));

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import StoreLayout from "@/app/[store]/layout";
import StoreContactPage from "@/app/[store]/contact/page";
import StoreFaqPage from "@/app/[store]/faq/page";
import StorePrivacyPage from "@/app/[store]/privacy/page";
import StoreTermsPage from "@/app/[store]/terms/page";
import StoreDataPage from "@/app/[store]/data/page";
import StoreDataSentPage from "@/app/[store]/data/sent/[id]/page";
import StoreShippingPage from "@/app/[store]/shipping/page";
import ShippingGuard from "@/app/[store]/shipping/layout";
import StoreUnknownPage from "@/app/[store]/[...rest]/page";
import StoreNotFound from "@/app/[store]/not-found";
import { dataAction } from "@/app/[store]/data/actions";
import { contactAction } from "@/app/[store]/contact/actions";
import { CookieBanner } from "@/components/storefront/help/CookieBanner";
import { ContactForm } from "@/components/storefront/help/ContactForm";
import { DataForm } from "@/components/storefront/help/DataForm";
import { groceryLegal } from "@/components/storefront/StoreShell";
import { readConsent } from "@/lib/shop/cookie-consent";
import { CONSENT_STORAGE_KEY } from "@/lib/cookie-consent";
import { VISIT_CONSENT_COOKIE, VISIT_PING_PATH } from "@/lib/visit-consent";
import { CookieBanner as SiteCookieBanner } from "@/app/_components/CookieBanner";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  HELP_LIMITS,
  HELP_WORDS,
  POPIA_KINDS,
  TERMS_ROWS,
  deliveryDays,
  faqRows,
  feeSentence,
  helpPaths,
  popiaKind,
  popiaRef,
  privacyRows,
  providerName,
  shippingRows,
  type HelpFacts,
} from "@/lib/shop/store-help-words";
import { CONTACT_DEDUPE_MS, SENT_PAGE_MS, checkedEmail, helpAllowed, HELP_RATE, sendContactMessage, sendPopiaRequest, sentRequest } from "@/lib/shop/store-help";
import { chargeSucceeded, holdEndedPlans, holdUnpaidPlans, PLAN_FAIL_HOLD_DAYS } from "@/lib/billing";
import { ownerDataEmail, storeEndedEmail, storeOnHoldEmail, storeReopenedEmail } from "@/lib/email/owner-emails";
import { dataCopyEmail, dayMonthSast } from "@/lib/email/shopper-emails";

const DEMO = "kgosi-demo-grocery";
const SUFFIX = randomBytes(4).toString("hex");
const DAY = 86_400_000;
const storeIds: string[] = [];
const ownerId = `sh-owner-${SUFFIX}`;
const ownerEmail = `sh-owner-${SUFFIX}@example.test`;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const p = (store: string) => ({ params: Promise.resolve({ store }) });

async function show(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}
async function errOf(run: Promise<unknown> | (() => unknown)): Promise<string> {
  try {
    await (typeof run === "function" ? run() : run);
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

async function makeStore(tag: string, data: Record<string, unknown> = {}, sub: Record<string, unknown> = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `sh-${tag}-${SUFFIX}`,
      name: `Sh ${tag}`,
      kind: "Grocery",
      contactEmail: "shop@example.test",
      deliveryCents: 9500,
      freeDeliveryFromCents: 50000,
      members: { create: { userId: ownerId, role: "owner" } },
      subscription: { create: { plan: "middle", status: "active", amountCents: 103500, complimentary: true, cardAddedAt: ago(60), ...sub } },
      ...data,
    },
  });
  storeIds.push(store.id);
  return store;
}

let grocery: Awaited<ReturnType<typeof makeStore>>;
let clothes: Awaited<ReturnType<typeof makeStore>>;
let held: Awaited<ReturnType<typeof makeStore>>;

beforeAll(async () => {
  await prisma.user.create({ data: { id: ownerId, email: ownerEmail, name: "Amahle Dube", role: "member" } });
  grocery = await makeStore("gr", { paymentProvider: "paystack" });
  clothes = await makeStore("cl", { kind: "Clothing" });
  held = await makeStore("held", { status: "on_hold", holdReason: "plan_unpaid" });
});

afterEach(() => {
  cleanup();
  req.headers = new Headers();
  document.cookie = `${VISIT_CONSENT_COOKIE}=; Path=/; Max-Age=0`;
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  delete process.env.RATE_LIMIT;
  resetRateLimits();
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storePopiaRequest.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.planPayment.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeSubscription.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.storeMember.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  await prisma.user.deleteMany({ where: { id: ownerId } });
});

const DEMO_FACTS: HelpFacts = {
  name: "Kgosi demo: Grocery",
  deliveryCents: 9500,
  freeDeliveryFromCents: 50000,
  slotCutoffMinute: 660,
  slotClosedDays: "0",
  slotArea: "Johannesburg",
  deliveryArea: "Johannesburg and Pretoria",
  returnsWindowHours: 24,
  paymentProvider: "payfast",
};

describe("the policy words, as drawn", () => {
  it("GR-shipping with the drawing's own facts reads word for word", () => {
    expect(shippingRows(DEMO_FACTS)).toEqual([
      { title: "Delivery", body: "Same-day delivery in Johannesburg on orders placed by 11:00, Monday to Saturday. Free over R500, otherwise a flat R95." },
      { title: "Delivery area", body: "Johannesburg and Pretoria for now. Enter your address at checkout to see if we reach you." },
      { title: "Returns", body: "Fresh food can't be sent back. If something isn't fresh, send the store a photo within 24 hours and it will be replaced or refunded." },
      { title: "Refunds", body: "Processed to your original payment method within 5 working days." },
    ]);
  });

  it("GR-faq with the drawing's own facts reads word for word", () => {
    expect(faqRows(DEMO_FACTS)).toEqual([
      { title: "When will my order arrive?", body: "Order by 11:00 for delivery the same day in Johannesburg. After that, it comes the next day." },
      { title: "What if something isn't fresh?", body: "Send a photo within 24 hours and the store will replace it or refund you." },
      { title: "Is there a minimum order?", body: "No. Delivery is free over R500." },
      { title: "Do you deliver outside Johannesburg?", body: "Johannesburg and Pretoria for now." },
      { title: "How do I know my order is in?", body: "You'll get an email once PayFast confirms your payment. It's also in your account." },
    ]);
  });

  it("fills a store's own amounts and leaves out what it hasn't set", () => {
    const bare: HelpFacts = { ...DEMO_FACTS, freeDeliveryFromCents: null, slotCutoffMinute: null, deliveryArea: "", returnsWindowHours: 1, paymentProvider: "paystack" };
    expect(shippingRows(bare).map((r) => r.title)).toEqual(["Delivery", "Returns", "Refunds"]);
    expect(shippingRows(bare)[0].body).toBe("A flat R95.");
    expect(shippingRows(bare)[1].body).toContain("within 1 hour and");
    expect(faqRows(bare).map((r) => r.title)).toEqual(["What if something isn't fresh?", "Is there a minimum order?", "How do I know my order is in?"]);
    expect(faqRows(bare)[1].body).toBe("No.");
    expect(faqRows(bare)[2].body).toContain("once Paystack confirms");
    expect(shippingRows({ ...DEMO_FACTS, freeDeliveryFromCents: 150000 })[0].body).toContain("Free over R1,500, otherwise a flat R95.");
    expect(feeSentence({ deliveryCents: 0, freeDeliveryFromCents: null })).toBe("Delivery is free.");
    expect(faqRows({ ...DEMO_FACTS, deliveryCents: 0 })[2].body).toBe("No.");
  });

  it("names the delivery days from the closed days", () => {
    expect(deliveryDays("0")).toBe("Monday to Saturday");
    expect(deliveryDays("")).toBe("every day");
    expect(deliveryDays("0,6")).toBe("Monday to Friday");
    expect(deliveryDays("1,2,3,4,5")).toBe("Saturday and Sunday");
    expect(deliveryDays("0,2,4,6")).toBe("Monday, Wednesday and Friday");
    expect(deliveryDays("0,1,2,3,4,5")).toBe("Saturday");
    expect(deliveryDays("0,1,2,3,4,5,6")).toBeNull();
    expect(shippingRows({ ...DEMO_FACTS, slotClosedDays: "0,1,2,3,4,5,6" })[0].body).toBe("Free over R500, otherwise a flat R95.");
  });

  it("GR-privacy and GR-terms read word for word", () => {
    const rows = privacyRows({ name: "Kgosi demo: Grocery", paymentProvider: "payfast" });
    expect(rows.map((r) => r.title)).toEqual(["POPIA", "What we collect", "Your rights", "Cookies"]);
    expect(rows[0].body).toBe(
      "Kgosi demo: Grocery processes your personal information in line with the Protection of Personal Information Act (POPIA). We collect only what we need to fulfil your order and improve your experience.",
    );
    expect(rows[1].body).toBe("Name, contact details, delivery address, and order history. Payment details are handled by our gateway (PayFast) and never touch our servers.");
    expect(privacyRows({ name: "X", paymentProvider: "paystack" })[1].body).toContain("(Paystack)");
    expect(TERMS_ROWS.map((r) => r.title)).toEqual(["Orders", "Pricing", "Consumer rights", "Governing law"]);
    expect(providerName("other")).toBe("PayFast");
  });

  it("numbers and names POPIA requests", () => {
    expect(popiaRef(417)).toBe("POPIA-0417");
    expect(popiaRef(12345)).toBe("POPIA-12345");
    expect(POPIA_KINDS.map((k) => k.label)).toEqual(["A copy of my data", "Fix my details", "Delete my data", "Stop marketing emails"]);
    expect(popiaKind("copy")?.line).toBe("a copy of my data");
    expect(popiaKind("nope")).toBeNull();
    expect(helpPaths("s").dataSent("abc")).toBe("/s/data/sent/abc");
  });
});

describe("GR-cookies: the choice", () => {
  it("reads the one site-wide consent cookie", () => {
    expect(readConsent(`a=1; ${VISIT_CONSENT_COOKIE}=1; b=2`)).toBe("all");
    expect(readConsent(`${VISIT_CONSENT_COOKIE}=0`)).toBe("essential");
    expect(readConsent(`${VISIT_CONSENT_COOKIE}=yes`)).toBeNull();
    expect(readConsent(`x${VISIT_CONSENT_COOKIE}=1`)).toBeNull();
    expect(readConsent(null)).toBeNull();
  });

  it("shows the box until answered, keeps the answer, and opens again from Cookie settings", async () => {
    const calls: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      await show(<CookieBanner privacyHref="/s/privacy" />);
      const box = screen.getByRole("dialog", { name: "Cookies" });
      expect(box).toHaveTextContent(HELP_WORDS.cookiesBody);
      expect(screen.getByRole("link", { name: "More about cookies" })).toHaveAttribute("href", "/s/privacy");
      fireEvent.click(screen.getByRole("button", { name: "Only what's needed" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      // Decline: the same consent the site's banner writes, set to no; nothing is sent.
      expect(document.cookie).toContain(`${VISIT_CONSENT_COOKIE}=0`);
      expect(JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY)!)).toEqual({ essential: true, analytics: false, marketing: false });
      expect(calls).toEqual([]);
      cleanup();
      await show(<CookieBanner privacyHref="/s/privacy" />);
      expect(screen.queryByRole("dialog")).toBeNull();
      await act(async () => {
        window.location.hash = "cookie-settings";
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
      // Accept all: the same cookie and the same request as the site's banner.
      expect(document.cookie).toContain(`${VISIT_CONSENT_COOKIE}=1`);
      expect(JSON.parse(window.localStorage.getItem(CONSENT_STORAGE_KEY)!)).toMatchObject({ analytics: true });
      expect(calls).toEqual([VISIT_PING_PATH]);
      expect(window.location.hash).toBe("");
    } finally {
      globalThis.fetch = real;
    }
  });

  it("one consent: an answer in either banner is the answer in the other", async () => {
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 204 })) as typeof fetch;
    try {
      // Answered in the site's banner (another store's page): Grocery's box doesn't ask again.
      render(<SiteCookieBanner />);
      fireEvent.click(screen.getByRole("button", { name: "Reject all" }));
      cleanup();
      await show(<CookieBanner privacyHref="/s/privacy" />);
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();
      // Answered in Grocery's box: the site's banner doesn't ask again either.
      document.cookie = `${VISIT_CONSENT_COOKIE}=; Path=/; Max-Age=0`;
      window.localStorage.clear();
      await show(<CookieBanner privacyHref="/s/privacy" />);
      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
      cleanup();
      render(<SiteCookieBanner />);
      await act(async () => {});
      expect(screen.queryByRole("dialog", { name: "Cookie consent" })).toBeNull();
    } finally {
      globalThis.fetch = real;
    }
  });

  it("no store counts a visit before consent, from either banner", async () => {
    visits.recorded = [];
    for (const s of [grocery, clothes]) {
      req.headers = new Headers();
      await StoreLayout({ children: null, ...p(s.slug) });
      req.headers = new Headers({ cookie: `${VISIT_CONSENT_COOKIE}=0` });
      await StoreLayout({ children: null, ...p(s.slug) });
    }
    expect(visits.recorded).toEqual([]);
    for (const s of [grocery, clothes]) {
      req.headers = new Headers({ cookie: `${VISIT_CONSENT_COOKIE}=1` });
      await StoreLayout({ children: null, ...p(s.slug) });
    }
    expect(visits.recorded).toEqual([grocery.id, clothes.id]);
  });

  it("the Grocery shell draws the box and the drawn legal row", async () => {
    await show(await StoreLayout({ children: <p>inside</p>, ...p(grocery.slug) }));
    expect(await screen.findByRole("dialog", { name: "Cookies" })).toBeInTheDocument();
    // The site's own banner is hidden on a Grocery store's pages (app/globals.css).
    expect(document.querySelector("[data-store-cookies]")).not.toBeNull();
    expect(groceryLegal("s").map((l) => [l.label, l.href])).toEqual([
      ["POPIA", "/s/data"],
      ["Terms", "/s/terms"],
      ["Privacy", "/s/privacy"],
      ["Store runs on Kgosi", "/"],
    ]);
  });
});

describe("the pages", () => {
  it("GR-shipping, GR-faq, GR-privacy and GR-terms for a Grocery store", async () => {
    await show(await StoreShippingPage(p(DEMO)));
    expect(screen.getByRole("heading", { level: 1, name: "Shipping & returns" })).toBeInTheDocument();
    expect(screen.getByText("Help")).toBeInTheDocument();
    // The demo's own amounts: R95, free from R1,500.
    expect(screen.getByText(/Same-day delivery in Johannesburg on orders placed by 11:00, Monday to Saturday\. Free over R1,500, otherwise a flat R95\./)).toBeInTheDocument();
    expect(screen.getByText("Last updated 06 Jun 2026 · This is practical guidance, not legal advice.")).toBeInTheDocument();
    cleanup();
    await show(await StoreFaqPage(p(DEMO)));
    expect(screen.getByRole("heading", { level: 3, name: "Do you deliver outside Johannesburg?" })).toBeInTheDocument();
    cleanup();
    await show(await StorePrivacyPage(p(grocery.slug)));
    expect(screen.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeInTheDocument();
    expect(screen.getByText(/our gateway \(Paystack\)/)).toBeInTheDocument();
    cleanup();
    await show(await StoreTermsPage(p(grocery.slug)));
    expect(screen.getByRole("heading", { level: 3, name: "Governing law" })).toBeInTheDocument();
  });

  it("keeps the older shipping page for other stores, and needs no email for Grocery", async () => {
    await show(await StoreShippingPage(p(clothes.slug)));
    expect(screen.getByRole("heading", { level: 3, name: "Payment" })).toBeInTheDocument();
    cleanup();
    const noEmail = await makeStore("noemail", { contactEmail: null });
    expect(await ShippingGuard({ children: "ok", ...p(noEmail.slug) })).toBe("ok");
    const noEmailClothes = await makeStore("noemail-cl", { contactEmail: null, kind: "Clothing" });
    expect(await errOf(ShippingGuard({ children: "ok", ...p(noEmailClothes.slug) }))).toContain("404");
  });

  it("GR-contact shows the store's own facts, each only when set", async () => {
    await show(await StoreContactPage(p(DEMO)));
    expect(screen.getByRole("heading", { level: 1, name: "Say hello" })).toBeInTheDocument();
    expect(screen.getByText(HELP_WORDS.contactSub)).toBeInTheDocument();
    for (const t of ["hello@kgosi.shop", "+27 11 000 0000", "Mon to Fri · 09:00 to 17:00 SAST", "12 Example Street, Johannesburg"]) expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "hello@kgosi.shop" })).toHaveAttribute("href", "mailto:hello@kgosi.shop");
    expect(screen.getByPlaceholderText("How can we help?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
    cleanup();
    await show(await StoreContactPage(p(grocery.slug)));
    expect(screen.queryByText("Phone")).toBeNull();
    expect(screen.queryByText("Studio")).toBeNull();
    expect(screen.getByText("shop@example.test")).toBeInTheDocument();
  });

  it("GR-data draws the form with the first choice picked and Cookie settings", async () => {
    await show(await StoreDataPage(p(grocery.slug)));
    expect(screen.getByRole("heading", { level: 1, name: "Your data" })).toBeInTheDocument();
    expect(screen.getByText(HELP_WORDS.dataSub(grocery.name))).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "A copy of my data" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Delete my data" })).not.toBeChecked();
    expect(screen.getByText(HELP_WORDS.dataCheck)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cookie settings" })).toHaveAttribute("href", "#cookie-settings");
    expect(screen.getByRole("button", { name: /Send request/ })).toBeInTheDocument();
  });

  it("is not found for other kinds, and draws nothing on hold (the layout shows GR-onhold)", async () => {
    for (const page of [StoreContactPage, StoreFaqPage, StorePrivacyPage, StoreTermsPage, StoreDataPage]) {
      expect(await errOf(page(p(clothes.slug)))).toContain("404");
      expect(await errOf(page(p("no-such-store-" + SUFFIX)))).toContain("404");
      expect(await page(p(held.slug))).toBeNull();
    }
    expect(await StoreDataSentPage({ params: Promise.resolve({ store: held.slug, id: "x" }) })).toBeNull();
    expect(await errOf(() => StoreUnknownPage())).toContain("404");
  });

  it("the catch-all leaves real routes to their own pages", async () => {
    // Next picks a named folder before [...rest], so each real page must exist as its own route.
    for (const route of ["contact", "data", "shipping", "faq", "privacy", "terms"]) {
      expect(existsSync(join(process.cwd(), "app/[store]", route, "page.tsx"))).toBe(true);
    }
    await show(await StoreContactPage(p(grocery.slug)));
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    cleanup();
    await show(await StoreDataPage(p(grocery.slug)));
    expect(screen.getByRole("button", { name: /Send request/ })).toBeInTheDocument();
    cleanup();
    await show(await StoreShippingPage(p(grocery.slug)));
    expect(screen.getByRole("heading", { level: 1, name: "Shipping & returns" })).toBeInTheDocument();
    cleanup();
    expect(() => StoreUnknownPage()).toThrow();
  });

  it("GR-404 inside a Grocery store; the older 404 elsewhere", async () => {
    req.headers = new Headers({ "x-kgosi-path": `/${grocery.slug}/nope` });
    await show(await StoreNotFound());
    expect(screen.getByText("Error 404")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "We can't find that page" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Shop all/ })).toHaveAttribute("href", `/${grocery.slug}/aisles`);
    expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", `/${grocery.slug}`);
    cleanup();
    for (const path of [`/${clothes.slug}/nope`, "/%E0%A4%A/x", ""]) {
      req.headers = new Headers({ "x-kgosi-path": path });
      await show(await StoreNotFound());
      expect(screen.queryByText("Error 404")).toBeNull();
      cleanup();
    }
  });

  it("GR-onhold: only the store's name, the break words and the slim footer", async () => {
    await show(await StoreLayout({ children: <p>inside</p>, ...p(held.slug) }));
    expect(screen.queryByText("inside")).toBeNull();
    expect(screen.getByText("Closed for now")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "This store is taking a break" })).toBeInTheDocument();
    expect(screen.getByText(HELP_WORDS.holdBody(held.name))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Store runs on Kgosi" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "Cart" })).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("[data-store-cookies]")).not.toBeNull();
    // Never deleted: the store and its plan are still there.
    expect(await prisma.store.findUnique({ where: { id: held.id } })).not.toBeNull();
  });
});

describe("GR-data: a POPIA request reaches the owner", () => {
  it("checks every field", async () => {
    expect(await sendPopiaRequest(grocery.slug, { email: "nope", kind: "copy", note: "" }, "1.1.1.1")).toEqual({ ok: false, errors: { email: HELP_WORDS.errEmail } });
    expect(await sendPopiaRequest(grocery.slug, { email: `${"a".repeat(250)}@x.test`, kind: "copy", note: "" }, "1.1.1.1")).toEqual({ ok: false, errors: { email: HELP_WORDS.errLong } });
    expect(await sendPopiaRequest(grocery.slug, { email: "a@b.test", kind: "all", note: "x".repeat(HELP_LIMITS.note + 1) }, "1.1.1.1")).toEqual({
      ok: false,
      errors: { kind: HELP_WORDS.errKind, note: HELP_WORDS.errLong },
    });
    expect(await sendPopiaRequest(clothes.slug, { email: "a@b.test", kind: "copy", note: "" }, "1.1.1.1")).toEqual({ ok: false, errors: { form: HELP_WORDS.errClosed } });
    expect(await sendPopiaRequest(held.slug, { email: "a@b.test", kind: "copy", note: "" }, "1.1.1.1")).toEqual({ ok: false, errors: { form: HELP_WORDS.errClosed } });
    expect(checkedEmail("a@b.test, c@d.test")).toBeNull();
    expect(checkedEmail(42)).toBeNull();
    expect(checkedEmail(" Shopper@Example.TEST ")).toBe("shopper@example.test");
    // Nothing that could add a header or a second address reaches Reply-To.
    expect(checkedEmail("a@b.test\r\nBcc: x@y.test")).toBeNull();
    expect(checkedEmail("Thandi Mokoena <t@x.test>")).toBeNull();
    for (const email of ["a@b.test\r\nBcc: x@y.test", "Thandi Mokoena <t@x.test>"]) {
      expect(await sendPopiaRequest(grocery.slug, { email, kind: "copy", note: "" }, "1.1.1.1")).toEqual({ ok: false, errors: { email: HELP_WORDS.errEmail } });
      expect(await sendContactMessage(grocery.slug, { name: "A", email, message: "m" }, "1.1.1.1")).toEqual({ ok: false, errors: { email: HELP_WORDS.errEmail } });
    }
  });

  it("saves it, emails the owner with Reply-To the shopper, and sends the shopper a copy", async () => {
    const at = new Date("2026-12-18T09:00:00Z");
    const one = await sendPopiaRequest(grocery.slug, { email: "Thandi@Example.test", kind: "copy", note: "My <b>old</b> address too" }, "2.2.2.2", at);
    expect(one.ok).toBe(true);
    const id = (one as { id: string }).id;
    const row = await prisma.storePopiaRequest.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ storeId: grocery.id, number: 1, email: "thandi@example.test", kind: "copy", note: "My <b>old</b> address too" });
    const mail = await prisma.emailOutbox.findMany({ where: { storeId: grocery.id, kind: { in: ["owner_data", "data_copy"] } }, orderBy: { kind: "desc" } });
    const owner = mail.find((m) => m.kind === "owner_data")!;
    expect(owner).toMatchObject({ to: ownerEmail, replyTo: "thandi@example.test", subject: "POPIA request POPIA-0001 from a shopper" });
    expect(owner.body).toContain(`thandi@example.test asked ${grocery.name} for a copy of the personal information it keeps about them, on 18 December.`);
    expect(owner.body).toContain("Request\nPOPIA-0001, a copy of my data");
    expect(owner.html).toContain("My &lt;b&gt;old&lt;/b&gt; address too");
    expect(owner.html).not.toContain("<b>old</b>");
    const copy = mail.find((m) => m.kind === "data_copy")!;
    expect(copy).toMatchObject({ to: "thandi@example.test", replyTo: "shop@example.test", subject: "Your POPIA request POPIA-0001" });
    // The next request in the same store gets the next number.
    const two = await sendPopiaRequest(grocery.slug, { email: "b@b.test", kind: "delete", note: "" }, "2.2.2.3", at);
    expect((await prisma.storePopiaRequest.findUniqueOrThrow({ where: { id: (two as { id: string }).id } })).number).toBe(2);

    // GR-data-sent: its own store, for an hour.
    await show(await StoreDataSentPage({ params: Promise.resolve({ store: grocery.slug, id }) }).catch(() => null));
    cleanup();
    expect(await sentRequest(grocery.id, id, new Date(at.getTime() + 60_000))).toEqual({ reference: "POPIA-0001", email: "thandi@example.test" });
    expect(await sentRequest(grocery.id, id, new Date(at.getTime() + SENT_PAGE_MS + 1))).toBeNull();
    expect(await sentRequest(clothes.id, id, at)).toBeNull();
    expect(await sentRequest(grocery.id, "../x", at)).toBeNull();
  });

  it("draws GR-data-sent for a fresh request", async () => {
    const res = await sendPopiaRequest(grocery.slug, { email: "c@c.test", kind: "fix", note: "" }, "2.2.2.4");
    const id = (res as { id: string }).id;
    await show(await StoreDataSentPage({ params: Promise.resolve({ store: grocery.slug, id }) }));
    expect(screen.getByText(/^Request POPIA-\d{4}$/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "We've got your request" })).toBeInTheDocument();
    expect(screen.getByText(HELP_WORDS.sentBody("c@c.test", grocery.name))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the home page/ })).toHaveAttribute("href", `/${grocery.slug}`);
    cleanup();
    expect(await errOf(StoreDataSentPage({ params: Promise.resolve({ store: grocery.slug, id: "a".repeat(25) }) }))).toContain("404");
  });

  it("drops a filled honeypot without sending, and rate-limits per visitor and store", async () => {
    const before = await prisma.storePopiaRequest.count({ where: { storeId: grocery.id } });
    expect(await sendPopiaRequest(grocery.slug, { email: "d@d.test", kind: "copy", note: "", company: "x" }, "3.3.3.3")).toEqual({ ok: true, id: "" });
    expect(await prisma.storePopiaRequest.count({ where: { storeId: grocery.id } })).toBe(before);
    process.env.RATE_LIMIT = "on";
    const t = Date.now();
    for (let i = 0; i < HELP_RATE.perIpStore.limit; i++) expect(helpAllowed("popia", "4.4.4.4", grocery.id, t)).toBe(true);
    expect(helpAllowed("popia", "4.4.4.4", grocery.id, t)).toBe(false);
    resetRateLimits();
    for (let i = 0; i < HELP_RATE.perIp.limit; i++) helpAllowed("popia", "5.5.5.5", `s${i}`, t);
    expect(helpAllowed("popia", "5.5.5.5", "other", t)).toBe(false);
    resetRateLimits();
    for (let i = 0; i < HELP_RATE.perStore.limit; i++) helpAllowed("popia", `6.6.${i}.1`, grocery.id, t);
    expect(helpAllowed("popia", "7.7.7.7", grocery.id, t)).toBe(false);
    resetRateLimits();
    for (let i = 0; i < HELP_RATE.perIpStore.limit; i++) helpAllowed("popia", "8.8.8.8", grocery.id);
    expect(await sendPopiaRequest(grocery.slug, { email: "e@e.test", kind: "copy", note: "" }, "8.8.8.8")).toEqual({ ok: false, errors: { form: HELP_WORDS.errTooMany } });
  });

  it("the form and its action: errors under the fields, then GR-data-sent", async () => {
    req.headers = new Headers({ "x-real-ip": "9.9.9.9" });
    expect(await dataAction(grocery.slug, { errors: {} }, form({ email: "x", kind: "copy" }))).toEqual({ errors: { email: HELP_WORDS.errEmail } });
    expect(await dataAction("../bad", { errors: {} }, form({}))).toEqual({ errors: { form: HELP_WORDS.errClosed } });
    expect(await errOf(dataAction(grocery.slug, { errors: {} }, form({ email: "f@f.test", kind: "copy" })))).toMatch(new RegExp(`/${grocery.slug}/data/sent/`));
    expect(await errOf(dataAction(grocery.slug, { errors: {} }, form({ email: "f@f.test", kind: "copy", company: "bot" })))).toContain(`/${grocery.slug}`);
    const action = vi.fn(async () => ({ errors: { email: HELP_WORDS.errEmail, kind: HELP_WORDS.errKind, note: HELP_WORDS.errLong, form: HELP_WORDS.errTooMany } }));
    await show(<DataForm action={action} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Send request/ }));
    });
    expect(await screen.findByText(HELP_WORDS.errEmail)).toBeInTheDocument();
    expect(screen.getByText(HELP_WORDS.errKind)).toBeInTheDocument();
    expect(screen.getByText(HELP_WORDS.errLong)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(HELP_WORDS.errTooMany);
  });
});

describe("GR-contact: the message reaches the owner", () => {
  it("checks the fields, sends a plain email with Reply-To the shopper, and says so", async () => {
    expect(await sendContactMessage(grocery.slug, { name: "", email: "x", message: "" }, "1.2.3.4")).toEqual({
      ok: false,
      errors: { name: HELP_WORDS.errName, email: HELP_WORDS.errEmail, message: HELP_WORDS.errMessage },
    });
    expect(
      await sendContactMessage(grocery.slug, { name: "n".repeat(81), email: `${"a".repeat(255)}@x.test`, message: "m".repeat(HELP_LIMITS.message + 1) }, "1.2.3.4"),
    ).toEqual({ ok: false, errors: { name: HELP_WORDS.errLong, email: HELP_WORDS.errLong, message: HELP_WORDS.errLong } });
    expect(await sendContactMessage(held.slug, { name: "a", email: "a@b.test", message: "m" }, "1.2.3.4")).toEqual({ ok: false, errors: { form: HELP_WORDS.errClosed } });
    expect(await sendContactMessage(grocery.slug, { name: "Sipho", email: "s@s.test", message: "Hi", company: "x" }, "1.2.3.4")).toEqual({ ok: true });
    expect(await sendContactMessage(grocery.slug, { name: "Sipho", email: "S@s.test", message: "Do you stock oat milk?" }, "1.2.3.4")).toEqual({ ok: true });
    const mail = await prisma.emailOutbox.findMany({ where: { storeId: grocery.id, kind: "store_contact" } });
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ to: ownerEmail, replyTo: "s@s.test", html: null });
    expect(mail[0].body).toContain("Do you stock oat milk?");
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < HELP_RATE.perIpStore.limit; i++) helpAllowed("contact", "1.2.3.5", grocery.id);
    expect(await sendContactMessage(grocery.slug, { name: "a", email: "a@b.test", message: "m" }, "1.2.3.5")).toEqual({ ok: false, errors: { form: HELP_WORDS.errTooMany } });
  });

  it("a double submit queues one email; the same words later queue another", async () => {
    const store = await makeStore("dedupe");
    const at = new Date("2026-12-18T09:00:00Z");
    const msg = { name: "Sipho", email: "s@s.test", message: "Same words" };
    expect(await sendContactMessage(store.slug, msg, "1.2.4.1", at)).toEqual({ ok: true });
    expect(await sendContactMessage(store.slug, { ...msg, email: "S@S.test" }, "1.2.4.1", new Date(at.getTime() + 1000))).toEqual({ ok: true });
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "store_contact" } })).toBe(1);
    await sendContactMessage(store.slug, { ...msg, message: "Other words" }, "1.2.4.1", at);
    await sendContactMessage(store.slug, msg, "1.2.4.1", new Date(at.getTime() + CONTACT_DEDUPE_MS));
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "store_contact" } })).toBe(3);
  });

  it("every try counts toward the limit, refused ones too", async () => {
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < HELP_RATE.perIpStore.limit; i++) {
      expect((await sendContactMessage(grocery.slug, { name: "", email: "x", message: "" }, "1.2.5.1")).ok).toBe(false);
    }
    expect(await sendContactMessage(grocery.slug, { name: "A", email: "a@b.test", message: "m" }, "1.2.5.1")).toEqual({ ok: false, errors: { form: HELP_WORDS.errTooMany } });
    resetRateLimits();
    for (let i = 0; i < HELP_RATE.perIpStore.limit; i++) await sendPopiaRequest(grocery.slug, { email: "x", kind: "copy", note: "" }, "1.2.5.2");
    expect(await sendPopiaRequest(grocery.slug, { email: "a@b.test", kind: "copy", note: "" }, "1.2.5.2")).toEqual({ ok: false, errors: { form: HELP_WORDS.errTooMany } });
  });

  it("the form and its action", async () => {
    expect(await contactAction("../bad", { errors: {} }, form({}))).toEqual({ errors: { form: HELP_WORDS.errClosed } });
    expect(await contactAction(grocery.slug, { errors: {} }, form({ name: "", email: "a@b.test", message: "m" }))).toEqual({ errors: { name: HELP_WORDS.errName } });
    expect(await contactAction(grocery.slug, { errors: {} }, form({ name: "A", email: "a@b.test", message: "m" }))).toEqual({ errors: {}, sent: true });
    let answer: { errors: Record<string, string>; sent?: boolean } = { errors: { name: HELP_WORDS.errName, email: HELP_WORDS.errEmail, message: HELP_WORDS.errMessage, form: HELP_WORDS.errTooMany } };
    const action = vi.fn(async () => answer);
    await show(<ContactForm action={action} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    });
    expect(await screen.findByText(HELP_WORDS.errName)).toBeInTheDocument();
    expect(screen.getByText(HELP_WORDS.errMessage)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(HELP_WORDS.errTooMany);
    answer = { errors: {}, sent: true };
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    });
    expect(await screen.findByRole("status")).toHaveTextContent(HELP_WORDS.contactSent);
  });
});

describe("the store's hold and reopening, with their emails", () => {
  it("EM-store-onhold, EM-store-ended, EM-store-reopened, EM-owner-data and EM-data-copy read as drawn", () => {
    const site = "https://kgosi.shop";
    const onhold = storeOnHoldEmail({ name: "Amahle Dube", storeName: "Kgosi demo: Streetwear", slug: "s", plan: "middle", amountCents: 103500, heldAt: new Date("2027-02-09T08:00:00Z") }, site);
    expect(onhold.subject).toBe("Kgosi demo: Streetwear is on hold");
    expect(onhold.text).toContain("Your store is on hold, Amahle.");
    expect(onhold.text).toContain("PayFast still couldn’t take R1,035 for your Middle plan, so Kgosi demo: Streetwear stopped taking orders on 9 February. Shoppers see a page that says the store is closed for now.");
    expect(onhold.text).toContain("Pay now on PayFast");
    const ended = storeEndedEmail({ name: "Amahle", storeName: "Kgosi demo: Streetwear", slug: "s", plan: "middle", endedAt: new Date("2027-01-30T08:00:00Z") }, site);
    expect(ended.subject).toBe("Your Kgosi plan has ended");
    expect(ended.text).toContain("You cancelled your Middle plan, so Kgosi demo: Streetwear stopped taking orders on 30 January, at the end of the month you paid for. No more money is taken.");
    expect(ended.text).toContain("Want your data removed instead? Ask Kgosi to delete it from your dashboard.");
    const reopened = storeReopenedEmail({ name: "Amahle", storeName: "Kgosi demo: Streetwear", slug: "s", plan: "middle", amountCents: 103500, paidAt: new Date("2027-02-10T08:00:00Z") }, site);
    expect(reopened.subject).toBe("Kgosi demo: Streetwear is open again");
    expect(reopened.text).toContain("PayFast took R1,035 for your Middle plan on 10 February, so Kgosi demo: Streetwear takes orders again. Your invoice and receipt come in their own email.");
    expect(reopened.html).toContain(`${site}/dashboard/s`);
    const owner = ownerDataEmail({ storeName: "Kgosi demo: Grocery", reference: "POPIA-0417", email: "you@email.com", asked: POPIA_KINDS[0].asked, line: POPIA_KINDS[0].line, note: "", at: new Date("2026-12-18T08:00:00Z") }, site);
    expect(owner.subject).toBe("POPIA request POPIA-0417 from a shopper");
    expect(owner.text).toContain("you@email.com asked Kgosi demo: Grocery for a copy of the personal information it keeps about them, on 18 December.");
    expect(owner.text).toContain("Check that the request is theirs before you share or delete anything. Reply to this email and your answer goes to the shopper.");
    const copy = dataCopyEmail({ storeName: "Kgosi demo: Grocery", reference: "POPIA-0417", asked: POPIA_KINDS[0].asked, at: new Date("2026-12-18T08:00:00Z") }, site);
    expect(copy.subject).toBe("Your POPIA request POPIA-0417");
    expect(copy.text).toContain("We’ve got your request.");
    expect(copy.text).toContain("You asked Kgosi demo: Grocery for a copy of the personal information it keeps about you, on 18 December.");
    expect(copy.text).toContain("You get this email because you sent a POPIA request to Kgosi demo: Grocery. Store runs on Kgosi.");
    expect(dayMonthSast(new Date("2026-12-31T23:00:00Z"))).toBe("1 January");
  });

  it("a cancelled plan goes on hold after its paid month, is never deleted, and EM-store-ended goes once", async () => {
    const store = await makeStore("ended", {}, { status: "cancelled", complimentary: false, cancelledAt: ago(20), trialEndsAt: ago(50), paidUntil: ago(1) });
    expect(await holdEndedPlans(store.id)).toBe(1);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({ status: "on_hold", holdReason: "plan_ended" });
    const mail = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: "store_ended" } });
    expect(mail).toHaveLength(1);
    expect(mail[0].to).toBe(ownerEmail);
    expect(await holdEndedPlans(store.id)).toBe(0);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "store_ended" } })).toBe(1);
    // A free-trial cancel: on hold too, but its own cancel email already said so.
    const trial = await makeStore("ended-trial", {}, { status: "cancelled", complimentary: false, cancelledAt: ago(5), trialEndsAt: ago(1), paidUntil: null });
    expect(await holdEndedPlans(trial.id)).toBe(1);
    expect(await prisma.emailOutbox.count({ where: { storeId: trial.id, kind: "store_ended" } })).toBe(0);
  });

  it("an unpaid charge puts the store on hold with EM-store-onhold; paying opens it with EM-store-reopened", async () => {
    const store = await makeStore("unpaid", {}, { status: "active", complimentary: false, trialEndsAt: ago(60), paidUntil: ago(PLAN_FAIL_HOLD_DAYS + 2), chargeFailedAt: ago(PLAN_FAIL_HOLD_DAYS + 1) });
    expect(await holdUnpaidPlans(store.id)).toBe(1);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "store_onhold" } })).toBe(1);
    await chargeSucceeded(store.id);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("open");
    const reopened = await prisma.emailOutbox.findMany({ where: { storeId: store.id, kind: "store_reopened" } });
    expect(reopened).toHaveLength(1);
    expect(reopened[0].body).toContain("takes orders again");
  });

  it("holding an unpaid store twice sends EM-store-onhold once", async () => {
    const store = await makeStore("twice", {}, { status: "active", complimentary: false, trialEndsAt: ago(60), paidUntil: ago(PLAN_FAIL_HOLD_DAYS + 2), chargeFailedAt: ago(PLAN_FAIL_HOLD_DAYS + 1) });
    expect(await holdUnpaidPlans(store.id)).toBe(1);
    expect(await holdUnpaidPlans(store.id)).toBe(0);
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "store_onhold" } })).toBe(1);
  });

  it("a cancelled store whose paid month hasn't ended stays open", async () => {
    const paidUntil = new Date(Date.now() + 5 * 86_400_000);
    const store = await makeStore("still-paid", {}, { status: "cancelled", complimentary: false, cancelledAt: ago(3), trialEndsAt: ago(50), paidUntil });
    expect(await holdEndedPlans(store.id)).toBe(0);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("open");
    expect(await prisma.emailOutbox.count({ where: { storeId: store.id, kind: "store_ended" } })).toBe(0);
    // Its own layout draws the store, not GR-onhold.
    await show(await StoreLayout({ children: <p>store page</p>, ...p(store.slug) }));
    expect(screen.getByText("store page")).toBeInTheDocument();
  });

  it("a lost email never undoes the hold", async () => {
    const store = await makeStore("lost", {}, { status: "active", complimentary: false, trialEndsAt: ago(60), paidUntil: ago(PLAN_FAIL_HOLD_DAYS + 2), chargeFailedAt: ago(PLAN_FAIL_HOLD_DAYS + 1) });
    const spy = vi.spyOn(prisma.emailOutbox, "createMany").mockRejectedValueOnce(new Error("down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await holdUnpaidPlans(store.id)).toBe(1);
      expect((await prisma.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("on_hold");
      expect(err).toHaveBeenCalledWith("billing: couldn't queue the store on hold email");
    } finally {
      spy.mockRestore();
      err.mockRestore();
    }
  });
});
