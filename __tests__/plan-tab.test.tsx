// Build plan step 2: the owner's Plan tab pieces (designs FP-billing,
// FP-empty, FP-loading, FP-error, FP-sent and their phone versions), checked
// value by value against the designs, and the drawer's keyboard behaviour.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { PlanDrawer, DocLink } from "@/app/dashboard/[slug]/settings/plan/PlanDrawer";
import {
  PageHead,
  PaymentsEmpty,
  PaymentsError,
  PaymentsList,
  PaymentsLoading,
  PlanCard,
  docBtn,
  quietBtn,
} from "@/app/dashboard/[slug]/settings/plan/ui";
import { Toast } from "@/app/dashboard/[slug]/settings/plan/Toast";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import {
  billingHref,
  changePlanHref,
  dayMonth,
  drawerText,
  parseDocParam,
  paymentRows,
  planSummary,
  planTabShows,
  settingsTabs,
  type PlanSub,
} from "@/lib/dashboard/plan-tab";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { KGOSI_FRAME_COLOURS } from "@/lib/platform/frame-colours";
import type { PlanDocContext } from "@/lib/plan-documents";

afterEach(() => {
  cleanup();
  push.mockReset();
});

const TRIAL: PlanSub = {
  plan: "middle",
  status: "trialing",
  amountCents: 103500,
  trialEndsAt: new Date("2026-12-30T22:00:00Z"), // first payment 31 Dec
  createdAt: new Date("2026-12-16T09:00:00Z"),
  paidUntil: null,
  cardAddedAt: new Date("2026-12-16T09:05:00Z"),
  complimentary: false,
};
const ACTIVE: PlanSub = { ...TRIAL, status: "active", paidUntil: new Date("2026-12-31T22:00:00Z") };

const ROWS = paymentRows([
  { number: 42, plan: "middle", amountCents: 103500, periodStart: new Date("2026-11-30T22:00:00Z"), paidAt: new Date("2026-12-01T04:00:00Z") },
  { number: 31, plan: "middle", amountCents: 103500, periodStart: new Date("2026-10-31T22:00:00Z"), paidAt: new Date("2026-11-01T04:00:00Z") },
]);
const FakeLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} style={docBtn}>
    {children}
  </a>
);

describe("what the Plan tab shows", () => {
  it("has a screen for a free trial with its card and for a plan being paid, and no other", () => {
    expect(planTabShows(TRIAL)).toBe(true);
    expect(planTabShows(ACTIVE)).toBe(true);
    expect(planTabShows(null)).toBe(false);
    expect(planTabShows({ ...TRIAL, cardAddedAt: null })).toBe(false);
    expect(planTabShows({ ...TRIAL, status: "pending_card", cardAddedAt: null })).toBe(false);
    expect(planTabShows({ ...ACTIVE, status: "cancelled" })).toBe(false);
    expect(planTabShows({ ...ACTIVE, complimentary: true })).toBe(false);
    expect(changePlanHref("streetwear")).toBe("/dashboard/streetwear/settings/plan/change");
    expect(billingHref("streetwear")).toBe("/dashboard/streetwear/billing");
  });

  it("fills the free trial card as FP-empty does", () => {
    expect(planSummary(TRIAL)).toEqual({
      heading: "Free trial",
      trial: true,
      rows: [
        { label: "Plan after the trial", value: "Middle, R1,035 a month" },
        { label: "Trial ends", value: "30 December" },
        { label: "First payment", value: "31 December" },
        { label: "Card", value: "Kept by PayFast" },
      ],
    });
    expect(dayMonth(new Date("2026-12-30T22:00:00Z"))).toBe("31 December");
  });

  it("fills the plan card as FP-billing does", () => {
    expect(planSummary(ACTIVE)).toEqual({
      heading: "Middle plan",
      trial: false,
      rows: [
        { label: "Amount", value: "R1,035 a month", mono: true },
        { label: "Next payment", value: "1 January 2027" },
        { label: "Card", value: "Kept by PayFast" },
      ],
    });
  });

  it("fills a paying plan with no payment yet as FP-paying-empty does", () => {
    expect(planSummary({ ...ACTIVE, paidUntil: null })).toEqual({
      heading: "Middle plan",
      trial: false,
      rows: [
        { label: "Amount", value: "R1,035 a month" },
        { label: "First payment", value: "31 December, waiting for PayFast to confirm" },
        { label: "Card", value: "Kept by PayFast" },
      ],
    });
  });

  it("writes each payment as the table does", () => {
    expect(ROWS[0]).toEqual({ number: 42, date: "01 Dec 2026", what: "Middle plan, December", amount: "R1,035", invoice: "KGB-0042", receipt: "KGR-0042" });
  });

  it("opens only a document written as the documents write it", () => {
    expect(parseDocParam("KGB-0042")).toEqual({ kind: "invoice", number: 42 });
    expect(parseDocParam("KGR-12345")).toEqual({ kind: "receipt", number: 12345 });
    for (const bad of ["KGB-00042", "KGB-42", "kgb-0042", "KGX-0042", "KGB-0042.pdf", "", undefined]) expect(parseDocParam(bad), String(bad)).toBeNull();
    expect(parseDocParam(["KGB-0042", "KGR-0042"])).toBeNull();
  });

  it("heads the drawer as the design does", () => {
    const ctx: PlanDocContext = {
      payment: { number: 42, plan: "middle", amountCents: 103500, periodStart: new Date("2026-11-30T22:00:00Z"), periodEnd: new Date("2026-12-31T22:00:00Z"), paidAt: new Date("2026-12-01T04:00:00Z"), refundDue: false },
      store: { name: "Kgosi demo: Streetwear", slug: "streetwear" },
      ownerName: "Amahle",
      next: null,
    };
    expect(drawerText("streetwear", { kind: "invoice", number: 42 }, ctx.payment, ctx.ownerName)).toEqual({
      title: "KGB-0042 · Middle plan, December",
      subtitle: "From Kgosi to Amahle · 01 Dec 2026",
      pdfHref: "/dashboard/streetwear/plan/KGB-0042.pdf",
    });
    expect(drawerText("streetwear", { kind: "receipt", number: 42 }, ctx.payment, "Amahle").pdfHref).toBe("/dashboard/streetwear/plan/KGR-0042.pdf");
  });
});

