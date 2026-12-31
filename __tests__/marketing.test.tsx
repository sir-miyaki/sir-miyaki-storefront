/**
 * Kgosi marketing pages: home, pricing, about and refund policy.
 *
 * Checks the copy that must never drift from lib/plans.ts (prices, staff seat,
 * trial and refund days), the demo store links, and a source scan for wording
 * the founder ruled out.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";

import { MarketingHome, VALUES, VISION } from "@/components/marketing/Home";
import { ANNOUNCEMENT, MarketingShell } from "@/components/marketing/MarketingShell";
import PricingPage from "@/app/pricing/page";
import AboutPage from "@/app/about/page";
import RefundsPage from "@/app/refunds/page";
import { PLANS } from "@/lib/plans";

afterEach(() => {
  cleanup();
});

const DEMOS = [
  {
    slug: "kgosi-demo-streetwear",
    name: "Kgosi demo: Streetwear",
    kind: "Streetwear",
    tagline: "Tees, hoodies and caps.",
    image: "https://example.test/tee.jpg",
    hoverImage: "https://example.test/tee-back.jpg",
  },
  {
    slug: "kgosi-demo-bakery",
    name: "Kgosi demo: Bakery",
    kind: "Bakery",
    tagline: "Bread and cakes to order.",
  },
  {
    slug: "kgosi-demo-beauty",
    name: "Kgosi demo: Beauty",
    kind: "Beauty",
    tagline: "Skincare made in small batches.",
  },
];

describe("MarketingHome", () => {
  it("keeps the store set-up film straight after How it works", () => {
    const { container } = render(<MarketingHome demos={DEMOS} />);
    const film = screen.getByRole("figure", { name: "A store being set up on Kgosi" });
    const how = container.querySelector("#how-it-works");
    expect(how).not.toBeNull();
    expect(how!.contains(film)).toBe(false);
    expect(how!.nextElementSibling?.contains(film)).toBe(true);
  });

  it("renders the tagline as the main heading", () => {
    render(<MarketingHome demos={DEMOS} />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Your store. Your rules.");
  });

  it("renders the four values", () => {
    render(<MarketingHome demos={DEMOS} />);
    for (const value of [
      "Your money stays yours.",
      "Look the part.",
      "Built for here.",
      "Straight talk.",
    ]) {
      expect(screen.getByText(value)).toBeInTheDocument();
    }
  });

  it("shows the three plan prices", () => {
    render(<MarketingHome demos={DEMOS} />);
    for (const price of ["R575", "R1,035", "R1,725"]) {
      expect(screen.getAllByText(price).length).toBeGreaterThan(0);
    }
    const pricingLinks = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href") === "/pricing");
    expect(pricingLinks.length).toBeGreaterThan(0);
  });

  it("marks plans that aren't open yet as opening later", () => {
    render(<MarketingHome demos={DEMOS} />);
    const pro = screen.getByRole("heading", { name: "Pro" }).closest("li") as HTMLElement;
    expect(within(pro).getByText("Opening later")).toBeInTheDocument();
    const starter = screen.getByRole("heading", { name: "Starter" }).closest("li") as HTMLElement;
    expect(within(starter).queryByText("Opening later")).toBeNull();
  });

  it("links each demo store card to its slug", () => {
    render(<MarketingHome demos={DEMOS} />);
    const section = document.getElementById("demo-stores");
    expect(section).not.toBeNull();
    const links = within(section as HTMLElement).getAllByRole("link");
    const hrefs = links.map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/kgosi-demo-bakery");
    expect(hrefs).toContain("/kgosi-demo-streetwear");
    expect(hrefs).toContain("/kgosi-demo-beauty");
    expect(within(section as HTMLElement).getByText("Kgosi demo: Bakery")).toBeInTheDocument();
  });

  it("shows a short line when there are no demo stores yet", () => {
    render(<MarketingHome demos={[]} />);
    expect(screen.getByText(/Demo stores are being set up/)).toBeInTheDocument();
    const section = document.getElementById("demo-stores") as HTMLElement;
    expect(within(section).queryAllByRole("link")).toHaveLength(0);
  });

  it("tells the vision in the manifesto band", () => {
    render(<MarketingHome demos={DEMOS} />);
    expect(screen.getByText(VISION)).toBeInTheDocument();
    expect(screen.getByText("Our vision")).toBeInTheDocument();
  });

  it("puts the trial and price in the hero's glass card", () => {
    render(<MarketingHome demos={DEMOS} />);
    expect(screen.getByText("Free for 14 days")).toBeInTheDocument();
    expect(screen.getByText("R575 a month")).toBeInTheDocument();
    expect(screen.getByText("Starter, from day 15")).toBeInTheDocument();
    const demosLink = screen.getAllByRole("link", { name: "See the demos" });
    expect(demosLink[0]).toHaveAttribute("href", "/#demo-stores");
  });

  it("draws How it works as KW-home-grid: centred heading, the setup board, the four steps as a grid and the page link", () => {
    render(<MarketingHome demos={DEMOS} />);
    const how = document.getElementById("how-it-works") as HTMLElement;
    expect(within(how).getByRole("heading", { level: 2, name: "From your phone to a proper store." })).toBeInTheDocument();
    const steps = within(how).getByRole("list", { name: "The four steps" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(4);
    for (const step of ["Claim your name.", "Fill your shelves.", "Connect PayFast.", "Open your doors."]) {
      expect(within(steps).getByRole("heading", { level: 3, name: step })).toBeInTheDocument();
    }
    expect(within(how).getByText("Step 04")).toBeInTheDocument();
    // The board is decoration only: hidden from screen readers, no script.
    expect(within(how).getByTestId("setup-board")).toHaveAttribute("aria-hidden", "true");
    expect(within(how).getByRole("link", { name: /See how it works/ })).toHaveAttribute("href", "/how-it-works");
    // The old film band is gone from the home.
    expect(within(how).queryByRole("figure")).toBeNull();
  });

  it("swaps a demo card to its second photo on hover, but not after a tap", () => {
    render(<MarketingHome demos={DEMOS} />);
    const img = screen.getByAltText("Kgosi demo: Streetwear") as HTMLImageElement;
    const card = img.closest("a") as HTMLElement;
    expect(img.src).toBe("https://example.test/tee.jpg");
    fireEvent.mouseEnter(card);
    expect(img.src).toBe("https://example.test/tee-back.jpg");
    fireEvent.mouseLeave(card);
    expect(img.src).toBe("https://example.test/tee.jpg");
    fireEvent.touchStart(card);
    fireEvent.mouseEnter(card);
    expect(img.src).toBe("https://example.test/tee.jpg");
  });

  it("shows no photo for a demo store that has none yet", () => {
    render(<MarketingHome demos={DEMOS} />);
    expect(screen.queryByAltText("Kgosi demo: Bakery")).toBeNull();
  });

  it("filters the demo stores by kind with the collection chips", () => {
    render(<MarketingHome demos={DEMOS} />);
    const section = document.getElementById("demo-stores") as HTMLElement;
    expect(within(section).getByText("Demo stores · 3 stores")).toBeInTheDocument();
    fireEvent.click(within(section).getByRole("tab", { name: /Bakery/ }));
    expect(within(section).getByText("Kgosi demo: Bakery")).toBeInTheDocument();
    expect(within(section).queryByText("Kgosi demo: Beauty")).toBeNull();
    fireEvent.click(within(section).getByRole("tab", { name: /All/ }));
    expect(within(section).getByText("Kgosi demo: Beauty")).toBeInTheDocument();
  });

  it("hides the chips and says store, not stores, for one demo", () => {
    render(<MarketingHome demos={[{ ...DEMOS[1], tagline: "" }]} />);
    const section = document.getElementById("demo-stores") as HTMLElement;
    expect(within(section).getByText("Demo stores · 1 store")).toBeInTheDocument();
    expect(within(section).queryAllByRole("tab")).toHaveLength(0);
    expect(within(section).getByText("Bakery")).toBeInTheDocument();
  });

  it("has the how-it-works anchor and the trial call to action", () => {
    render(<MarketingHome demos={DEMOS} />);
    expect(document.getElementById("how-it-works")).not.toBeNull();
    const trial = screen
      .getAllByRole("link", { name: "Start free trial" })
      .map((a) => a.getAttribute("href"));
    expect(trial).toContain("/signup");
  });
});

/** Visible text of an element, leaving out any svg (the seal's engraving). */
function textOutsideSvg(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll("svg").forEach((svg) => svg.remove());
  return (copy.textContent ?? "").trim();
}

