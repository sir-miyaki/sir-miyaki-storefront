// Build plan step 1, the shared frame of the owner dashboard and the Kgosi CRM
// (designs OO-first, OS-details, FD-saved, TH-overview, CO-overview and their
// phone versions): every part, the colours and the values copied from them.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { AppFrame, FRAME_FIXED, type AppFrameProps } from "@/components/platform/AppFrame";
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import { KGOSI_FRAME_COLOURS, frameColours } from "@/lib/platform/frame-colours";
import { ICON_NAMES } from "@/app/fonts";

afterEach(cleanup);

const store: AppFrameProps = {
  colours: KGOSI_FRAME_COLOURS,
  kicker: "Your store",
  name: "Kgosi demo: Streetwear",
  navLabel: "Store",
  nav: [
    { href: "/dashboard/streetwear", label: "Overview", icon: "dashboard" },
    { href: "/dashboard/streetwear/products", label: "Products", icon: "inventory_2" },
    { href: "/dashboard/streetwear/orders", label: "Orders", icon: "receipt_long" },
    { href: "/dashboard/streetwear/customers", label: "Customers", icon: "group" },
    { href: "/dashboard/streetwear/settings", label: "Settings", icon: "settings" },
  ],
  shortcuts: [
    { href: "/streetwear", label: "View store", icon: "open_in_new" },
    { href: "/dashboard/streetwear/share", label: "Share store", icon: "share" },
  ],
  phoneNav: [
    { href: "/dashboard/streetwear", label: "Overview", icon: "dashboard" },
    { href: "/dashboard/streetwear/products", label: "Products", icon: "inventory_2" },
    { href: "/dashboard/streetwear/orders", label: "Orders", icon: "receipt_long" },
    { href: "/dashboard/streetwear/more", label: "More", icon: "menu" },
  ],
  current: "/dashboard/streetwear",
  person: { name: "Amahle", role: "Store owner · Middle plan" },
  title: "Overview",
  search: { action: "/dashboard/streetwear/search", label: "Search products, orders and customers" },
  alerts: { href: "/dashboard/streetwear/alerts", count: 3 },
  sampleData: true,
  children: <h1>Overview</h1>,
};

const crm: AppFrameProps = {
  ...store,
  kicker: "Kgosi CRM",
  name: "Stores and plans",
  navLabel: "CRM",
  nav: [
    { href: "/crm", label: "Overview", icon: "dashboard" },
    { href: "/crm/stores", label: "Stores", icon: "storefront" },
    { href: "/crm/payments", label: "Payments", icon: "payments" },
    { href: "/crm/emails", label: "Emails", icon: "mail" },
    { href: "/crm/support", label: "Support", icon: "support_agent" },
    { href: "/crm/users", label: "Users", icon: "group" },
    { href: "/crm/audit", label: "Audit log", icon: "history" },
  ],
  shortcuts: [
    { href: "/crm/stores/new", label: "New store", icon: "add_business" },
    { href: "/", label: "Kgosi site", icon: "open_in_new" },
  ],
  phoneNav: [
    { href: "/crm", label: "Overview", icon: "dashboard" },
    { href: "/crm/stores", label: "Stores", icon: "storefront" },
    { href: "/crm/payments", label: "Payments", icon: "payments" },
    { href: "/crm/more", label: "More", icon: "menu" },
  ],
  current: "/crm",
  person: { name: "Tshepo", role: "Kgosi admin" },
  search: { action: "/crm/search", label: "Search stores, owners and payments" },
};

const css = readFileSync(path.join(__dirname, "../components/platform/AppFrame.module.css"), "utf8");
/** The declarations of one CSS rule, by its exact selector. */
function rule(selector: string, source = css): string {
  const at = source.indexOf(`${selector} {`);
  expect(at, `rule ${selector}`).toBeGreaterThan(-1);
  return source.slice(at, source.indexOf("}", at));
}
/**
 * Every rule of the frame's styles, declaration by declaration, as copied
 * from the designs (the phone frame first, then the computer frame from
 * 800px). A rule added, removed or changed fails here.
 */
