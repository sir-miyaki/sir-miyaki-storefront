// Build plan step 3: the first-visit Overview's styles and icons, value by
// value against OO-first, OB-welcome and OB-tour1 to OB-tour3 (phone and computer).
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { TodoList, TourCard } from "@/app/dashboard/[slug]/_overview/FirstVisit";

afterEach(cleanup);

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const rule = (src: string, sel: string) =>
  (src.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();
const css = read("app/dashboard/[slug]/_overview/Overview.module.css");
const frame = read("components/platform/AppFrame.module.css");

describe("the first-visit Overview's styles", () => {
  it("draws the welcome note as OB-welcome", () => {
    expect(rule(css, ".welcome")).toBe(
      "background: var(--frame-text); border: 1px solid #DDD2BE; border-radius: 2px; padding: 12px 16px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; border-left: 4px solid var(--frame-primary);",
    );
    expect(rule(css, ".welcomeSeal")).toBe("width: 32px; height: auto; display: block;");
    expect(rule(css, ".welcomeText")).toBe("flex: 1 1 220px; font-size: 14px; line-height: 1.5; color: #1E2A24;");
    expect(rule(css, ".welcomeActions")).toBe("display: flex; gap: 8px;");
  });

  it("draws the to-do list and the store so far as OO-first", () => {
    expect(rule(css, ".todoHead")).toBe("display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap;");
    expect(rule(css, ".count")).toBe("font: 13px var(--font-mono);");
    expect(rule(css, ".bar")).toBe("height: 6px; background: #DDD2BE; border-radius: 2px;");
    expect(rule(css, ".barFill")).toBe("height: 6px; background: var(--frame-primary); border-radius: 2px;");
    expect(rule(css, ".step")).toBe("display: flex; align-items: center; gap: 14px; padding: 12px 0; border-top: 1px solid #DDD2BE; flex-wrap: wrap;");
    expect(rule(css, ".stepLabel")).toBe("flex: 1 1 180px; font-size: 15px; color: #1E2A24;");
    expect(rule(css, ".stepDone")).toBe("text-decoration: line-through; color: #3A4740;");
    expect(rule(css, ".stepNow")).toBe("font-weight: 600;");
    expect(rule(css, ".row")).toBe("display: flex; align-items: center; gap: 12px; min-height: 52px; border-top: 1px solid #DDD2BE;");
    expect(rule(css, ".rowLabel")).toBe("flex: 1; color: #1E2A24;");
    expect(rule(css, ".rowValue")).toBe("font-size: 14px;");
    expect(rule(css, ".rowLink")).toBe("min-width: 44px; min-height: 44px; display: flex; align-items: center; justify-content: center; color: var(--frame-primary);");
    expect(rule(css, ".rowLink:hover")).toBe("color: #163A2B; text-decoration: none;");
    expect(rule(css, ".mono")).toBe("font-family: var(--font-mono);");
  });

  it("places the tour card as the phone and computer tours do, and rings with the seal's metal", () => {
    const [phone, computer] = css.split("@media (min-width: 800px)");
    expect(rule(phone, ".tour")).toBe(
      "position: fixed; left: 12px; right: 12px; bottom: 84px; z-index: 21; background: var(--frame-text); border: 1px solid #DDD2BE; border-radius: 2px; padding: 18px; box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 12px 32px rgba(30,42,36,.22);",
    );
    expect(rule(computer, ".tour")).toBe("left: auto; right: 32px; bottom: 32px; width: 360px;");
    expect(rule(css, ".tourSkip")).toBe("font-size: 14px; min-height: 44px; display: flex; align-items: center; color: var(--frame-primary);");
    expect(rule(css, ".tourSkip:hover")).toBe("color: #163A2B; text-decoration: none;");
    expect(rule(css, ".tour:focus")).toBe("outline: none;");
    expect(rule(css, ".tourHead")).toBe("display: flex; justify-content: space-between; align-items: center;");
    expect(rule(css, ".tourBody")).toBe("font-size: 14px; line-height: 1.5;");
    expect(rule(read("components/owner/OwnerPage.module.css"), ".btn:hover")).toBe("text-decoration: none;");
    expect(rule(css, ".tourTitle")).toBe("font: 400 24px/1.1 var(--font-display); color: #1E2A24;");
    expect(rule(css, ".tourStops")).toBe("list-style: none; margin: 0; padding: 8px 0 0; border-top: 1px solid #DDD2BE; display: flex; flex-direction: column; gap: 4px;");
    expect(rule(css, ".tourStop")).toBe("display: flex; align-items: center; gap: 8px; font-size: 13px; color: #3A4740; font-weight: 400;");
    expect(rule(css, ".tourStopNow")).toBe("color: #1E2A24; font-weight: 600;");
    expect(rule(css, ".tourFoot")).toBe("display: flex; justify-content: flex-end; gap: 8px;");
    expect(rule(css, ".ring")).toBe("outline: 3px solid var(--frame-metal); outline-offset: 4px;");
    expect(rule(frame, ".ring")).toBe("outline: 3px solid var(--frame-metal); outline-offset: 4px;");
  });
});

describe("the first-visit Overview's icons", () => {
  it("fills only the done steps' ticks, and colours the current step's ring", () => {
    render(
      <TodoList
        ring={false}
        steps={[
          { label: "Make your store", done: true, href: null },
          { label: "Add your first product", done: false, href: "/p" },
          { label: "Share your store", done: false, href: "/s" },
        ]}
      />,
    );
    const done = screen.getByText("check_circle");
    expect(done.style.fontVariationSettings).toMatch(/["']FILL["'] 1/);
    expect(done.style.color).toBe("var(--frame-primary)");
    const now = screen.getByText("radio_button_checked");
    expect(now.style.fontVariationSettings).toMatch(/["']FILL["'] 0/);
    expect(now.style.color).toBe("var(--frame-primary)");
    expect(screen.getByText("radio_button_unchecked").style.color).toBe("rgb(58, 71, 64)");
    expect(screen.getByRole("link", { name: "Start" })).toHaveAttribute("href", "/p");
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/s");
  });

  it("draws the tour's stops at 18px", () => {
    render(<TourCard stop={2} hrefFor={(n) => `?tour=${n}`} closeHref="/o" />);
    for (const name of ["check_circle", "radio_button_checked", "radio_button_unchecked"]) {
      expect(screen.getByText(name).style.fontSize).toBe("18px");
    }
    expect(screen.getByRole("dialog", { name: "Quick tour, stop 2 of 3" })).toBeInTheDocument();
  });
});
