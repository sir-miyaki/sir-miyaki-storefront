// Step 17: the How it works page (KW-how-grid) and the home page's How it
// works section (KW-home-grid), from the second canvas at 390px and 1440px.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import HowItWorksPage, { metadata } from "@/app/how-it-works/page";
import { HOW_STEPS, HowSteps, SHARE_TO, SHELF, SetupBoard } from "@/components/marketing/HowItWorks";
import { FOOTER_COLUMNS, NAV_LINKS } from "@/components/marketing/MarketingShell";
import { RESERVED_SLUGS, slugProblem } from "@/lib/routes";

afterEach(cleanup);

const css = readFileSync(path.join(process.cwd(), "components/marketing/how.module.css"), "utf8");

/** One rule's declarations, phone (before the 720px query) or computer (inside it). */
function rule(selector: string, wide = false): string {
  const at = css.indexOf("@media (min-width: 720px)");
  const part = wide ? css.slice(at, css.indexOf("@media (prefers-reduced-motion")) : css.slice(0, at);
  const m = new RegExp(`\\${selector}\\s*\\{([^}]*)\\}`).exec(part);
  return m ? m[1].replace(/\s+/g, " ") : "";
}

describe("KW-how-grid page", () => {
  it("has its own title and route", () => {
    expect(metadata.title).toBe("How it works · Kgosi");
    expect(RESERVED_SLUGS.has("how-it-works")).toBe(true);
    expect(slugProblem("how-it-works")).toMatch(/taken by a Kgosi page/);
  });

  it("draws the centred heading, the board in its own space, the four steps and the call to action, word for word", () => {
    render(<HowItWorksPage />);
    expect(screen.getByRole("heading", { level: 1, name: "From your phone to a proper store." })).toBeInTheDocument();
    expect(screen.getByText("Four steps, and you can do every one of them on your phone. Here is what each one looks like.")).toBeInTheDocument();
    expect(screen.getByTestId("setup-board")).toHaveAttribute("aria-hidden", "true");
    const steps = screen.getByRole("list", { name: "The four steps" });
    expect(within(steps).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Step 01Claim your name.kgosi.shop/yourname is yours from day one.",
      "Step 02Fill your shelves.Photos, prices in rand, sizes and stock, all from your phone.",
      "Step 03Connect PayFast.Money from every sale lands in your PayFast account, not ours.",
      "Step 04Open your doors.Your store goes live. Share it to WhatsApp, Instagram or Facebook in one tap.",
    ]);
    expect(screen.getByText("Start today")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Try it free for 14 days." })).toBeInTheDocument();
    expect(screen.getByText("Pick a name, add a few products and link PayFast. You can do it all before lunch.")).toBeInTheDocument();
    const main = screen.getByRole("main");
    expect(within(main).getByRole("link", { name: /Start free trial/ })).toHaveAttribute("href", "/signup");
    expect(within(main).getByRole("link", { name: "See pricing" })).toHaveAttribute("href", "/pricing");
  });

  it("never names Sir Miyaki", () => {
    const { container } = render(<HowItWorksPage />);
    expect(container.textContent).not.toMatch(/miyaki/i);
  });
});

describe("the setup board", () => {
  it("stacks the name, the shelf of three demos, PayFast linked and the share buttons", () => {
    const { container } = render(<SetupBoard />);
    expect(screen.getByText("kgosi.shop/yourname")).toBeInTheDocument();
    expect(SHELF.map((s) => s.kind)).toEqual(["Streetwear", "Bakery", "Beauty"]);
    for (const s of SHELF) expect(screen.getByText(s.kind)).toBeInTheDocument();
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(3);
    imgs.forEach((img) => {
      expect(img.getAttribute("alt")).toBe("");
      expect(img.getAttribute("loading")).toBe("lazy");
    });
    expect(screen.getByText("PayFast linked")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(SHARE_TO).toEqual(["Instagram", "Facebook", "WhatsApp"]);
    for (const n of SHARE_TO) expect(screen.getByText(n)).toBeInTheDocument();
    // Decoration, not buttons: nothing here can be pressed.
    expect(container.querySelectorAll("a, button")).toHaveLength(0);
  });

  it("moves only transform and opacity, and stands still for less motion (speed budget)", () => {
    const keyframes = /@keyframes boardIn \{([\s\S]*?)\n\}/.exec(css)![1];
    const props = new Set(Array.from(keyframes.matchAll(/([a-z-]+):/g), (m) => m[1]));
    expect([...props].sort()).toEqual(["opacity", "transform"]);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.layer \{\s*animation: none;/);
    expect(rule(".layer")).toContain("animation: boardIn 8s cubic-bezier(0.2, 0.7, 0.2, 1) infinite both");
  });

  it("is 260 by 340 on phones and 340 by 440 on computers, as drawn", () => {
    expect(rule(".board")).toContain("width: 260px; height: 340px;");
    expect(rule(".board", true)).toContain("width: 340px; height: 440px;");
    expect(rule(".board")).toContain("transform: rotateX(22deg) rotateZ(-10deg)");
  });
});

describe("the four steps grid", () => {
  it("renders any steps given", () => {
    render(<HowSteps steps={[HOW_STEPS[0]]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("is two up on phones and four up on computers, with the drawn sizes", () => {
    expect(rule(".steps")).toContain("grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;");
    expect(rule(".steps")).toContain("margin-top: 64px;");
    expect(rule(".steps", true)).toContain("margin-top: 80px; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px;");
    expect(rule(".step")).toContain("padding: 16px;");
    expect(rule(".step", true)).toContain("padding: 24px;");
    expect(rule(".stepTitle")).toContain("font-size: 20px;");
    expect(rule(".stepTitle", true)).toContain("font-size: 26px;");
    expect(rule(".stepBody")).toContain("font-size: 13px;");
    expect(rule(".stepBody", true)).toContain("font-size: 14px;");
  });

  it("centres the headings at the drawn sizes", () => {
    expect(rule(".head")).toContain("text-align: center;");
    expect(rule(".headTitle")).toContain("font-size: 34px;");
    expect(rule(".headTitle", true)).toContain("font-size: 56px;");
    expect(rule(".pageHead")).toContain("text-align: center;");
    expect(rule(".pageTitle")).toContain("font-size: 40px;");
    expect(rule(".pageTitle", true)).toContain("font-size: 64px;");
    expect(rule(".ctaTitle")).toContain("font-size: 36px;");
    expect(rule(".ctaTitle", true)).toContain("font-size: 56px;");
  });
});

describe("site links", () => {
  it("sends How it works to its own page from the header and the footer", () => {
    expect(NAV_LINKS[0]).toEqual({ label: "How it works", href: "/how-it-works" });
    expect(FOOTER_COLUMNS[0].items[0]).toEqual({ label: "How it works", href: "/how-it-works" });
  });
});