const PHONE_RULES: Record<string, string[]> = {
  ".frame": [
    "display: flex",
    "flex-direction: column",
    "height: 100vh",
    "height: 100dvh",
    "overflow: hidden",
    "position: relative",
    "transform: translateZ(0)",
    "background: var(--frame-page)",
    "font-family: var(--font-sans)",
    "line-height: normal",
    "color: var(--frame-body)",
  ],
  ".frame h1, .frame h2": ["letter-spacing: normal"],
  ".frame a:not([class])": [
    "color: var(--frame-primary)",
  ],
  ".frame a:not([class]):hover": [
    "color: #163A2B",
  ],
  ".btn": [
    "display: inline-flex",
    "align-items: center",
    "gap: 8px",
    "min-height: 44px",
    "padding: 0 16px",
    "border-radius: 2px",
    "font: 500 14px var(--font-sans)",
    "text-decoration: none",
    "cursor: pointer",
    "box-sizing: border-box",
  ],
  ".phoneTop": [
    "display: flex",
    "align-items: center",
    "gap: 12px",
    "padding: 16px 20px",
    "background: var(--frame-primary)",
    "color: var(--frame-text)",
  ],
  ".phoneSeal": [
    "width: 34px",
    "height: auto",
    "display: block",
  ],
  ".phoneKicker": [
    "font: 500 10px var(--font-mono)",
    "letter-spacing: .14em",
    "text-transform: uppercase",
    "color: var(--frame-accent)",
  ],
  ".phoneName": [
    "font-size: 13px",
    "white-space: nowrap",
    "overflow: hidden",
    "text-overflow: ellipsis",
  ],
  ".phoneBtn": [
    "padding: 0 10px",
    "background: transparent",
    "border: 1px solid var(--frame-hover)",
    "color: var(--frame-text)",
  ],
  ".phoneSearch": [
    "margin-left: auto",
  ],
  ".main": [
    "flex: 1",
    "min-width: 0",
    "min-height: 0",
    "display: flex",
    "flex-direction: column",
    "overflow-y: auto",
  ],
  ".content": [
    "padding: 20px",
    "display: flex",
    "flex-direction: column",
    "gap: 16px",
    "box-sizing: border-box",
    "width: 100%",
  ],
  ".tabs": [
    "display: flex",
    "background: var(--frame-text)",
    "border-top: 1px solid var(--frame-line)",
  ],
  ".tab": [
    "flex: 1",
    "display: flex",
    "flex-direction: column",
    "align-items: center",
    "justify-content: center",
    "gap: 4px",
    "min-height: 56px",
    "text-decoration: none",
    "color: var(--frame-body)",
    "font: 400 12px var(--font-sans)",
  ],
  ".tabOn": [
    "color: var(--frame-primary)",
    "font-weight: 600",
  ],
  ".side, .bar": [
    "display: none",
  ],
  ".brand": [
    "display: flex",
    "align-items: center",
    "gap: 12px",
    "padding: 0 8px",
  ],
  ".seal": [
    "width: 44px",
    "height: auto",
    "display: block",
  ],
  ".brandText": [
    "display: flex",
    "flex-direction: column",
    "gap: 2px",
    "min-width: 0",
  ],
  ".brandKicker": [
    "font: 500 11px var(--font-mono)",
    "letter-spacing: .14em",
    "text-transform: uppercase",
    "color: var(--frame-accent)",
  ],
  ".brandName": [
    "font: 13px var(--font-sans)",
    "color: var(--frame-text)",
  ],
  ".navList": [
    "display: flex",
    "flex-direction: column",
    "gap: 2px",
  ],
  ".navLink": [
    "display: flex",
    "align-items: center",
    "gap: 12px",
    "min-height: 44px",
    "padding: 0 12px",
    "border-radius: 2px",
    "color: var(--frame-text)",
    "text-decoration: none",
    "font-size: 14px",
  ],
  ".navLink:hover, .navLink[aria-current=\"page\"]": [
    "background: var(--frame-hover)",
    "color: var(--frame-text)",
  ],
  ".dot": [
    "margin-left: auto",
    "width: 6px",
    "height: 6px",
    "border-radius: 50%",
    "background: var(--frame-accent)",
  ],
  ".divider": [
    "height: 1px",
    "background: var(--frame-hover)",
  ],
  ".person": [
    "margin-top: auto",
    "display: flex",
    "align-items: center",
    "gap: 12px",
    "padding: 12px 8px",
    "border-top: 1px solid var(--frame-hover)",
  ],
  ".avatar": [
    "width: 36px",
    "height: 36px",
    "flex-shrink: 0",
    "border-radius: 50%",
    "background: var(--frame-accent)",
    "color: var(--frame-heading)",
    "display: flex",
    "align-items: center",
    "justify-content: center",
    "font: 500 14px var(--font-sans)",
  ],
  ".personText": [
    "display: flex",
    "flex-direction: column",
    "gap: 2px",
    "font: 13px var(--font-sans)",
  ],
  ".role": [
    "color: var(--frame-accent)",
  ],
  ".barTitle": [
    "font-family: var(--font-mono)",
    "font-size: 11px",
    "letter-spacing: .14em",
    "text-transform: uppercase",
    "color: var(--frame-body)",
  ],
  ".searchForm": [
    "margin: 0 0 0 auto",
    "width: 320px",
    "max-width: 100%",
  ],
  ".search": [
    "display: flex",
    "align-items: center",
    "gap: 8px",
    "min-height: 44px",
    "padding: 0 12px",
    "width: 100%",
    "box-sizing: border-box",
    "background: var(--frame-field)",
    "border: 1px solid var(--frame-line)",
    "border-radius: 2px",
    "color: var(--frame-body)",
  ],
  ".search:focus-within": [
    "outline: 2px solid var(--frame-primary)",
    "outline-offset: 2px",
  ],
  ".searchInput": [
    "flex: 1",
    "min-width: 0",
    "border: none",
    "background: transparent",
    "font: 14px var(--font-sans)",
    "color: var(--frame-heading)",
    "outline: none",
  ],
  ".tag": [
    "display: inline-flex",
    "align-items: center",
    "gap: 4px",
    "padding: 3px 8px",
    "border-radius: 2px",
    "font: 500 12px var(--font-mono)",
    "letter-spacing: .08em",
    "white-space: nowrap",
    "background: var(--frame-tag)",
    "color: var(--frame-body)",
  ],
  ".bell": [
    "padding: 0 12px",
    "background: transparent",
    "border: 1px solid var(--frame-border)",
    "color: var(--frame-heading)",
    "position: relative",
  ],
  ".bellDot": [
    "position: absolute",
    "top: 8px",
    "right: 9px",
    "width: 8px",
    "height: 8px",
    "border-radius: 50%",
    "background: var(--frame-alert)",
  ],
  ".pushRight": [
    "margin-left: auto",
  ],
  // The quick tour's ring on the menu (OB-tour3, OB-tour3-p).
  ".ring": [
    "outline: 3px solid var(--frame-metal)",
    "outline-offset: 4px",
  ],
};

