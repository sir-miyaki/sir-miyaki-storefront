// Build plan step 3, Settings, Look's extra states in the browser, and their
// styles value by value against TH-look-off, TH-look-saved, TH-look-custom,
// TH-look-logo, TH-look-logo-error, TH-look-fonts, TH-look-save-error and
// TH-look-focus, TH-look-code-error, TH-look-logo-error-shown,
// TH-look-uploading and TH-look-saving, phone and computer.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LookForm, type LookFormProps } from "@/app/dashboard/[slug]/settings/look/LookForm";
import { previewItems, savedLook, swatches } from "@/lib/dashboard/look-shared";

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(cleanup);
// A kept logo loads the Look page afresh (window.location.assign).
const assign = vi.fn();
const realLocation = window.location;
beforeAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: { ...realLocation, assign } });
});
afterAll(() => {
  Object.defineProperty(window, "location", { configurable: true, value: realLocation });
});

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
    switchAction: vi.fn(async () => ({ error: null })),
    logoUploadUrl: "/dashboard/grocery/settings/look/logo",
    lookPath: "/dashboard/grocery/settings/look",
    removeLogoAction: vi.fn(async () => ({ error: null })),
    ...over,
  };
  return { ...render(<LookForm {...props} />), props };
}
interface FakeXhr {
  url: string;
  method: string;
  headers: Record<string, string>;
  progress: (loaded: number, total: number) => void;
  finish: () => void;
  fail: (how: "error" | "abort") => void;
}
/** Stands in for XMLHttpRequest, which the logo upload uses for its progress. */
function fakeXhr(status: number): FakeXhr[] {
  const sent: FakeXhr[] = [];
  class X {
    status = 0;
    withCredentials = false;
    upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    rec: FakeXhr = { url: "", method: "", headers: {}, progress: () => {}, finish: () => {}, fail: () => {} };
    open(method: string, url: string) {
      this.rec.method = method;
      this.rec.url = url;
    }
    setRequestHeader(k: string, v: string) {
      this.rec.headers[k] = v;
    }
    send() {
      this.rec.progress = (loaded, total) => this.upload.onprogress?.({ lengthComputable: true, loaded, total });
      this.rec.finish = () => {
        this.status = status;
        this.onload?.();
      };
      this.rec.fail = (how) => (how === "error" ? this.onerror?.() : this.onabort?.());
      sent.push(this.rec);
    }
  }
  vi.stubGlobal("XMLHttpRequest", X);
  return sent;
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
    // A code that isn't finished keeps the last right code in place (TH-look-code-error).
    fireEvent.change(main, { target: { value: "#7A2" } });
    expect(panelText(container)).toContain("Main colour#7A2E4A");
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

  it("says a file can't be used before sending it", () => {
    const sent = fakeXhr(200);
    renderLook();
    const input = screen.getByLabelText("Logo file") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Choose logo" }));
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [new File(["GIF"], "a.gif", { type: "image/gif" })] } });
    expect(screen.getByRole("alert").textContent).toBe("errorThat file can’t be used. Choose a PNG or SVG under 1 MB.");
    expect(screen.getByRole("alert").parentElement?.className).toContain("dropError");
    fireEvent.change(input, { target: { files: [] } });
    expect(sent).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it("TH-look-uploading: the file name, how far it has got, Change logo paused; then Look opens again", async () => {
    const sent = fakeXhr(200);
    renderLook({ logo });
    const input = screen.getByLabelText("Logo file") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["<svg/>"], "my logo.svg", { type: "image/svg+xml" })] } });
    });
    const xhr = sent[0];
    expect(xhr.url).toBe("/dashboard/grocery/settings/look/logo");
    expect(xhr.method).toBe("POST");
    expect(xhr.headers["X-Logo-Name"]).toBe("my%20logo.svg");
    expect(xhr.headers["Content-Type"]).toBe("image/svg+xml");
    expect(screen.getByRole("status").textContent).toBe("Uploading… 0%");
    act(() => xhr.progress(60, 100));
    expect(screen.getByText("my logo.svg")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Uploading… 60%");
    const bar = screen.getByRole("progressbar", { name: "Uploading your logo" });
    expect(bar.getAttribute("aria-valuenow")).toBe("60");
    expect((bar.firstElementChild as HTMLElement).style.width).toBe("60%");
    expect((bar.firstElementChild as HTMLElement).style.background).toBe("rgb(62, 90, 30)");
    const change = screen.getByRole("button", { name: "Change logo" });
    expect(change.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(change);
    expect(click).not.toHaveBeenCalled();
    act(() => xhr.progress(5, 0));
    expect(screen.getByRole("status").textContent).toBe("Uploading… 60%");
    await act(async () => xhr.finish());
    expect(assign).toHaveBeenCalledWith("/dashboard/grocery/settings/look");
    expect(router.replace).not.toHaveBeenCalled();
    // TH-look-uploading stays until the fresh page arrives.
    expect(screen.getByText("my logo.svg")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Uploading… 60%");
    expect(screen.queryByRole("alert")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("TH-look-uploading-first: accent circle, name, progress, and no Change logo or Remove", async () => {
    const sent = fakeXhr(200);
    renderLook();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Logo file"), { target: { files: [new File(["<svg/>"], "a.svg", { type: "image/svg+xml" })] } });
    });
    act(() => sent[0].progress(60, 100));
    const name = screen.getByText("a.svg");
    expect(name.parentElement?.className).toContain("logoTextFirst");
    const row = name.parentElement?.parentElement as HTMLElement;
    expect(row.className).toContain("logoRow");
    expect(row.children).toHaveLength(2);
    const circle = row.firstElementChild as HTMLElement;
    expect(circle.getAttribute("aria-hidden")).toBe("true");
    expect(circle.className).toContain("logoImage");
    expect(circle.style.background).not.toBe("");
    expect(screen.getByRole("status").textContent).toBe("Uploading… 60%");
    expect(screen.getByRole("progressbar", { name: "Uploading your logo" }).getAttribute("aria-valuenow")).toBe("60");
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Change logo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Choose logo" })).toBeNull();
    await act(async () => sent[0].finish());
    vi.unstubAllGlobals();
  });

  it("TH-look-logo-error-shown: refused or failed while a logo shows, the old logo stays with the error under it", async () => {
    for (const end of ["refuse", "error", "abort"] as const) {
      const sent = fakeXhr(400);
      renderLook({ logo });
      await act(async () => {
        fireEvent.change(screen.getByLabelText("Logo file"), { target: { files: [new File(["<svg/>"], "b.svg", { type: "image/svg+xml" })] } });
      });
      await act(async () => (end === "refuse" ? sent[0].finish() : sent[0].fail(end)));
      expect(screen.getByRole("alert").textContent).toBe("errorThat file can’t be used. Choose a PNG or SVG under 1 MB. Your current logo stays.");
      expect(screen.getByText("grocery-logo.svg")).toBeTruthy();
      expect(screen.getByText("SVG · 18 KB")).toBeTruthy();
      expect(screen.getByRole("img", { name: "Your logo" })).toBeTruthy();
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("without a logo, a refused file shows TH-look-logo-error", async () => {
    const sent = fakeXhr(400);
    renderLook();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Logo file"), { target: { files: [new File(["<svg/>"], "b.svg", { type: "image/svg+xml" })] } });
    });
    await act(async () => sent[0].finish());
    expect(screen.getByRole("alert").parentElement?.className).toContain("dropError");
    vi.unstubAllGlobals();
  });
});

describe("TH-look-code-error", () => {
  it("a wrong code turns its field red with the drawn line, and the panels keep its last right code", async () => {
    const action = vi.fn(async () => ({ error: null }));
    const { container } = renderLook({ action });
    fireEvent.click(screen.getByRole("radio", { name: "Custom colours" }));
    const main = screen.getByLabelText("Main colour, colour code");
    fireEvent.change(main, { target: { value: "#7A2E4A" } });
    fireEvent.change(main, { target: { value: "#7A2E4" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.blur(main);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("errorUse # and 6 letters or numbers, like #7A2E4A.");
    expect(main.getAttribute("aria-invalid")).toBe("true");
    expect(main.getAttribute("aria-describedby")).toBe(alert.id);
    expect(main.parentElement?.className).toContain("codeBoxError");
    expect(panelText(container)).toContain("Main colour#7A2E4A");
    const custom = screen.getByRole("radio", { name: "Custom colours" }).nextElementSibling as HTMLElement;
    expect(custom.style.background).toContain("rgb(122, 46, 74)");
    await act(async () => {
      fireEvent.submit(screen.getByRole("radiogroup").closest("form") as HTMLFormElement);
    });
    expect(action).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(main);
    fireEvent.change(main, { target: { value: "#7a2e4b" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(panelText(container)).toContain("Main colour#7A2E4B");
  });

  it("Save look shows every wrong field, and Reset clears them", async () => {
    renderLook();
    fireEvent.click(screen.getByRole("radio", { name: "Custom colours" }));
    fireEvent.change(screen.getByLabelText("Accent, colour code"), { target: { value: "#zz" } });
    await act(async () => {
      fireEvent.submit(screen.getByRole("radiogroup").closest("form") as HTMLFormElement);
    });
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByLabelText("Accent, colour code"));
    fireEvent.reset(screen.getByRole("radiogroup").closest("form") as HTMLFormElement);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the unpicked Custom swatch (canvas 2, every TH-look screen)", () => {
  it("is a dot split into the store's saved colours, whatever swatch is picked", () => {
    renderLook();
    fireEvent.click(screen.getByRole("radio", { name: "Indigo" }));
    const dot = screen.getByRole("radio", { name: "Custom colours" }).nextElementSibling as HTMLElement;
    expect(dot.style.background).toBe("conic-gradient(rgb(62, 90, 30) 0deg, rgb(62, 90, 30) 50%, rgb(224, 137, 43) 0deg, rgb(224, 137, 43) 75%, rgb(245, 242, 232) 0deg)");
    expect(dot.parentElement?.querySelector("input")?.checked).toBe(false);
  });
});

describe("TH-look-saving", () => {
  it("Save look reads Saving… until it's done, and a second press sends nothing", async () => {
    let done: (v: { error: null }) => void = () => {};
    const action = vi.fn(() => new Promise<{ error: null }>((r) => (done = r)));
    renderLook({ action });
    const form = screen.getByRole("radiogroup").closest("form") as HTMLFormElement;
    await act(async () => {
      fireEvent.submit(form);
    });
    const save = screen.getByRole("button", { name: /Saving…/ });
    expect(save.textContent).toBe("progress_activitySaving…");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(save.className).toContain("saving");
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => done({ error: null }));
    expect(screen.getByRole("button", { name: "Save look" }).getAttribute("aria-disabled")).toBeNull();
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
    expect(rule(css, ".codeBoxError")).toBe("border: 2px solid #8C2F23;");
    expect(rule(css, ".progress")).toBe("display: block; height: 4px; background: #DDD2BE; border-radius: 2px;");
    expect(rule(css, ".progressFill")).toBe("display: block; height: 4px; border-radius: 2px;");
    expect(rule(css, ".saving")).toBe("opacity: .7;");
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

describe("each Look press opens its next page as a whole page", () => {
  it("Save look, the switch, Use Kgosi colours instead and Remove load the address they get back; Saving… stays", async () => {
    const look = "/dashboard/grocery/settings/look";
    const sun = savedLook({ colorPrimary: "#E7B83A", colorAccent: "#E7B83A", colorBackground: "#FFFDF5", fontPairing: "classic" });
    const logo = { src: "/api/logos/s?v=1", name: "candle-logo.svg", size: 200, mime: "image/svg+xml" };
    const over = {
      saved: sun,
      swatches: swatches(sun),
      logo,
      action: vi.fn(async () => ({ error: null, target: `${look}?saved=1` })),
      switchAction: vi.fn(async () => ({ error: null, target: look })),
      removeLogoAction: vi.fn(async () => ({ error: null, target: look })),
    };
    // Each press on a fresh page: once one has its next page, the others wait for it.
    renderLook(over);
    assign.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save look" })));
    expect(assign).toHaveBeenLastCalledWith(`${look}?saved=1`);
    expect(screen.getByRole("button", { name: /Saving…/ }).getAttribute("aria-disabled")).toBe("true");
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    expect(over.switchAction).not.toHaveBeenCalled();
    cleanup();
    renderLook(over);
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    expect(over.switchAction).toHaveBeenCalledWith(false, expect.anything(), expect.any(FormData));
    cleanup();
    renderLook(over);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use Kgosi colours instead" })));
    expect(over.switchAction).toHaveBeenCalledTimes(2);
    cleanup();
    renderLook(over);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove" })));
    expect(over.removeLogoAction).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith(look);
  });

  it("the saved look that comes back with the answer starts the form again, and the address still loads", async () => {
    // A save revalidates the page: its new saved look gives the form a new key
    // in the same render as the answer. The answer is kept above that key.
    const look = "/dashboard/grocery/settings/look";
    let view: ReturnType<typeof render> | null = null;
    const clay = savedLook({ colorPrimary: "#8C5A3C", colorAccent: "#8C5A3C", colorBackground: "#F5F2E8", fontPairing: "classic" });
    const props: LookFormProps = {
      saved: grocery,
      swatches: swatches(grocery),
      storeName: "Kgosi demo: Grocery",
      items: previewItems([]),
      dashboardOn: true,
      logo: null,
      justSaved: false,
      action: vi.fn(async () => {
        view!.rerender(<LookForm {...props} saved={clay} swatches={swatches(clay)} />);
        return { error: null, target: `${look}?saved=1` };
      }),
      switchAction: vi.fn(async () => ({ error: null })),
      logoUploadUrl: `${look}/logo`,
      lookPath: look,
      removeLogoAction: vi.fn(async () => ({ error: null })),
    };
    view = render(<LookForm {...props} />);
    assign.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save look" })));
    expect(assign).toHaveBeenCalledWith(`${look}?saved=1`);
    expect(screen.getByRole("button", { name: /Saving…/ })).toBeTruthy();
  });

  it("the answer goes straight to the address, not through React state: re-renders and remounts while it runs don't drop it", async () => {
    // CI: revalidation re-rendered the page while the answer sat in
    // useActionState, and sometimes the next page never loaded.
    const look = "/dashboard/grocery/settings/look";
    const clay = savedLook({ colorPrimary: "#8C5A3C", colorAccent: "#8C5A3C", colorBackground: "#F5F2E8", fontPairing: "classic" });
    const answers: Array<(v: { error: null; target: string }) => void> = [];
    const pending = () => new Promise<{ error: null; target: string }>((r) => answers.push(r));
    const base: LookFormProps = {
      saved: grocery,
      swatches: swatches(grocery),
      storeName: "Kgosi demo: Grocery",
      items: previewItems([]),
      dashboardOn: false,
      logo: null,
      justSaved: false,
      action: vi.fn(pending),
      switchAction: vi.fn(pending),
      logoUploadUrl: `${look}/logo`,
      lookPath: look,
      removeLogoAction: vi.fn(pending),
    };
    // Save look: the form remounts (new key) and the whole tree is put back
    // while the press runs, then the answer lands.
    const view = render(<LookForm {...base} />);
    assign.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save look" })));
    expect(screen.getByRole("button", { name: /Saving…/ }).getAttribute("aria-disabled")).toBe("true");
    view.rerender(<LookForm {...base} saved={clay} swatches={swatches(clay)} />);
    expect(screen.getByRole("button", { name: /Saving…/ })).toBeTruthy();
    view.rerender(<LookForm {...base} saved={clay} swatches={swatches(clay)} dashboardOn />);
    await act(async () => answers[0]({ error: null, target: `${look}?saved=1` }));
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenLastCalledWith(`${look}?saved=1`);
    expect(screen.getByRole("button", { name: /Saving…/ })).toBeTruthy();
    view.unmount();

    // The dashboard switch: the component is thrown away and drawn again
    // before the answer comes; the address still loads.
    const second = render(<LookForm {...base} />);
    assign.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    expect(base.switchAction).toHaveBeenLastCalledWith(true, { error: null }, expect.any(FormData));
    second.rerender(<LookForm {...base} dashboardOn />);
    await act(async () => answers[1]({ error: null, target: look }));
    expect(assign).toHaveBeenCalledWith(look);
  });

  it("sends the pressed button's name and value with the form, as a native post does", async () => {
    const { pressData } = await import("@/app/dashboard/[slug]/settings/look/LookForm");
    const form = document.createElement("form");
    form.innerHTML = '<input name="font" value="classic"><button name="go" value="now">Go</button><button>Plain</button>';
    const [named, plain] = [...form.querySelectorAll("button")];
    expect([...pressData(form, named).entries()]).toEqual([["font", "classic"], ["go", "now"]]);
    expect([...pressData(form, plain).entries()]).toEqual([["font", "classic"]]);
    expect([...pressData(form, null).entries()]).toEqual([["font", "classic"]]);
  });

  it("a press whose call fails shows the save error and frees Save look again", async () => {
    renderLook({ action: vi.fn(async () => Promise.reject(new Error("offline"))) });
    assign.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save look" })));
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Your look wasn’t saved");
    expect(screen.getByRole("button", { name: "Save look" }).getAttribute("aria-disabled")).toBeNull();
  });

  it("a switch press that names no page frees the presses again", async () => {
    const { props } = renderLook({ switchAction: vi.fn(async () => ({ error: null })) });
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    await act(async () => fireEvent.click(screen.getByRole("switch")));
    expect(props.switchAction).toHaveBeenCalledTimes(2);
  });

  it("TH-look-save-error: a failed save names no page, so nothing loads and the picks stay", async () => {
    renderLook({ action: vi.fn(async () => ({ error: "save" as const })) });
    assign.mockClear();
    fireEvent.click(screen.getByRole("radio", { name: "Clay" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save look" })));
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Your look wasn’t saved");
    expect((screen.getByRole("radio", { name: "Clay" }) as HTMLInputElement).checked).toBe(true);
  });
});