describe("Kgosi site chrome", () => {
  it("uses the original announcement bar with Kgosi's words", () => {
    render(<MarketingShell>page</MarketingShell>);
    expect(ANNOUNCEMENT).toBe("Free 14-day trial · R575 a month · No cut of your sales");
    expect(screen.getByText(ANNOUNCEMENT)).toBeInTheDocument();
  });

  it("uses the original header: Kgosi nav, the seal only and just the account icon", () => {
    render(<MarketingShell>page</MarketingShell>);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const links = within(nav).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["How it works", "/how-it-works"],
      ["Demo stores", "/#demo-stores"],
      ["Pricing", "/pricing"],
      ["About", "/about"],
    ]);
    const home = screen.getByRole("link", { name: "Kgosi home" });
    expect(home).toHaveAttribute("href", "/");
    // Seal only: no word beside the logo (the seal's own engraving is inside its svg).
    expect(textOutsideSvg(home)).toBe("");
    expect(home.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/signin");
    for (const name of ["Search", "Wishlist", "Cart"]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
  });

  it("never shows the KGOSI wordmark", () => {
    const { container } = render(<MarketingShell>page</MarketingShell>);
    expect(textOutsideSvg(container)).not.toMatch(/KGOSI/);
  });

  it("uses the original footer with Kgosi links and the refund policy", () => {
    render(<MarketingShell>page</MarketingShell>);
    const footer = screen.getByRole("contentinfo");
    const hrefs = within(footer).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/refunds");
    expect(hrefs).toContain("/signup");
    expect(hrefs).toContain("mailto:hello@kgosi.shop");
    expect(within(footer).getByText("© 2026 Kgosi · Johannesburg")).toBeInTheDocument();
  });
});

