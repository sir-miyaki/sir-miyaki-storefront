// Build plan step 3, Settings, Look: the page's state at e2e/platform.spec.ts
// line 169 (custom colours, the Archivo font and a saved SVG logo) rendered on
// the server and hydrated in jsdom, with no thrown error and no mismatch; and
// Save look as a plain form action.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { LookForm, type LookFormProps } from "@/app/dashboard/[slug]/settings/look/LookForm";
import { previewItems, savedLook, swatches } from "@/lib/dashboard/look-shared";
import { logoSizeLabel } from "@/lib/dashboard/logo-check";

const router = { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
afterEach(cleanup);

// What page.tsx builds once the e2e owner saved #7A2E4A/#D9A441/#FBF6EE with
// Archivo and kept candle-logo.svg (logoInfo's row: name, size, mime, updatedAt).
const saved = savedLook({ colorPrimary: "#7a2e4a", colorAccent: "#D9A441", colorBackground: "#FBF6EE", fontPairing: "modern" });
const info = { name: "candle-logo.svg", size: 128, mime: "image/svg+xml", updatedAt: new Date("2026-12-28T10:00:00Z") };
const logoUrl = "/api/logos/store1?v=1767000000000";

function props(over: Partial<LookFormProps> = {}): LookFormProps {
  return {
    saved,
    swatches: swatches(saved),
    storeName: "Rooibos Candles",
    items: previewItems([{ name: "Rooibos Candle", priceCents: 25000, imageUrl: null } as never]),
    dashboardOn: true,
    logo: { src: logoUrl, name: info.name, size: info.size, mime: info.mime },
    justSaved: false,
    action: vi.fn(async () => ({ error: null })),
    switchAction: vi.fn(async () => ({ error: null })),
    logoUploadUrl: "/dashboard/s/settings/look/logo",
    lookPath: "/dashboard/s/settings/look",
    removeLogoAction: vi.fn(async () => ({ error: null })),
    ...over,
  };
}

describe("Look with a saved SVG logo, custom colours and Archivo (e2e line 169)", () => {
  for (const justSaved of [false, true]) {
    it(`renders on the server and hydrates with no error or mismatch${justSaved ? " (?saved=1)" : ""}`, async () => {
      const p = props({ justSaved });
      const html = renderToString(<LookForm {...p} />);
      expect(html).toContain("SVG · 1 KB");
      expect(html).toContain("candle-logo.svg");
      const box = document.createElement("div");
      box.innerHTML = html;
      document.body.appendChild(box);
      const errors: unknown[] = [];
      const spy = vi.spyOn(console, "error").mockImplementation((...a) => errors.push(a));
      await act(async () => {
        hydrateRoot(box, <LookForm {...p} />, { onRecoverableError: (e) => errors.push(e), onCaughtError: (e) => errors.push(e), onUncaughtError: (e) => errors.push(e) });
      });
      spy.mockRestore();
      box.remove();
      expect(errors).toEqual([]);
    });
  }

  it("the size label is the same wherever it's worked out", () => {
    expect(logoSizeLabel("image/svg+xml", 128)).toBe("SVG · 1 KB");
    expect(logoSizeLabel("image/png", 2048)).toBe("PNG · 2 KB");
  });
});

describe("Save look is a form action", () => {
  it("a right code is sent by the form's action, and Saving… shows while it runs", async () => {
    let finish: (v: { error: null }) => void = () => {};
    const action = vi.fn((_prev: unknown, _form: FormData) => new Promise<{ error: null }>((r) => (finish = r)));
    const { container } = render(<LookForm {...props({ logo: null, action })} />);
    const form = container.querySelector("form:not([hidden]) input[name='font']")!.closest("form")!;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save look" }));
    });
    expect(action).toHaveBeenCalledTimes(1);
    const data = action.mock.calls[0][1];
    expect(data.get("primary")).toBe(saved.primary);
    expect(data.get("font")).toBe("modern");
    expect(form).toBeTruthy();
    expect(screen.getByRole("button", { name: /Saving…/ }).getAttribute("aria-disabled")).toBe("true");
    await act(async () => finish({ error: null }));
    expect(screen.getByRole("button", { name: "Save look" })).toBeTruthy();
  });

  it("a wrong code stops the submit and shows TH-look-code-error, nothing is sent", async () => {
    const action = vi.fn(async () => ({ error: null }));
    render(<LookForm {...props({ logo: null, action })} />);
    fireEvent.click(screen.getByRole("radio", { name: "Custom colours" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Accent, colour code" }), { target: { value: "#12" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save look" }));
    });
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Use # and 6 letters or numbers");
    expect(document.activeElement?.getAttribute("name")).toBe("customAccent");
  });

  it("a failed save shows the red banner and keeps the picks", async () => {
    const action = vi.fn(async () => ({ error: "save" as const }));
    render(<LookForm {...props({ logo: null, action })} />);
    fireEvent.click(screen.getByRole("radio", { name: "Clay" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save look" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("Your look wasn’t saved");
    expect((screen.getByRole("radio", { name: "Clay" }) as HTMLInputElement).checked).toBe(true);
    // Reset still puts the saved look back afterwards.
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect((screen.getByRole("radio", { name: "Clay" }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole("radio", { name: "Pink, your colour" }) as HTMLInputElement).checked).toBe(true);
  });
});
