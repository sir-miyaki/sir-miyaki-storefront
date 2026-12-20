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
const desktop = css.slice(css.indexOf("@media (min-width: 800px)"));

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
  it("draws the phone frame first (OO-first-p)", () => {
    expect(rule(".frame")).toContain("flex-direction: column;");
    expect(rule(".frame")).toContain("height: 100dvh;");
    expect(rule(".frame")).toContain("overflow: hidden;");
    expect(rule(".phoneTop")).toMatch(/gap: 12px;[\s\S]*padding: 16px 20px;[\s\S]*background: var\(--frame-primary\);[\s\S]*color: var\(--frame-text\);/);
    expect(rule(".phoneSeal")).toContain("width: 34px;");
    expect(rule(".phoneKicker")).toMatch(/font: 500 10px var\(--font-mono\);[\s\S]*letter-spacing: \.14em;[\s\S]*color: var\(--frame-accent\);/);
    expect(rule(".phoneName")).toMatch(/font-size: 13px;[\s\S]*text-overflow: ellipsis;/);
    expect(rule(".phoneBtn")).toMatch(/padding: 0 10px;[\s\S]*border: 1px solid var\(--frame-hover\);/);
    expect(rule(".content")).toMatch(/padding: 20px;[\s\S]*gap: 16px;/);
    expect(rule(".tabs")).toMatch(/background: var\(--frame-text\);[\s\S]*border-top: 1px solid var\(--frame-line\);/);
    expect(rule(".tab")).toMatch(/gap: 4px;[\s\S]*min-height: 56px;[\s\S]*color: var\(--frame-body\);[\s\S]*font: 400 12px var\(--font-sans\);/);
    expect(rule(".tabOn")).toBe(".tabOn { color: var(--frame-primary); font-weight: 600; ");
    expect(rule(".side, .bar")).toContain("display: none;");
  });

  it("switches to the side menu at 800px, where 232px of menu and 560px of page fit (CO-overview)", () => {
    expect(desktop).toMatch(/\.phoneTop, \.tabs \{ display: none; \}/);
    expect(rule(".side", desktop)).toMatch(
      /flex: 1 1 232px;[\s\S]*background: var\(--frame-primary\);[\s\S]*color: var\(--frame-text\);[\s\S]*padding: 28px 16px;[\s\S]*gap: 28px;/,
    );
    expect(rule(".main", desktop)).toContain("flex: 999 1 560px;");
    expect(rule(".bar", desktop)).toMatch(
      /gap: 16px;[\s\S]*padding: 16px 40px;[\s\S]*border-bottom: 1px solid var\(--frame-line\);[\s\S]*background: var\(--frame-text\);/,
    );
    expect(rule(".content", desktop)).toMatch(/padding: 32px 40px 48px;[\s\S]*gap: 24px;[\s\S]*max-width: 1240px;/);
  });

  it("matches the side menu's parts", () => {
    expect(rule(".brand")).toBe(".brand { display: flex; align-items: center; gap: 12px; padding: 0 8px; ");
    expect(rule(".seal")).toContain("width: 44px;");
    expect(rule(".brandKicker")).toMatch(/font: 500 11px var\(--font-mono\);[\s\S]*letter-spacing: \.14em;[\s\S]*text-transform: uppercase;[\s\S]*color: var\(--frame-accent\);/);
    expect(rule(".brandName")).toContain("font: 13px var(--font-sans); color: var(--frame-text);");
    expect(rule(".navList")).toContain("gap: 2px;");
    expect(rule(".navLink")).toMatch(/gap: 12px;[\s\S]*min-height: 44px;[\s\S]*padding: 0 12px;[\s\S]*border-radius: 2px;[\s\S]*font-size: 14px;/);
    expect(rule('.navLink:hover, .navLink[aria-current="page"]')).toContain("background: var(--frame-hover);");
    expect(rule(".dot")).toMatch(/margin-left: auto;[\s\S]*width: 6px;[\s\S]*height: 6px;[\s\S]*background: var\(--frame-accent\);/);
    expect(rule(".divider")).toContain("height: 1px; background: var(--frame-hover);");
    expect(rule(".person")).toMatch(/margin-top: auto;[\s\S]*padding: 12px 8px;[\s\S]*border-top: 1px solid var\(--frame-hover\);/);
    expect(rule(".avatar")).toMatch(/width: 36px;[\s\S]*height: 36px;[\s\S]*background: var\(--frame-accent\);[\s\S]*color: var\(--frame-heading\);[\s\S]*font: 500 14px var\(--font-sans\);/);
    expect(rule(".role")).toContain("color: var(--frame-accent);");
  });

  it("matches the top bar's parts", () => {
    expect(rule(".barTitle")).toMatch(/font-size: 11px;[\s\S]*letter-spacing: \.14em;[\s\S]*text-transform: uppercase;/);
    expect(rule(".searchForm")).toContain("width: 320px; max-width: 100%;");
    expect(rule(".search")).toMatch(/min-height: 44px;[\s\S]*padding: 0 12px;[\s\S]*background: var\(--frame-field\);[\s\S]*border: 1px solid var\(--frame-line\);[\s\S]*border-radius: 2px;/);
    expect(rule(".searchInput")).toMatch(/font: 14px var\(--font-sans\);[\s\S]*color: var\(--frame-heading\);/);
    expect(rule(".tag")).toMatch(/padding: 3px 8px;[\s\S]*font: 500 12px var\(--font-mono\);[\s\S]*letter-spacing: \.08em;[\s\S]*background: var\(--frame-tag\);/);
    expect(rule(".bell")).toMatch(/padding: 0 12px;[\s\S]*border: 1px solid var\(--frame-border\);[\s\S]*color: var\(--frame-heading\);/);
    expect(rule(".bellDot")).toMatch(/top: 8px;[\s\S]*right: 9px;[\s\S]*width: 8px;[\s\S]*height: 8px;[\s\S]*background: var\(--frame-alert\);/);
    expect(rule(".btn")).toMatch(/min-height: 44px;[\s\S]*padding: 0 16px;[\s\S]*font: 500 14px var\(--font-sans\);/);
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