describe("Pricing page", () => {
  it("shows every plan with its price and a trial link", () => {
    render(<PricingPage />);
    for (const plan of PLANS) {
      expect(screen.getByRole("heading", { name: plan.name })).toBeInTheDocument();
    }
    for (const price of ["R575", "R1,035", "R1,725"]) {
      expect(screen.getAllByText(price).length).toBeGreaterThan(0);
    }
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    for (const plan of PLANS.filter((p) => p.open)) {
      expect(hrefs).toContain(`/signup?plan=${plan.id}`);
    }
  });

  it("shows plans that aren't open yet as opening later, with no sign-up link", () => {
    render(<PricingPage />);
    const closed = PLANS.filter((p) => !p.open);
    expect(closed.map((p) => p.id)).toContain("pro");
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "");
    for (const plan of closed) {
      expect(hrefs).not.toContain(`/signup?plan=${plan.id}`);
      const card = screen.getByRole("heading", { name: plan.name }).closest("li") as HTMLElement;
      expect(within(card).getByText("Opening later")).toBeInTheDocument();
      expect(within(card).queryAllByRole("link")).toHaveLength(0);
    }
    expect(screen.getAllByText("Opening later")).toHaveLength(closed.length);
  });

  it("shows the staff seat price, the 14-day trial and yearly billing as coming soon", () => {
    render(<PricingPage />);
    expect(screen.getAllByText(/R69/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/14-day free trial/).length).toBeGreaterThan(0);
    expect(screen.getByText(/starts charging on day 15/)).toBeInTheDocument();
    expect(screen.getByText("Pay yearly: coming soon. For now, every plan is billed monthly.")).toBeInTheDocument();
  });

  it("links to the refund policy from the page itself", () => {
    render(<PricingPage />);
    const main = screen.getByRole("main");
    const hrefs = within(main)
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/refunds");
  });
});

