// Build plan step 3, Settings, Look's extra states in the browser, and their
// styles value by value against TH-look-off, TH-look-saved, TH-look-custom,
// TH-look-logo, TH-look-logo-error, TH-look-fonts, TH-look-save-error and
// TH-look-focus, phone and computer.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LookForm, type LookFormProps } from "@/app/dashboard/[slug]/settings/look/LookForm";
import { previewItems, savedLook, swatches } from "@/lib/dashboard/look-shared";

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(cleanup);

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
const rule = (src: string, sel: string) =>
  (src.match(new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}\\s*\\{([^}]*)\\}`))?.[1] ?? "").replace(/\s+/g, " ").trim();
const css = read("app/dashboard/[slug]/settings/look/Look.module.css");

const grocery = savedLook({ colorPrimary: "#3E5A1E", colorAccent: "#E0892B", colorBackground: "#F5F2E8", fontPairing: "classic" });

function renderLook(over: Partial<LookFormProps> = {}) {
  const props: LookFormProps = {
    saved: grocery,
    swatches: swatches(grocery),
    storeName: "Kgosi demo: Grocery",
    items: previewItems([]),
    dashboardOn: true,
    logo: null,
    justSaved: false,
    action: vi.fn(async () => ({ error: null })),
    switchAction: vi.fn(async () => {}),
    logoUploadUrl: "/dashboard/grocery/settings/look/logo",
    lookPath: "/dashboard/grocery/settings/look",
    removeLogoAction: vi.fn(async () => {}),
    ...over,
  };
  return { ...render(<LookForm {...props} />), props };
}
const panelText = (c: HTMLElement) => [...c.querySelectorAll("section")][0].textContent;
const previewBar = () => screen.getByText("Kgosi demo: Grocery").parentElement as HTMLElement;

describe("TH-look-off", () => {
  it("the switch is off, the panel in Kgosi's colours, the preview in the store's", () => {
    const { container } = renderLook({ dashboardOn: false });
    const sw = screen.getByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(sw.className).toContain("switchOff");
    expect(panelText(container)).toBe(
      "Your dashboardYour Kgosi dashboard uses Kgosi’s own colours. Turn this on to use your store’s colours instead.Main colour#1F4D3A · Kgosi forestAccent#B8954F · Kgosi brassBackground#F3EEE4 · Kgosi bonecheck_circleYour store keeps its own colours. Only your dashboard uses Kgosi’s.",
    );
    expect(previewBar().style.background).toBe("rgb(62, 90, 30)");
  });
});

describe("TH-look-fallback's Use Kgosi colours instead", () => {
  it("shows only when the dashboard darkened the colour", () => {
    const sun = savedLook({ colorPrimary: "#E7B83A", colorAccent: "#E7B83A", colorBackground: "#FFFDF5", fontPairing: "classic" });
    renderLook({ saved: sun, swatches: swatches(sun) });
    expect(screen.getByRole("button", { name: "Use Kgosi colours instead" }).getAttribute("type")).toBe("submit");
    cleanup();
    renderLook();
    expect(screen.queryByRole("button", { name: "Use Kgosi colours instead" })).toBeNull();
  });
});

describe("TH-look-custom", () => {
  it("the sixth swatch opens three code fields, and the panel and preview follow good codes", () => {
    const { container } = renderLook();
    expect(screen.queryByText("Type a colour code, like the ones in your brand guide.")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Custom colours" }));
    expect(screen.getByText("Type a colour code, like the ones in your brand guide.")).toBeTruthy();
    const main = screen.getByRole("textbox", { name: "Main colour, colour code" }) as HTMLInputElement;
    expect(main.value).toBe("#3E5A1E");
    expect(main.getAttribute("pattern")).toBe("#[0-9A-Fa-f]{6}");
    fireEvent.change(main, { target: { value: "#7A2E4A" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Accent, colour code" }), { target: { value: "#D9A441" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Background, colour code" }), { target: { value: "#FBF6EE" } });
    expect(panelText(container)).toContain("Main colour#7A2E4AAccent#D9A441Background#FBF6EE");
    expect(panelText(container)).toContain("Light text on your main colour reads at 8.4 to 1.");
    expect(previewBar().style.background).toBe("rgb(122, 46, 74)");
    // A code that isn't finished leaves the saved colour in place.
    fireEvent.change(main, { target: { value: "#7A2" } });
    expect(panelText(container)).toContain("Main colour#3E5A1E");
  });
});

describe("TH-look-fonts", () => {
  it("opens the list in each choice's own fonts, picks one and closes", () => {
    renderLook();
    const button = screen.getByRole("button", { name: /Fonts/ });
    expect(button.textContent).toBe("Instrument Serif and Archivoexpand_more");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.textContent).toContain("expand_less");
    expect(button.style.borderColor).toBe("rgb(62, 90, 30)");
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Instrument Serif and Archivocheck", "Archivo", "JetBrains Mono and Archivo"]);
    expect(options.map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect((options[0].firstChild as HTMLElement).className).toContain("font_classic");
    fireEvent.click(options[1]);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect((document.querySelector('input[name="font"]') as HTMLInputElement).value).toBe("modern");
  });

  it("works from the keyboard", () => {
    renderLook();
    const button = screen.getByRole("button", { name: /Fonts/ });
    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(button, { key: "ArrowDown" });
    fireEvent.keyDown(button, { key: "ArrowDown" });
    fireEvent.keyDown(button, { key: "ArrowUp" });
    expect((document.querySelector('input[name="font"]') as HTMLInputElement).value).toBe("mono");
    fireEvent.keyDown(button, { key: "Enter" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.keyDown(button, { key: "ArrowDown" });
    fireEvent.keyDown(button, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.keyDown(button, { key: "a" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("TH-look-logo and TH-look-logo-error", () => {
  const logo = { src: "/api/logos/s1?v=1", name: "grocery-logo.svg", size: 18 * 1024, mime: "image/svg+xml" };

  it("shows the chosen logo with its name and size, and in the preview", () => {
    renderLook({ logo });
    expect(screen.getByRole("img", { name: "Your logo" }).getAttribute("src")).toBe(logo.src);
    expect(screen.getByText("grocery-logo.svg")).toBeTruthy();
    expect(screen.getByText("SVG · 18 KB")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change logo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" }).getAttribute("form")).toBe("look-logo-remove");
    expect(previewBar().querySelector("img")?.getAttribute("src")).toBe(logo.src);
  });

  it("says a file can't be used before sending it, and sends one that can", () => {
    const { props } = renderLook();
    const input = screen.getByLabelText("Logo file") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Choose logo" }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [new File(["GIF"], "a.gif", { type: "image/gif" })] } });
    expect(screen.getByRole("alert").textContent).toBe("errorThat file can’t be used. Choose a PNG or SVG under 1 MB.");
    expect(screen.getByRole("alert").parentElement?.className).toContain("dropError");
    const submit = vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
    fireEvent.change(input, { target: { files: [new File(["<svg/>"], "a.svg", { type: "image/svg+xml" })] } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(submit).toHaveBeenCalled();
    submit.mockClear();
    fireEvent.change(input, { target: { files: [] } });
    expect(submit).not.toHaveBeenCalled();
    expect(props.lookPath).toBe("/dashboard/grocery/settings/look");
  });

  it("sends the file to the logo route and opens Look again once it's kept", async () => {
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    renderLook();
    const input = screen.getByLabelText("Logo file") as HTMLInputElement;
    const f = new File(["<svg/>"], "my logo.svg", { type: "image/svg+xml" });
    fireEvent.change(input, { target: { files: [f] } });
    await act(async () => {
      fireEvent.submit(document.getElementById("look-logo") as HTMLFormElement);
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/dashboard/grocery/settings/look/logo");
    expect(init.method).toBe("POST");
    // jsdom keeps no file in the input, so only the headers are checked here.
    expect(typeof (init.headers as Record<string, string>)["X-Logo-Name"]).toBe("string");
    expect(init.credentials).toBe("same-origin");
    expect(router.replace).toHaveBeenCalledWith("/dashboard/grocery/settings/look");
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("shows the server's refusal too, and a failed send", async () => {
    for (const fetchMock of [vi.fn(async () => new Response('{"error":"logo"}', { status: 400 })), vi.fn(async () => Promise.reject(new Error("offline")))]) {
      vi.stubGlobal("fetch", fetchMock);
      renderLook({ logo });
      await act(async () => {
        fireEvent.submit(document.getElementById("look-logo") as HTMLFormElement);
      });
      expect(screen.getByRole("alert").textContent).toContain("That file can’t be used.");
      expect(screen.queryByText("grocery-logo.svg")).toBeNull();
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});

describe("TH-look-save-error and TH-look-saved", () => {
  it("a failed save shows the banner and keeps the picks", async () => {
    const action = vi.fn(async () => ({ error: "save" as const }));
    const { container } = renderLook({ action });
    fireEvent.click(screen.getByRole("radio", { name: "Indigo" }));
    await act(async () => {
      fireEvent.submit(screen.getByRole("radiogroup").closest("form") as HTMLFormElement);
    });
    expect(action).toHaveBeenCalled();
    const [, sent] = action.mock.calls[0] as unknown as [unknown, FormData];
    expect(sent.get("primary")).toBe("#2F4A6B");
    expect(sent.get("font")).toBe("classic");
    expect(screen.getByRole("alert").textContent).toBe(
      "errorYour look wasn’t savedSomething went wrong on our side. Your choices are still here, so try Save look again in a moment.",
    );
    expect((screen.getByRole("radio", { name: "Indigo" }) as HTMLInputElement).checked).toBe(true);
    expect(panelText(container)).toContain("Main colour#2F4A6B");
  });

  it("Look saved after a save", () => {
    renderLook({ justSaved: true });
    expect(screen.getByRole("status").textContent).toBe("check_circleLook saved");
  });
});

describe("the states' styles", () => {
  it("draws the switch off, the banner and the toast as drawn", () => {
    expect(rule(css, ".switchOff")).toBe("background: #CBBC9E; justify-content: flex-start;");
    expect(rule(css, ".banner")).toBe("display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; padding: 16px; background: #8C2F23; color: #F3EEE4; border-radius: 2px;");
    expect(rule(css, ".bannerText")).toBe("display: flex; flex-direction: column; gap: 4px; flex: 1 1 220px;");
    expect(rule(css, ".bannerTitle")).toBe("font-weight: 600; font-size: 15px;");
    expect(rule(css, ".bannerBody")).toBe("font-size: 14px; line-height: 1.5;");
    expect(rule(css, ".toast")).toBe(
      "position: fixed; left: 50%; bottom: 88px; transform: translateX(-50%); z-index: 30; display: flex; align-items: center; gap: 10px; padding: 12px 16px; max-width: calc(100% - 32px); box-sizing: border-box; background: #1E2A24; color: #F3EEE4; border-radius: 2px; font-size: 14px; box-shadow: 0 8px 24px rgba(30,42,36,.25);",
    );
    expect(css).toMatch(/@media \(min-width: 800px\) \{\s*\.toast \{ left: auto; right: 32px; bottom: 32px; transform: none; \}/);
  });

  it("draws the codes, the fonts list, the logo and the focus ring as drawn", () => {
    expect(rule(css, ".codes")).toBe("display: flex; flex-direction: column; gap: 10px;");
    expect(rule(css, ".codesLead")).toBe("font-size: 13px; line-height: 1.5;");
    expect(rule(css, ".codeRow")).toBe("display: flex; flex-wrap: wrap; gap: 12px;");
    expect(rule(css, ".codeField")).toBe("flex: 1 1 120px; min-width: 0;");
    expect(rule(css, ".codeBox")).toBe(
      "display: flex; gap: 8px; align-items: center; min-height: 44px; padding: 0 12px; border: 1px solid #CBBC9E; border-radius: 2px; background: var(--look-panel, var(--frame-text)); box-sizing: border-box;",
    );
    expect(rule(css, ".codeDot")).toBe("width: 20px; height: 20px; border-radius: 50%; border: 1px solid #CBBC9E; flex: none;");
    expect(rule(css, ".codeInput")).toBe("flex: 1; min-width: 0; border: none; background: transparent; font: 14px var(--font-mono); color: #1E2A24; outline: none;");
    expect(rule(css, ".options")).toBe(
      "list-style: none; margin: 0; padding: 0; border: 1px solid #CBBC9E; border-radius: 2px; background: var(--look-panel, var(--frame-text)); box-shadow: 0 8px 24px rgba(30,42,36,.12);",
    );
    expect(rule(css, ".option")).toBe("display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border-top: 1px solid #DDD2BE; color: #1E2A24; cursor: pointer;");
    expect(rule(css, ".optionOn")).toBe("background: #ECE5D8;");
    expect(rule(css, ".font_classic")).toBe("flex: 1; font: 400 18px var(--font-display);");
    expect(rule(css, ".font_modern")).toBe("flex: 1; font: 500 15px var(--font-sans);");
    expect(rule(css, ".font_mono")).toBe("flex: 1; font: 500 14px var(--font-mono);");
    expect(rule(css, ".dropError")).toBe("border: 2px dashed #8C2F23;");
    expect(rule(css, ".dropAlert")).toBe("display: flex; align-items: center; gap: 6px; font-size: 13px; color: #8C2F23; font-weight: 500;");
    expect(rule(css, ".logoRow")).toBe("border: 1px solid #CBBC9E; border-radius: 2px; padding: 16px; display: flex; align-items: center; gap: 16px; flex-wrap: wrap; background: #ECE5D8;");
    expect(rule(css, ".logoImage")).toBe("width: 64px; height: 64px; border-radius: 50%; flex: none; object-fit: cover; display: block;");
    expect(rule(css, ".logoText")).toBe("display: flex; flex-direction: column; gap: 2px; flex: 1 1 140px; min-width: 0;");
    expect(rule(css, ".logoSize")).toBe("font: 12px var(--font-mono); color: #3A4740;");
    expect(rule(css, ".logoButtons")).toBe("display: flex; gap: 8px; flex-wrap: wrap;");
    expect(rule(css, ".swatchInput:focus-visible + .swatchDot")).toBe("outline: 2px solid #1E2A24; outline-offset: 2px;");
  });
});

describe("the panels' background, value by value with TH-look-off and TH-look-custom", () => {
  it("off, Your dashboard is Kgosi's bone and Colour and Preview keep the store's background", () => {
    const { container } = renderLook({ dashboardOn: false });
    const [dash, colour, preview] = [...container.querySelectorAll("section")];
    expect(dash.style.getPropertyValue("--look-panel")).toBe("");
    expect(colour.style.getPropertyValue("--look-panel")).toBe("#F5F2E8");
    expect(preview.style.getPropertyValue("--look-panel")).toBe("#F5F2E8");
    expect(rule(css, ".panel")).toContain("background: var(--look-panel, var(--frame-text));");
  });

  it("on, every panel follows the background being picked", () => {
    const { container } = renderLook({ saved: { ...grocery, primary: "custom", accent: "#D9A441", background: "#FBF6EE" } as typeof grocery });
    for (const s of [...container.querySelectorAll("section")]) expect(s.style.getPropertyValue("--look-panel")).toBe("#FBF6EE");
  });
});
