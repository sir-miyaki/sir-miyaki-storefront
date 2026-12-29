// Build plan step 3: Settings, Look in the browser, and its styles value by
// value against TH-look, TH-look-fallback and their phone versions.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LookForm } from "@/app/dashboard/[slug]/settings/look/LookForm";
import { previewItems, savedLook, swatches } from "@/lib/dashboard/look";

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(cleanup);

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const rule = (src: string, sel: string) =>
  (src.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();
const css = read("app/dashboard/[slug]/settings/look/Look.module.css");

const grocery = savedLook({ colorPrimary: "#3E5A1E", colorAccent: "#E0892B", colorBackground: "#F5F2E8", fontPairing: "classic" });

function renderLook() {
  const action = vi.fn(async () => ({ error: null }));
  const utils = render(
    <LookForm
      saved={grocery}
      swatches={swatches(grocery)}
      storeName="Kgosi demo: Grocery"
      items={previewItems([])}
      dashboardOn
      logo={null}
      justSaved={false}
      action={action}
      switchAction={vi.fn(async () => ({ error: null }))}
      logoUploadUrl="/dashboard/grocery/settings/look/logo"
      lookPath="/dashboard/grocery/settings/look"
      removeLogoAction={vi.fn(async () => ({ error: null }))}
    />,
  );
  return { ...utils, action };
}

const dotNotes = (c: HTMLElement) => [...c.querySelectorAll("section")][0].textContent;
const previewBar = () => screen.getByText("Kgosi demo: Grocery").parentElement as HTMLElement;

describe("the Look form", () => {
  it("follows each pick in the Your dashboard panel and the preview, and Reset puts back what's saved", () => {
    const { container } = renderLook();
    expect(dotNotes(container)).toContain("Main colour#3E5A1E");
    expect(previewBar().style.background).toBe("rgb(62, 90, 30)");

    fireEvent.click(screen.getByRole("radio", { name: "Indigo" }));
    expect(dotNotes(container)).toContain("Main colour#2F4A6B");
    expect(previewBar().style.background).toBe("rgb(47, 74, 107)");
    expect((container.querySelector("[role=switch]") as HTMLElement).style.background).toBe("rgb(47, 74, 107)");

    fireEvent.click(screen.getByRole("button", { name: /Fonts/ }));
    fireEvent.click(screen.getByRole("option", { name: "JetBrains Mono and Archivo" }));
    expect(screen.getByText("Kgosi demo: Grocery").style.fontFamily).toBe("var(--font-mono)");

    fireEvent.reset(screen.getByRole("radiogroup").closest("form") as HTMLFormElement);
    expect(dotNotes(container)).toContain("Main colour#3E5A1E");
    expect(screen.getByText("Kgosi demo: Grocery").style.fontFamily).toBe("var(--font-display)");
  });

  it("names every swatch and keeps the saved one picked", () => {
    renderLook();
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((r) => r.getAttribute("aria-label"))).toEqual(["Green, your colour", "Forest", "Ink", "Clay", "Indigo", "Custom colours"]);
    expect(radios.map((r) => r.checked)).toEqual([true, false, false, false, false, false]);
    expect(screen.getByRole("radiogroup", { name: "Main colour" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save look" }).getAttribute("type")).toBe("submit");
    expect(screen.getByRole("button", { name: "Reset" }).getAttribute("type")).toBe("reset");
    expect(screen.getByRole("button", { name: "Choose logo" }).getAttribute("type")).toBe("button");
    expect(screen.getByRole("img", { name: "Preview of your store" })).toBeTruthy();
  });
});

describe("the Look tab's styles", () => {
  it("draws the panels and the Your dashboard panel as TH-look", () => {
    expect(rule(css, ".lead")).toBe("margin: 0; font-size: 14px; line-height: 1.5;");
    expect(rule(css, ".panel")).toBe(
      "background: var(--look-panel, var(--frame-text)); border: 1px solid #DDD2BE; border-radius: 2px; padding: 24px; display: flex; flex-direction: column; gap: 18px;",
    );
    expect(rule(css, ".dashboard")).toBe("gap: 14px;");
    expect(rule(css, ".panelHead")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(css, ".h2")).toBe("margin: 0; font: 400 26px/1.1 var(--font-display); color: #1E2A24;");
    expect(rule(css, ".panelLead")).toBe("margin: 0; font-size: 14px; line-height: 1.5; color: #3A4740;");
    expect(rule(css, ".dashboardHead")).toBe("display: flex; justify-content: space-between; gap: 16px; align-items: flex-start;");
    expect(rule(css, ".switch")).toBe(
      "flex: none; width: 48px; height: 28px; border-radius: 14px; display: inline-flex; align-items: center; padding: 3px; box-sizing: border-box; justify-content: flex-end; border: none; cursor: pointer;",
    );
    expect(rule(css, ".knob")).toBe("width: 22px; height: 22px; border-radius: 11px; background: #FFFDF8;");
    expect(rule(css, ".dots")).toBe("display: flex; flex-wrap: wrap; gap: 20px;");
    expect(rule(css, ".dot")).toBe("display: flex; gap: 12px; align-items: center;");
    expect(rule(css, ".dotColour")).toBe("width: 40px; height: 40px; border-radius: 50%; border: 1px solid #CBBC9E; flex: none;");
    expect(rule(css, ".dotText")).toBe("display: flex; flex-direction: column; gap: 2px;");
    expect(rule(css, ".dotLabel")).toBe("font-size: 14px; color: #1E2A24;");
    expect(rule(css, ".dotNote")).toBe("font-family: var(--font-mono); font-size: 12px; color: #3A4740;");
    expect(rule(css, ".line")).toBe(
      "display: flex; gap: 10px; align-items: flex-start; padding: 10px 0; border-top: 1px solid #DDD2BE; font-size: 14px; line-height: 1.5; color: #1E2A24;",
    );
  });

  it("draws the Colour and Preview panels as TH-look", () => {
    expect(rule(css, ".grid")).toBe("display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 16px;");
    expect(rule(css, ".swatchDot")).toBe("display: block; width: 44px; height: 44px; border-radius: 50%; border: 1px solid #CBBC9E; box-sizing: border-box;");
    expect(rule(css, ".swatchInput:checked + .swatchDot")).toBe("border: 3px solid #1E2A24;");
    expect(rule(css, ".field")).toBe("display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 500; color: #1E2A24;");
    expect(rule(css, ".select")).toContain(
      "min-height: 44px; padding: 0 12px; border: 1px solid #CBBC9E; border-radius: 2px; background: var(--look-panel, var(--frame-text)); font: 15px var(--font-sans); color: #1E2A24; box-sizing: border-box; width: 100%;",
    );
    expect(rule(css, ".drop")).toBe(
      "border: 1px dashed; border-radius: 2px; padding: 20px 16px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; background: #ECE5D8;",
    );
    expect(rule(css, ".dropNote")).toBe("font-size: 13px;");
    expect(rule(css, ".actions")).toBe("display: flex; flex-wrap: wrap; gap: 8px; align-items: center;");
    expect(rule(css, ".save")).toBe("background: var(--look-shade); color: var(--look-text); border: 1px solid var(--look-shade);");
    expect(rule(css, ".preview")).toBe("border: 1px solid #DDD2BE; border-radius: 2px; overflow: hidden;");
    expect(rule(css, ".previewBar")).toBe("display: flex; align-items: center; gap: 10px; padding: 12px 16px;");
    expect(rule(css, ".previewMark")).toBe("width: 28px; height: 28px; border-radius: 50%;");
    expect(rule(css, ".previewName")).toBe("font-size: 20px; font-weight: 400;");
    expect(rule(css, ".previewGrid")).toBe("padding: 16px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;");
    expect(rule(css, ".previewItem")).toBe("display: flex; flex-direction: column; gap: 6px;");
    expect(rule(css, ".previewPhoto")).toBe("aspect-ratio: 1; border-radius: 2px; background: linear-gradient(135deg, #CBBC9E, #E5DCCB);");
    expect(rule(css, ".previewItemName")).toBe("font-size: 13px; color: #1E2A24;");
    expect(rule(css, ".previewPrice")).toBe("font: 12px var(--font-mono);");
  });
});