const COMPUTER_RULES: Record<string, string[]> = {
  ".frame": [
    "flex-direction: row",
    "flex-wrap: wrap",
    "height: 100vh",
  ],
  ".phoneTop, .tabs": [
    "display: none",
  ],
  ".side": [
    "flex: 1 1 232px",
    "background: var(--frame-primary)",
    "color: var(--frame-text)",
    "padding: 28px 16px",
    "box-sizing: border-box",
    "display: flex",
    "flex-direction: column",
    "gap: 28px",
  ],
  ".main": [
    "flex: 999 1 560px",
    "height: 100%",
  ],
  ".bar": [
    "display: flex",
    "flex-wrap: wrap",
    "align-items: center",
    "gap: 16px",
    "padding: 16px 40px",
    "border-bottom: 1px solid var(--frame-line)",
    "background: var(--frame-text)",
  ],
  ".content": [
    "padding: 32px 40px 48px",
    "gap: 24px",
    "max-width: 1240px",
  ],
};

/** The stylesheet's rules: the phone ones and those inside the 800px query. */
function parseRules(source: string) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const at = css.indexOf("@media (min-width: 800px)");
  expect(at).toBeGreaterThan(-1);
  const open = css.indexOf("{", at);
  let depth = 0;
  let end = open;
  for (; end < css.length; end++) {
    if (css[end] === "{") depth++;
    else if (css[end] === "}" && --depth === 0) break;
  }
  const rules = (src: string) => {
    const out: Record<string, string[]> = {};
    for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      out[m[1].trim().replace(/\s+/g, " ")] = m[2]
        .split(";")
        .map((x) => x.trim().replace(/\s+/g, " "))
        .filter(Boolean);
    }
    return out;
  };
  return { phone: rules(css.slice(0, at) + css.slice(end + 1)), computer: rules(css.slice(open + 1, end)) };
}