describe("the store's frame until each section's screen is built", () => {
  const store = { slug: "streetwear", name: "Kgosi demo: Streetwear", isDemo: false, colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4", colorPrimaryHover: null };

  it("links to today's pages where there are some, and leaves out the rest", () => {
    const f = storeFrame(store, { name: "Amahle", role: ownerRole("middle") }, "/dashboard/streetwear/settings", "Settings", { role: "owner" });
    expect(f.nav.map((l) => [l.label, l.href])).toEqual([
      ["Overview", "/dashboard/streetwear"],
      ["Products", "/dashboard/streetwear/products"],
      ["Orders", "/dashboard/streetwear/orders"],
      ["Customers", "/dashboard/streetwear/customers"],
      ["Settings", "/dashboard/streetwear/settings"],
    ]);
    expect(f.shortcuts.map((l) => [l.label, l.href])).toEqual([
      ["View store", "/streetwear"],
      ["Share store", "/dashboard/streetwear/share"],
    ]);
    expect(f.phoneNav.map((l) => [l.label, l.href, l.icon])).toEqual([
      ["Overview", "/dashboard/streetwear", "dashboard"],
      ["Products", "/dashboard/streetwear/products", "inventory_2"],
      ["Orders", "/dashboard/streetwear/orders", "receipt_long"],
      ["More", "/dashboard/streetwear/more", "menu"],
    ]);
    // Step 3 (TH-overview-search, TH-overview-alerts): the search box and bell are built.
    expect(f.search?.action).toBe("/dashboard/streetwear/search");
    expect(f.alerts).toEqual({ href: "/dashboard/streetwear/alerts", count: 0, current: undefined });
    expect(f.colours).toEqual(KGOSI_FRAME_COLOURS);
    expect(f.person).toEqual({ name: "Amahle", role: "Store owner · Middle plan" });
    expect(f.sampleData).toBe(false);
    expect(storeFrame({ ...store, isDemo: true }, f.person, "/x", "Settings").sampleData).toBe(true);
    expect(ownerRole(null)).toBe("Store owner");
  });

  it("shows the Settings tabs today's settings page covers, the Plan tab current", () => {
    const tabs = settingsTabs("streetwear");
    expect(tabs).toEqual([
      { label: "Store details", href: "/dashboard/streetwear/settings/details" },
      { label: "Look", href: "/dashboard/streetwear/settings/look" },
      { label: "Payments", href: "/dashboard/streetwear/settings/payments" },
      { label: "Delivery", href: "/dashboard/streetwear/settings/delivery" },
      { label: "Plan", href: "/dashboard/streetwear/settings/plan" },
      { label: "Security", href: "/dashboard/streetwear/settings/security" },
    ]);
    render(<SettingsTabs tabs={tabs} current="Plan" />);
    const nav = screen.getByRole("navigation", { name: "Settings" });
    expect(nav.getAttribute("style")).toBe("display: flex; gap: 4px; overflow-x: auto; border-bottom: 1px solid rgb(221, 210, 190);");
    const plan = within(nav).getByRole("link", { name: "Plan" });
    expect(plan.getAttribute("aria-current")).toBe("page");
    expect(plan.style.color).toBe("var(--frame-primary)");
    expect(plan.style.borderBottom).toBe("2px solid var(--frame-primary)");
    expect(plan.style.fontWeight).toBe("600");
    const look = within(nav).getByRole("link", { name: "Look" });
    expect(look.getAttribute("aria-current")).toBeNull();
    expect(look.getAttribute("style")).toBe(
      "flex-shrink: 0; padding: 12px 14px; min-height: 44px; box-sizing: border-box; font-size: 14px; text-decoration: none; color: rgb(58, 71, 64); border-bottom: 2px solid transparent; font-weight: 400;",
    );
  });
});

describe("the Plan tab's parts, value by value", () => {
  it("heads the page: the kicker in the frame's colour and the 'Plan' title", () => {
    const { container } = render(<PageHead title="Plan" />);
    const kicker = screen.getByText("Settings");
    expect(kicker.style.color).toBe("var(--frame-primary)");
    expect(kicker.style.fontSize).toBe("11px");
    expect(screen.getByRole("heading", { level: 1, name: "Plan" })).toBeTruthy();
    // The empty line under the title and the empty actions keep the design's spacing.
    expect(container.querySelector("p")?.textContent).toBe("");
  });

  it("draws the plan card as FP-billing: values, the money in mono and Change plan", () => {
    render(<PlanCard summary={planSummary(ACTIVE)} changeHref="/dashboard/streetwear/billing" />);
    expect(screen.getByRole("heading", { level: 2, name: "Middle plan" }).getAttribute("style")).toBe(
      "margin: 0px; font: 400 26px/1.1 var(--font-display); color: rgb(30, 42, 36);",
    );
    expect(screen.getByText("R1,035 a month").style.fontFamily).toBe("var(--font-mono)");
    expect(screen.getByText("1 January 2027").tagName).toBe("DD");
    const change = screen.getByRole("link", { name: "Change plan" });
    expect(change.getAttribute("href")).toBe("/dashboard/streetwear/billing");
    expect(change.style.border).toBe("1px solid rgb(203, 188, 158)");
    expect(change.style.minHeight).toBe("44px");
    const dl = screen.getByText("Amount").parentElement!;
    expect(dl.getAttribute("style")).toBe("margin: 0px; display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; font-size: 14px;");
  });

  it("lists the payments as a table and, on a phone, as cards, each with Invoice and Receipt", () => {
    const docFor = (row: (typeof ROWS)[number], kind: "invoice" | "receipt") => ({
      href: `/p?doc=${row[kind]}`,
      kind,
      title: `${row[kind]} · ${row.what}`,
      subtitle: "From Kgosi to Amahle",
      pdfHref: `/pdf/${row[kind]}.pdf`,
      email: async () => {},
    });
    const { container } = render(<PaymentsList rows={ROWS} docFor={docFor} Link={FakeLink} />);
    expect(screen.getByText(/Every plan payment, with its invoice and receipt\. You keep 100% of your sales/)).toBeTruthy();
    const heads = [...container.querySelectorAll("th")].map((th) => th.textContent);
    expect(heads).toEqual(["Date", "What", "Amount", "Status", "Invoice and receipt"]);
    const firstRow = container.querySelector("tbody tr")!;
    expect([...firstRow.querySelectorAll("td")].slice(0, 3).map((td) => td.textContent)).toEqual(["01 Dec 2026", "Middle plan, December", "R1,035"]);
    const paid = within(firstRow as HTMLElement).getByText("Paid");
    expect(paid.style.background).toBe("var(--frame-primary)");
    expect(paid.style.color).toBe("var(--frame-text)");
    expect(within(firstRow as HTMLElement).getByRole("link", { name: "Invoice" }).getAttribute("href")).toBe("/p?doc=KGB-0042");
    expect(within(firstRow as HTMLElement).getByRole("link", { name: "Receipt" }).getAttribute("href")).toBe("/p?doc=KGR-0042");
    // The phone's cards: one per payment, with the same buttons.
    const cards = container.querySelectorAll("li");
    expect(cards).toHaveLength(2);
    expect(cards[1].textContent).toContain("Middle plan, November");
    expect(cards[1].getAttribute("style")).toBe(
      "background: rgb(243, 238, 228); border: 1px solid rgb(221, 210, 190); border-radius: 2px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px;",
    );
    expect(docBtn).toMatchObject({ background: "#F3EEE4", border: "1px solid #CBBC9E", minHeight: 44, padding: "0 16px", gap: 8 });
  });

  it("says PayFast hasn't confirmed the first payment yet (FP-paying-empty)", () => {
    const { container } = render(<PaymentsEmpty firstPayment="31 December" waiting />);
    expect(container.textContent).toContain("PayFast hasn’t confirmed your first payment yet. Once it does, its invoice and receipt show here and come to your email.");
    expect(container.textContent).not.toContain("free trial");
    expect(screen.getByRole("heading", { name: "No payments yet" })).toBeTruthy();
  });

  it("says nothing was charged during the free trial (FP-empty), with no line under the heading", () => {
    const { container } = render(<PaymentsEmpty firstPayment="31 December" />);
    expect(container.textContent).toContain(
      "Nothing has been charged during your free trial. After your first payment on 31 December, its invoice and receipt show here and come to your email.",
    );
    expect(screen.getByRole("heading", { name: "No payments yet" })).toBeTruthy();
    expect(screen.queryByText(/Every plan payment/)).toBeNull();
    const icon = container.querySelector("section span[aria-hidden='true']") as HTMLElement;
    expect(icon.textContent).toBe("receipt_long");
    expect(icon.style.fontSize).toBe("48px");
    expect(icon.style.color).toBe("rgb(168, 135, 74)");
  });

  it("shows three loading rows (FP-loading) and the error with Try again (FP-error)", () => {
    const loading = render(<PaymentsLoading />);
    const status = screen.getByRole("status", { name: "Loading your payments" });
    expect(status.textContent).toContain("Loading your payments…");
    expect(status.querySelectorAll(":scope > div")).toHaveLength(3);
    loading.unmount();
    render(<PaymentsError retryHref="/dashboard/streetwear/settings/plan" />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Your payments didn't load");
    expect(alert.textContent).toContain("Kgosi couldn't reach PayFast just now. Your plan is fine. Try again in a minute.");
    expect(alert.style.background).toBe("rgb(140, 47, 35)");
    expect(within(alert).getByRole("link", { name: "Try again" }).getAttribute("href")).toBe("/dashboard/streetwear/settings/plan");
  });

  it("shows the note at the bottom after Email it to me (FP-sent), and puts its words in again so it is announced", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    render(<Toast>Sent to your email</Toast>);
    const toast = screen.getByRole("status");
    // Once running, the words leave for a frame and come back.
    expect(toast.textContent).toBe("check_circle");
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    vi.useRealTimers();
    expect(toast.textContent).toBe("check_circleSent to your email");
    expect(toast.style.bottom).toBe("88px");
    expect(toast.style.background).toBe("rgb(30, 42, 36)");
    expect((toast.firstChild as HTMLElement).style.color).toBe("var(--frame-accent)");
  });
});

describe("the drawer", () => {
  const props = {
    kind: "invoice" as const,
    title: "KGB-0042 · Middle plan, December",
    subtitle: "From Kgosi to Amahle · 01 Dec 2026",
    closeHref: "/dashboard/streetwear/settings/plan",
    pdfHref: "/dashboard/streetwear/plan/KGB-0042.pdf",
    email: async () => {},
  };

  it("shows the document with its heading, close, Download PDF and Email it to me", () => {
    render(
      <PlanDrawer {...props}>
        <article aria-label="Invoice KGB-0042">document</article>
      </PlanDrawer>,
    );
    const dialog = screen.getByRole("dialog", { name: "Invoice: KGB-0042 · Middle plan, December" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(within(dialog).getByText("From Kgosi to Amahle · 01 Dec 2026")).toBeTruthy();
    expect(within(dialog).getByRole("article", { name: "Invoice KGB-0042" })).toBeTruthy();
    const close = within(dialog).getByRole("link", { name: "Close" });
    expect(close.getAttribute("href")).toBe(props.closeHref);
    expect(document.activeElement).toBe(close);
    const pdf = within(dialog).getByRole("link", { name: /Download PDF/ });
    expect(pdf.getAttribute("href")).toBe(props.pdfHref);
    expect(pdf.hasAttribute("download")).toBe(true);
    const email = within(dialog).getByRole("button", { name: /Email it to me/ });
    expect(email.getAttribute("style")).toMatch(/background: (transparent|none)/);
    expect(email.style.border).toBe("1px solid rgb(203, 188, 158)");
    expect(quietBtn).toMatchObject({ minHeight: 44, padding: "0 16px", borderRadius: 2 });
  });

  it("closes from its button or the dark page without reloading, and gives focus back to the button that opened it", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const view = render(
      <PlanDrawer {...props}>
        <p>document</p>
      </PlanDrawer>,
    );
    const close = screen.getByRole("link", { name: "Close" });
    expect(document.activeElement).toBe(close);
    fireEvent.click(close);
    expect(push).toHaveBeenLastCalledWith(props.closeHref, { scroll: false });
    const backdrop = view.container.querySelector('a[aria-hidden="true"]')!;
    fireEvent.click(backdrop);
    expect(push).toHaveBeenCalledTimes(2);
    // A click meant for a new tab is left to the browser.
    fireEvent.click(close, { metaKey: true });
    expect(push).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("closes with Escape and keeps Tab inside", () => {
    render(
      <PlanDrawer {...props}>
        <p>document</p>
      </PlanDrawer>,
    );
    const dialog = screen.getByRole("dialog");
    const close = within(dialog).getByRole("link", { name: "Close" });
    const email = within(dialog).getByRole("button", { name: /Email it to me/ });
    email.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(close);
    close.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(email);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(push).toHaveBeenCalledWith(props.closeHref, { scroll: false });
  });

  it("shows 'Loading the receipt…' while a document is on its way", () => {
    render(<PlanDrawer {...props} kind="receipt" title="KGR-0042 · Middle plan, December" pdfHref="/dashboard/streetwear/plan/KGR-0042.pdf" />);
    expect(screen.getByRole("status").textContent).toBe("Loading the receipt…");
    // The heading and both buttons are there at once, as in the design.
    expect(screen.getByText("From Kgosi to Amahle · 01 Dec 2026")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Download PDF/ }).getAttribute("href")).toBe("/dashboard/streetwear/plan/KGR-0042.pdf");
    expect(screen.getByRole("button", { name: /Email it to me/ })).toBeTruthy();
  });

  it("opens from an Invoice button at once, and goes to the document's address", () => {
    let resolve: () => void = () => {};
    push.mockImplementation(() => new Promise<void>((r) => (resolve = r)));
    render(
      <DocLink {...props} href="/dashboard/streetwear/settings/plan?doc=KGB-0042">
        Invoice
      </DocLink>,
    );
    const link = screen.getByRole("link", { name: "Invoice" });
    expect(link.getAttribute("href")).toBe("/dashboard/streetwear/settings/plan?doc=KGB-0042");
    act(() => {
      fireEvent.click(link);
    });
    expect(push).toHaveBeenCalledWith("/dashboard/streetwear/settings/plan?doc=KGB-0042", { scroll: false });
    resolve();
  });

  it("leaves a click with a modifier key to the browser (a new tab)", () => {
    render(
      <DocLink {...props} href="/x?doc=KGB-0042">
        Invoice
      </DocLink>,
    );
    fireEvent.click(screen.getByRole("link", { name: "Invoice" }), { ctrlKey: true });
    expect(push).not.toHaveBeenCalled();
  });
});

describe("the phone and computer layouts (PlanTab.module.css)", () => {
  const css = readFileSync(path.join(process.cwd(), "app/dashboard/[slug]/settings/plan/PlanTab.module.css"), "utf8");
  const [phone, computer] = css.split("@media (min-width: 800px)");
  const rule = (src: string, sel: string) => (src.match(new RegExp(`${sel.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();

  it("uses the phone design below 800px", () => {
    expect(rule(phone, ".title")).toBe("margin: 0; font: 400 36px/1.05 var(--font-display); color: #1E2A24;");
    expect(rule(phone, ".headText")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(phone, ".table")).toBe("display: none;");
    expect(rule(phone, ".drawerHead")).toContain("padding: 14px 16px;");
    expect(rule(phone, ".drawerTitle")).toBe("font: 400 24px/1.1 var(--font-display); color: #1E2A24;");
    expect(rule(phone, ".drawerDoc")).toBe("padding: 12px;");
    expect(rule(phone, ".drawer")).toContain("inset: 0;");
    expect(rule(phone, ".drawerFoot")).toBe("padding: 12px 16px; border-top: 1px solid #DDD2BE; display: flex; flex-wrap: wrap; gap: 8px; background: #F3EEE4;");
  });

  it("uses the computer design from 800px", () => {
    expect(rule(computer, ".title")).toBe("font: 400 48px/1 var(--font-display);");
    expect(rule(computer, ".headText")).toBe("gap: 8px; flex: 1 1 360px;");
    expect(rule(computer, ".headLine")).toBe("display: block; margin: 0; font-size: 15px; line-height: 1.5; color: #3A4740;");
    expect(rule(computer, ".cards")).toBe("display: none;");
    expect(rule(computer, ".drawer")).toBe("top: 0; right: 0; bottom: 0; left: auto; width: 640px; max-width: 100%;");
    expect(rule(computer, ".drawerHead")).toBe("padding: 20px 24px;");
    expect(rule(computer, ".drawerTitle")).toBe("font: 400 28px/1.1 var(--font-display);");
    expect(rule(computer, ".drawerDoc")).toBe("padding: 24px;");
    expect(rule(computer, ".drawerFoot")).toBe("padding: 16px 24px;");
  });

  it("draws the table as the design's .t", () => {
    expect(rule(css, ".t thead th")).toBe(
      "font: 500 11px var(--font-mono); letter-spacing: 0.12em; text-transform: uppercase; text-align: left; color: #3A4740; background: #E5DCCB; padding: 12px 16px; border-bottom: 1px solid #CBBC9E;",
    );
    expect(rule(css, ".t td")).toBe("padding: 14px 16px; border-bottom: 1px solid #DDD2BE; vertical-align: middle;");
  });
});

describe("the document inside the drawer", () => {
  it("follows the dashboard's 800px switch, not the PDF page's 720px", async () => {
    const css = readFileSync(path.join(process.cwd(), "components/documents/DocumentPage.module.css"), "utf8");
    const block = css.slice(css.indexOf("@media (min-width: 720px) and (max-width: 799px)"));
    expect(block).toContain(".at800.page { padding: 20px; gap: 18px; }");
    expect(block).toContain(".at800 .title { font-size: 32px; }");
    expect(block).toContain(".at800 .parties { grid-template-columns: 1fr; }");
    expect(block).toContain(".at800 .facts { gap: 16px; }");
    const { DocumentPage } = await import("@/components/documents/DocumentPage");
    const spec = {
      brand: { kind: "kgosi" as const },
      title: "Invoice",
      number: "KGB-0042",
      parties: [
        { label: "From", name: "Kgosi", detail: "kgosi.shop" },
        { label: "To", name: "Amahle", detail: "x" },
      ] as [{ label: string; name: string; detail: string }, { label: string; name: string; detail: string }],
      facts: [{ label: "Invoice", value: "KGB-0042" }],
      lines: [{ label: "Middle plan, December 2026", amount: "R1,035" }],
      total: { label: "Total", amount: "R1,035" },
      stamp: "Paid in full on 01 Dec 2026",
      note: "n",
    };
    const drawer = render(<DocumentPage doc={spec} labels="kick" />);
    expect(drawer.container.querySelector("article")!.className).toMatch(/at800/);
    expect((screen.getByText("From") as HTMLElement).style.textTransform).toBe("uppercase");
    drawer.unmount();
    render(<DocumentPage doc={spec} />);
    expect(screen.getByRole("article").className).not.toMatch(/at800/);
    expect((screen.getByText("From") as HTMLElement).style.textTransform).toBe("");
  });
});
