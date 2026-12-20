// Build plan step 1, the colours of the shared dashboard and CRM frame. Each
// case is one approved design's colours, copied from the design file.
import { describe, expect, it } from "vitest";
import { KGOSI_FRAME_COLOURS, frameColours } from "@/lib/platform/frame-colours";

describe("frameColours", () => {
  it("gives a store on Kgosi's own colours the Kgosi palette (OO-first, OS-details, FD-saved)", () => {
    const c = frameColours({ colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#F3EEE4" });
    expect(c).toEqual({ primary: "#1F4D3A", hover: "#2A6249", text: "#F3EEE4", accent: "#D4B97A", metal: "#B8954F" });
    expect(c).toBe(KGOSI_FRAME_COLOURS);
  });

  it("reads Kgosi's colours in any letter case, and treats missing or broken values as Kgosi's", () => {
    expect(frameColours({ colorPrimary: "#1f4d3a", colorAccent: "#b8954f", colorBackground: "#f3eee4" })).toBe(KGOSI_FRAME_COLOURS);
    expect(frameColours({ colorPrimary: null, colorAccent: undefined, colorBackground: "" })).toBe(KGOSI_FRAME_COLOURS);
    expect(frameColours({ colorPrimary: "red", colorAccent: "#B8954", colorBackground: "#F3EEE4" })).toBe(KGOSI_FRAME_COLOURS);
  });

  it("uses the Grocery store's own colours and hover (TH-overview)", () => {
    expect(
      frameColours({ colorPrimary: "#3E5A1E", colorPrimaryHover: "#4C6B27", colorAccent: "#E0892B", colorBackground: "#F5F2E8" }),
    ).toEqual({ primary: "#3E5A1E", hover: "#4C6B27", text: "#F5F2E8", accent: "#E0892B", metal: "#E0892B" });
  });

  it("uses the Beauty store's own colours and hover (TH-overview-beauty)", () => {
    expect(
      frameColours({ colorPrimary: "#3D3A5C", colorPrimaryHover: "#4D4A70", colorAccent: "#C98F8F", colorBackground: "#F6F1EE" }),
    ).toEqual({ primary: "#3D3A5C", hover: "#4D4A70", text: "#F6F1EE", accent: "#C98F8F", metal: "#C98F8F" });
  });

  it("uses the darker shade for a colour too light to read (TH-overview-fallback, TH-look-fallback-p)", () => {
    expect(frameColours({ colorPrimary: "#E7B83A", colorAccent: "#E7B83A", colorBackground: "#FFFDF5" })).toEqual({
      primary: "#8A6E22",
      hover: "#876C21",
      text: "#FFFDF5",
      accent: "#E7B83A",
      metal: "#E7B83A",
    });
  });

  it("sends a store on Kgosi's colours with its own hover through the readability check", () => {
    expect(
      frameColours({ colorPrimary: "#1F4D3A", colorPrimaryHover: "#2A6249", colorAccent: "#B8954F", colorBackground: "#F3EEE4" }),
    ).toEqual({ primary: "#1F4D3A", hover: "#2A6249", text: "#F3EEE4", accent: "#B8954F", metal: "#B8954F" });
  });

  it("changes as soon as one colour differs from Kgosi's, and keeps Kgosi's accent when the store's is broken", () => {
    expect(frameColours({ colorPrimary: "#1F4D3A", colorAccent: "#B8954F", colorBackground: "#FFFFFF" }).text).toBe("#FFFFFF");
    expect(frameColours({ colorPrimary: "#1F4D3A", colorAccent: "#c98f8f", colorBackground: "#F3EEE4" }).accent).toBe("#C98F8F");
    const broken = frameColours({ colorPrimary: "#3D3A5C", colorAccent: "pink", colorBackground: "#F6F1EE" });
    expect(broken.accent).toBe("#B8954F");
    expect(broken.metal).toBe("#B8954F");
  });
});
