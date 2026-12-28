// Build plan step 3: the Overview with figures' styles, value by value against
// TH-overview (computer) and TH-overview-p (phone), with -fallback, -table and
// -allkinds. The store's colours come from the frame's variables.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const rule = (src: string, sel: string) =>
  (src.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();
const css = read("app/dashboard/[slug]/_overview/Figures.module.css");
const [phone, computer] = css.split("@media (min-width: 800px)");

describe("the Overview with figures' styles", () => {
  it("draws the head as TH-overview and TH-overview-p", () => {
    expect(rule(phone, ".head")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(phone, ".title")).toBe("margin: 0; font: 400 40px/1 var(--font-display); color: #1E2A24;");
    expect(rule(computer, ".head")).toBe("flex-direction: row; flex-wrap: wrap; align-items: flex-end; gap: 16px;");
    expect(rule(computer, ".headText")).toBe("display: flex; flex-direction: column; gap: 8px; flex: 1 1 360px;");
    expect(rule(computer, ".title")).toBe("font: 400 48px/1 var(--font-display);");
    expect(rule(phone, ".lead")).toBe("margin: 0; font-size: 15px; line-height: 1.5; color: #3A4740;");
  });

  it("draws the fallback note as TH-overview-fallback", () => {
    expect(rule(phone, ".note")).toBe(
      "display: flex; gap: 12px; align-items: flex-start; padding: 14px 16px; background: var(--frame-text); border: 1px solid var(--frame-primary); border-left: 4px solid var(--frame-primary); border-radius: 2px; color: #1E2A24; font-size: 14px; line-height: 1.5;",
    );
    expect(rule(phone, ".noteLink")).toBe("color: var(--frame-primary); text-decoration: underline; text-underline-offset: 3px;");
    expect(rule(phone, ".noteLink:hover")).toBe("color: #163A2B;");
    expect(rule(phone, ".allLink")).toBe("font-size: 14px; color: var(--frame-primary);");
    expect(rule(phone, ".allLink:hover")).toBe("color: #163A2B;");
    expect(rule(phone, "a.prowTitle:hover")).toBe("color: #1E2A24; text-decoration: none;");
  });

  it("draws the tiles: two by two on a phone, four in a row with icons and sparklines on a computer", () => {
    expect(rule(phone, ".tiles")).toBe("display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;");
    expect(rule(phone, ".tile")).toBe("background: var(--frame-text); border: 1px solid #DDD2BE; border-radius: 2px; padding: 14px; display: flex; flex-direction: column; gap: 8px;");
    expect(rule(phone, ".tileValue")).toBe("font: 400 32px/1 var(--font-display); color: #1E2A24;");
    expect(rule(phone, ".tileLine")).toBe("font-size: 12px; line-height: 1.35;");
    expect(rule(computer, ".tiles")).toBe("display: flex; flex-wrap: wrap; gap: 16px;");
    expect(rule(computer, ".tile")).toBe("padding: 20px; gap: 12px; flex: 1 1 200px;");
    expect(rule(computer, ".tileValue")).toBe("font: 400 44px/1 var(--font-display);");
    expect(rule(computer, ".tileLine")).toBe("font-size: 13px; line-height: normal; color: #3A4740;");
    expect(rule(computer, ".spark")).toBe("display: block; margin-top: 4px;");
    expect(rule(phone, ".tileIcon")).toBe("display: none; color: var(--frame-accent);");
  });

  it("draws the chart, its range, Table and the hover dots as TH-overview and TH-overview-table", () => {
    expect(rule(phone, ".chart")).toBe("background: var(--frame-text); border: 1px solid #DDD2BE; border-radius: 2px; padding: 16px; display: flex; flex-direction: column; gap: 10px;");
    expect(rule(computer, ".chart")).toBe("padding: 24px; gap: 20px;");
    expect(rule(phone, ".chartTotal")).toBe("font: 400 34px/1 var(--font-display); color: #1E2A24;");
    expect(rule(phone, ".bigTotal")).toBe("font: 400 56px/1 var(--font-display); color: #1E2A24;");
    expect(rule(phone, ".badge")).toBe("display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 2px; background: #E5DCCB; color: #1E2A24; font: 500 12px var(--font-sans);");
    expect(rule(phone, ".badgeDown")).toBe("font-size: 14px; color: #8C2F23;");
    expect(rule(phone, ".ranges")).toBe("display: inline-flex; border: 1px solid #CBBC9E; border-radius: 2px; overflow: hidden;");
    expect(rule(phone, ".range + .range")).toBe("border-left: 1px solid #CBBC9E;");
    expect(rule(phone, ".tableWrap")).toBe("max-height: 360px; overflow-y: auto; border: 1px solid #DDD2BE; border-radius: 2px;");
    expect(rule(phone, ".t thead th")).toContain("background: #E5DCCB; padding: 12px 16px; border-bottom: 1px solid #CBBC9E;");
    expect(rule(phone, ".dot, .guide")).toBe("opacity: 0; transition: opacity .12s;");
    expect(rule(phone, ".pt:hover .dot, .pt:hover .guide")).toBe("opacity: 1;");
    expect(rule(phone, ".grid")).toBe("stroke: #DDD2BE; stroke-width: 1; stroke-dasharray: 2 4;");
    expect(rule(phone, ".stopTopChart")).toBe("stop-color: var(--frame-primary); stop-opacity: .22;");
  });

  it("draws Needs you today and its tags as TH-overview-allkinds", () => {
    expect(rule(phone, ".prow")).toBe("padding: 14px 16px; border-top: 1px solid #DDD2BE; display: flex; flex-direction: column; gap: 8px;");
    expect(rule(phone, ".row")).toBe("display: flex; flex-wrap: wrap; align-items: center; gap: 16px; padding: 16px 20px; border-top: 1px solid #DDD2BE;");
    expect(rule(phone, ".rowText")).toBe("flex: 1 1 240px; display: flex; flex-direction: column; gap: 4px;");
    expect(rule(phone, ".tagPaid")).toBe("background: var(--frame-primary); color: var(--frame-text);");
    expect(rule(phone, ".tagAttention")).toBe("background: var(--frame-accent); color: #1E2A24;");
    expect(rule(phone, ".tagTrial")).toBe("background: transparent; color: var(--frame-primary); border: 1px solid var(--frame-primary);");
    expect(rule(phone, ".tagWaiting")).toBe("background: #E5DCCB; color: #1E2A24;");
    expect(rule(phone, ".h2")).toBe("margin: 0; font: 400 24px/1.1 var(--font-display); color: #1E2A24;");
    expect(rule(computer, ".h2")).toBe("font-size: 26px;");
    expect(rule(computer, ".needsHead")).toBe("padding: 20px;");
  });
});