const navs = () => screen.getAllByRole("navigation", { hidden: true });
const nav = (name: string, index = 0) =>
  screen.getAllByRole("navigation", { name, hidden: true })[index] as HTMLElement;

describe("AppFrame: the owner dashboard (OO-first, OS-details, FD-saved)", () => {
  it("shows the seal, the label and the store's name in the side menu and the phone top bar", () => {
    render(<AppFrame {...store} />);
    expect(screen.getAllByText("Your store")).toHaveLength(2);
    expect(screen.getAllByText("Kgosi demo: Streetwear")).toHaveLength(2);
    expect(screen.getAllByRole("img", { name: "Kgosi" })).toHaveLength(2);
    expect(screen.getAllByText(/^KGOSI$/)).toHaveLength(2); // inside the seals only
  });

  it("lists the five sections in order, marks the current one with a dot, then the shortcuts", () => {
    render(<AppFrame {...store} />);
    const menu = nav("Store", 0);
    const links = within(menu).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(["dashboardOverview", "inventory_2Products", "receipt_longOrders", "groupCustomers", "settingsSettings"]);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(store.nav.map((l) => l.href));
    expect(links[0].getAttribute("aria-current")).toBe("page");
    expect(links[0].querySelectorAll("span[aria-hidden='true']")).toHaveLength(2); // icon and dot
    expect(links.slice(1).every((a) => !a.hasAttribute("aria-current"))).toBe(true);
    expect(links[1].querySelectorAll("span[aria-hidden='true']")).toHaveLength(1);
    const shortcuts = within(nav("Shortcuts")).getAllByRole("link");
    expect(shortcuts.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["open_in_newView store", "/streetwear"],
      ["shareShare store", "/dashboard/streetwear/share"],
    ]);
  });

  it("marks Settings when the page is in Settings (OS-details)", () => {
    render(<AppFrame {...store} current="/dashboard/streetwear/settings" phoneCurrent="/dashboard/streetwear/more" title="Settings" />);
    const links = within(nav("Store", 0)).getAllByRole("link");
    expect(links.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual(["settingsSettings"]);
    const tabs = within(nav("Store", 1)).getAllByRole("link");
    expect(tabs.filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent)).toEqual(["menuMore"]);
  });

  it("shows the person at the bottom with the first letter of their name", () => {
    render(<AppFrame {...store} person={{ name: " amahle", role: "Store owner · Middle plan" }} />);
    expect(screen.getByText("A")).not.toBeNull();
    expect(screen.getByText("Store owner · Middle plan")).not.toBeNull();
  });

  it("has the top bar: title, search box, the sample data tag and the alerts bell with its dot", () => {
    render(<AppFrame {...store} />);
    const search = screen.getByRole("search");
    expect(search.getAttribute("action")).toBe("/dashboard/streetwear/search");
    expect(search.getAttribute("method")).toBe("get");
    const box = within(search).getByRole("searchbox", { name: "Search products, orders and customers" });
    expect(box.getAttribute("name")).toBe("q");
    expect(box.getAttribute("placeholder")).toBe("Search products, orders and customers");
    expect(screen.getByText("SAMPLE DATA")).not.toBeNull();
    const bells = screen.getAllByRole("link", { name: "Alerts, 3 new" });
    expect(bells).toHaveLength(2);
    expect(bells.every((b) => b.getAttribute("href") === "/dashboard/streetwear/alerts")).toBe(true);
    // The red dot is on the computer bell only, as drawn.
    expect(bells.map((b) => b.querySelectorAll("span").length).sort()).toEqual([1, 2]);
  });

  it("leaves out the tag for a real store and the dot when there is nothing new", () => {
    render(<AppFrame {...store} sampleData={false} alerts={{ href: "/a", count: 0 }} />);
    expect(screen.queryByText("SAMPLE DATA")).toBeNull();
    const bells = screen.getAllByRole("link", { name: "Alerts" });
    expect(bells.map((b) => b.querySelectorAll("span").length)).toEqual([1, 1]);
  });

  it("puts the first thing after the title at the right when there is no search box", () => {
    const { container, rerender } = render(<AppFrame {...store} search={undefined} />);
    const tag = screen.getByText("SAMPLE DATA");
    expect(tag.className).toMatch(/pushRight/);
    rerender(<AppFrame {...store} search={undefined} sampleData={false} />);
    const bars = container.querySelectorAll("header");
    const bell = within(bars[1] as HTMLElement).getByRole("link", { name: "Alerts, 3 new" });
    expect(bell.className).toMatch(/pushRight/);
    // On the phone the alerts button moves right when search is missing.
    const phoneBell = within(bars[0] as HTMLElement).getByRole("link", { name: "Alerts, 3 new" });
    expect(phoneBell.className).toMatch(/phoneSearch/);
    expect(screen.queryByRole("search")).toBeNull();
    expect(screen.queryByRole("link", { name: "Search" })).toBeNull();
  });

  it("leaves out the bell when the page has no alerts", () => {
    render(<AppFrame {...store} alerts={undefined} />);
    expect(screen.queryByRole("link", { name: /^Alerts/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Search" }).getAttribute("href")).toBe("/dashboard/streetwear/search");
  });

  it("has four phone tabs with the current one filled in (OO-first-p)", () => {
    render(<AppFrame {...store} />);
    const tabs = within(nav("Store", 1)).getAllByRole("link");
    expect(tabs.map((a) => a.textContent)).toEqual(["dashboardOverview", "inventory_2Products", "receipt_longOrders", "menuMore"]);
    const icons = tabs.map((a) => (a.querySelector("span") as HTMLElement).style.fontVariationSettings.replace(/["']/g, ""));
    expect(icons).toEqual(["FILL 1", "FILL 0", "FILL 0", "FILL 0"]);
    expect(tabs[0].getAttribute("aria-current")).toBe("page");
  });

  it("puts the page inside main, once", () => {
    render(<AppFrame {...store} />);
    expect(within(screen.getByRole("main")).getByRole("heading", { name: "Overview" })).not.toBeNull();
    // The side menu, its shortcuts and the phone tabs; one of the two menus is hidden at any size.
    expect(navs()).toHaveLength(3);
  });
});

describe("AppFrame: the Kgosi CRM (CO-overview, CO-overview-p)", () => {
  it("shows the CRM label, its seven sections, two shortcuts and the admin", () => {
    render(<AppFrame {...crm} />);
    expect(screen.getAllByText("Kgosi CRM")).toHaveLength(2);
    expect(screen.getAllByText("Stores and plans")).toHaveLength(2);
    const links = within(nav("CRM", 0)).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual([
      "dashboardOverview",
      "storefrontStores",
      "paymentsPayments",
      "mailEmails",
      "support_agentSupport",
      "groupUsers",
      "historyAudit log",
    ]);
    expect(within(nav("Shortcuts")).getAllByRole("link").map((a) => a.textContent)).toEqual(["add_businessNew store", "open_in_newKgosi site"]);
    expect(within(nav("CRM", 1)).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "dashboardOverview",
      "storefrontStores",
      "paymentsPayments",
      "menuMore",
    ]);
    expect(screen.getByText("T")).not.toBeNull();
    expect(screen.getByText("Kgosi admin")).not.toBeNull();
    expect(screen.getByRole("searchbox", { name: "Search stores, owners and payments" })).not.toBeNull();
  });
});

describe("AppFrame colours", () => {
  it("sets the four frame colours and the fixed ones as variables", () => {
    const grocery = frameColours({ colorPrimary: "#3E5A1E", colorPrimaryHover: "#4C6B27", colorAccent: "#E0892B", colorBackground: "#F5F2E8" });
    const { container } = render(<AppFrame {...store} colours={grocery} />);
    const style = (container.firstChild as HTMLElement).style;
    expect(style.getPropertyValue("--frame-primary")).toBe("#3E5A1E");
    expect(style.getPropertyValue("--frame-hover")).toBe("#4C6B27");
    expect(style.getPropertyValue("--frame-text")).toBe("#F5F2E8");
    expect(style.getPropertyValue("--frame-accent")).toBe("#E0892B");
    expect(style.getPropertyValue("--frame-page")).toBe("#ECE5D8");
    expect(style.getPropertyValue("--frame-alert")).toBe("#8C2F23");
    expect(FRAME_FIXED).toEqual({
      page: "#ECE5D8",
      line: "#DDD2BE",
      field: "#ECE5D8",
      tag: "#E5DCCB",
      border: "#CBBC9E",
      body: "#3A4740",
      heading: "#1E2A24",
      alert: "#8C2F23",
    });
  });

  it("lets only #rrggbb colours into the page's styles, and uses Kgosi's for anything else", () => {
    const hostile = { primary: "red;background:url(//x)", hover: "#2a6249", text: "", accent: "#D4B97A}", metal: "expression(1)" };
    const { container } = render(<AppFrame {...store} colours={hostile} />);
    const root = container.firstChild as HTMLElement;
    expect(root.getAttribute("style")).not.toMatch(/url|expression|;background/);
    expect(root.style.getPropertyValue("--frame-primary")).toBe("#1F4D3A");
    expect(root.style.getPropertyValue("--frame-hover")).toBe("#2a6249");
    expect(root.style.getPropertyValue("--frame-text")).toBe("#F3EEE4");
    expect(root.style.getPropertyValue("--frame-accent")).toBe("#D4B97A");
    const stops = [...container.querySelectorAll("svg stop")].map((x) => x.getAttribute("stop-color"));
    expect(stops.filter((c) => c === "#B8954F")).toHaveLength(6);
  });

  it("takes the first letter of a name whole, even outside the Latin alphabet", () => {
    // A letter written with two code units (Deseret), which charAt(0) would split.
    render(<AppFrame {...store} person={{ name: "\u{10428}na", role: "Store owner" }} />);
    expect(screen.getByText("\u{10400}")).not.toBeNull();
  });

  it("tints both seals with the store's accent and main colour (TH-overview)", () => {
    const grocery = frameColours({ colorPrimary: "#3E5A1E", colorPrimaryHover: "#4C6B27", colorAccent: "#E0892B", colorBackground: "#F5F2E8" });
    const { container } = render(<AppFrame {...store} colours={grocery} />);
    const seals = container.querySelectorAll("svg");
    expect(seals).toHaveLength(2);
    seals.forEach((seal) => {
      const stops = [...seal.querySelectorAll("stop")].map((s) => s.getAttribute("stop-color"));
      expect(stops.filter((c) => c === "#E0892B")).toHaveLength(3);
      expect(stops.filter((c) => c === "#3E5A1E")).toHaveLength(1);
      expect(stops).not.toContain("#B8954F");
      expect(stops).not.toContain("#1F4D3A");
      expect([...seal.querySelectorAll("polygon")].filter((p) => p.getAttribute("fill") === "#E0892B")).toHaveLength(2);
    });
    // Each seal has its own gradient names, and every name it uses is its own.
    const ids = [...container.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    seals.forEach((seal) => {
      const own = new Set([...seal.querySelectorAll("[id]")].map((e) => e.id));
      const used = [...seal.outerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
      expect(used.length).toBeGreaterThan(0);
      expect(used.every((id) => own.has(id))).toBe(true);
    });
  });
});

describe("AppFrame seals on Kgosi's own colours", () => {
  it("gives each seal its own gradient names, so the phone seal never borrows from the hidden one", () => {
    const { container } = render(<AppFrame {...store} />);
    const ids = [...container.querySelectorAll("[id]")].map((e) => e.id);
    expect(ids).toHaveLength(18);
    expect(new Set(ids).size).toBe(18);
    container.querySelectorAll("svg").forEach((seal) => {
      const own = new Set([...seal.querySelectorAll("[id]")].map((e) => e.id));
      const used = [...seal.outerHTML.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
      expect(used.every((id) => own.has(id))).toBe(true);
      const stops = [...seal.querySelectorAll("stop")].map((s) => s.getAttribute("stop-color"));
      expect(stops.filter((c) => c === "#B8954F")).toHaveLength(3);
      expect(stops.filter((c) => c === "#1F4D3A")).toHaveLength(1);
    });
  });
});

describe("KgosiSeal", () => {
  it("keeps its plain colours and gradient names everywhere it isn't tinted", () => {
    const { container } = render(<KgosiSeal />);
    const ids = [...container.querySelectorAll("[id]")].map((e) => e.id);
    expect(ids).toEqual(["kg-rg", "kg-rgi", "kg-dg", "kg-gl", "kg-tg", "kg-cb", "kg-jw", "kg-ds", "kg-en"]);
    const stops = [...container.querySelectorAll("stop")].map((s) => s.getAttribute("stop-color"));
    expect(stops.filter((c) => c === "#B8954F")).toHaveLength(3);
    expect(stops.filter((c) => c === "#1F4D3A")).toHaveLength(1);
  });

  it("tints only the colour it is given", () => {
    const { container } = render(<KgosiSeal centre="#3D3A5C" />);
    const stops = [...container.querySelectorAll("stop")].map((s) => s.getAttribute("stop-color"));
    expect(stops.filter((c) => c === "#B8954F")).toHaveLength(3);
    expect(stops).toContain("#3D3A5C");
    expect(container.querySelector("[id]")?.id).not.toBe("kg-rg");
  });
});

describe("AppFrame sizes, copied from the designs", () => {
  const { phone, computer } = parseRules(css);

  it("draws the phone frame exactly (OO-first-p, OS-details-p, CO-overview-p, TH-look-fallback-p)", () => {
    expect(phone).toEqual(PHONE_RULES);
  });

  it("switches to the side menu at 800px, where 232px of menu and 560px of page fit (CO-overview, TH-overview)", () => {
    expect(computer).toEqual(COMPUTER_RULES);
  });

  it("keeps the values that tell the frame apart from the designs' own numbers", () => {
    const has = (rules: Record<string, string[]>, selector: string, decl: string) => expect(rules[selector]).toContain(decl);
    has(computer, ".side", "flex: 1 1 232px");
    has(computer, ".side", "padding: 28px 16px");
    has(computer, ".main", "flex: 999 1 560px");
    has(computer, ".bar", "padding: 16px 40px");
    has(computer, ".content", "padding: 32px 40px 48px");
    has(computer, ".content", "max-width: 1240px");
    has(phone, ".frame", "transform: translateZ(0)");
    has(phone, ".phoneTop", "padding: 16px 20px");
    has(phone, ".seal", "width: 44px");
    has(phone, ".phoneSeal", "width: 34px");
    has(phone, ".tab", "min-height: 56px");
    has(phone, ".navLink", "min-height: 44px");
  });

  it("shows keyboard focus on the search box, since the field has no outline of its own", () => {
    expect(rule(".search:focus-within")).toContain("outline: 2px solid var(--frame-primary);");
  });

  it("uses only icons the icon font carries", () => {
    const used = [...store.nav, ...store.shortcuts, ...store.phoneNav, ...crm.nav, ...crm.shortcuts, ...crm.phoneNav].map((l) => l.icon);
    for (const icon of [...used, "search", "notifications"]) {
      expect(ICON_NAMES as readonly string[]).toContain(icon);
    }
  });
});