describe("About page", () => {
  it("shows the vision, the mission and the four values", () => {
    render(<AboutPage />);
    expect(screen.getByRole("heading", { name: "Vision" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mission" })).toBeInTheDocument();
    for (const value of VALUES) {
      expect(screen.getByRole("heading", { name: value.title })).toBeInTheDocument();
    }
    const main = screen.getByRole("main");
    expect(within(main).getByRole("link", { name: "Start free trial" })).toHaveAttribute("href", "/signup");
  });

  it("explains the name and gives the contact email", () => {
    render(<AboutPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("About Kgosi");
    expect(screen.getByText(/kgosi means chief/i)).toBeInTheDocument();
    const mail = screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href"));
    expect(mail).toContain("mailto:hello@kgosi.shop");
  });
});

describe("Refund policy page", () => {
  it("states the 30-day refund window and the last-updated date", () => {
    render(<RefundsPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Refund policy");
    expect(screen.getAllByText(/30 days/).length).toBeGreaterThan(0);
    expect(screen.getByText(/12 December 2026/)).toBeInTheDocument();
    expect(screen.getByText(/sets its own returns policy/)).toBeInTheDocument();
  });
});

describe("Marketing source wording", () => {
  const root = path.resolve(__dirname, "..");
  const files = [
    "components/marketing/MarketingShell.tsx",
    "components/marketing/Home.tsx",
    "components/marketing/Sections.tsx",
    "components/marketing/DemoStoreGrid.tsx",
    "components/marketing/PlanTiles.tsx",
    "app/pricing/page.tsx",
    "app/about/page.tsx",
    "app/refunds/page.tsx",
  ];
  const banned: [string, RegExp][] = [
    ["VAT", /\bVAT\b/],
    ["em dash", new RegExp("\\u2014")],
    ["old brand name", new RegExp(["Sir", "Miyaki"].join(" "), "i")],
    ["Shopify", /shopify/i],
    ["Shopstar", /shopstar/i],
    ["compet", /compet/i],
    ["seamless", /seamless/i],
    ["empower", /empower/i],
    ["unlock", /unlock/i],
    ["elevate", /elevate/i],
  ];

  for (const file of files) {
    it(`${file} avoids ruled-out wording`, () => {
      const source = readFileSync(path.join(root, file), "utf8");
      for (const [label, pattern] of banned) {
        expect(pattern.test(source), `${file} contains ${label}`).toBe(false);
      }
    });
  }
});

describe("Marketing copy complements the market", () => {
  // The founder wants Kgosi to sit next to what brands already use, so no
  // copy may say Kgosi competes with, beats or rivals anyone.
  const root = path.resolve(__dirname, "..");
  const dirs = [
    "components/marketing",
    "components/auth",
    "app/pricing",
    "app/about",
    "app/refunds",
    "app/signin",
    "app/signup",
  ];

  function sources(dir: string): string[] {
    const abs = path.join(root, dir);
    if (!existsSync(abs)) return [];
    return readdirSync(abs, { withFileTypes: true }).flatMap((entry) => {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) return sources(rel);
      return /\.(tsx?|css|md)$/.test(entry.name) ? [rel] : [];
    });
  }

  it("scans the marketing, pricing, about and refunds sources", () => {
    const files = dirs.flatMap(sources);
    expect(files).toContain(path.join("components/marketing", "Home.tsx"));
    expect(files).toContain(path.join("app/pricing", "page.tsx"));
    expect(files).toContain(path.join("app/about", "page.tsx"));
    expect(files).toContain(path.join("app/refunds", "page.tsx"));
  });

  it("never says Kgosi competes with, beats or rivals anyone", () => {
    const hits: string[] = [];
    for (const file of dirs.flatMap(sources)) {
      const lines = readFileSync(path.join(root, file), "utf8").split("\n");
      lines.forEach((line, i) => {
        if (/compet|beat |rival/i.test(line)) hits.push(`${file}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
