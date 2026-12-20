// The dashboard colour readability check, pinned to the approved designs
// TH-look (Grocery), TH-overview-beauty and TH-look-fallback (light yellow).
import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  dashboardColours,
  hoverShade,
  LIGHT_TEXT,
  passes,
  ratioLabel,
  READABLE_RATIO,
  scaleColour,
} from "@/lib/shop/readable";

describe("contrastRatio", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#3E5A1E", "#3E5A1E")).toBeCloseTo(1, 5);
  });
  it("does not depend on the order of the colours", () => {
    expect(contrastRatio("#FFFDF5", "#8A6E22")).toBeCloseTo(contrastRatio("#8A6E22", "#FFFDF5"), 10);
  });
});

describe("passes", () => {
  it("passes at exactly 4.5 to 1 and fails just below it", () => {
    expect(passes(4.5)).toBe(true);
    expect(passes(4.4999)).toBe(false);
    expect(passes(21)).toBe(true);
  });
});

describe("ratioLabel", () => {
  it("shows one decimal, as the Look page does", () => {
    expect(ratioLabel(contrastRatio("#FFFDF5", "#E7B83A"))).toBe("1.8");
    expect(ratioLabel(contrastRatio("#FFFDF5", "#8A6E22"))).toBe("4.8");
    expect(ratioLabel(7)).toBe("7.0");
  });
});

describe("scaleColour and hoverShade", () => {
  it("keeps a share of each channel, rounded down", () => {
    expect(scaleColour("#E7B83A", 0.6)).toBe("#8A6E22");
    expect(scaleColour("#E7B83A", 1)).toBe("#E7B83A");
    expect(scaleColour("#FFFFFF", 0)).toBe("#000000");
  });
  it("does not lose a step to floating-point error (180 x 0.7 is 126, not 125)", () => {
    expect(scaleColour("#5AAAB4", 0.7)).toBe("#3F777E");
  });
  it("makes the design's hover shade", () => {
    expect(hoverShade("#8A6E22")).toBe("#876C21");
  });
});

describe("dashboardColours", () => {
  it("uses a darker shade of a too-light yellow, exactly as TH-look-fallback shows", () => {
    const c = dashboardColours({ colorPrimary: "#E7B83A", colorBackground: "#FFFDF5" });
    expect(c).toMatchObject({ main: "#E7B83A", text: "#FFFDF5", shade: "#8A6E22", hover: "#876C21", adjusted: true });
    expect(ratioLabel(c.mainRatio)).toBe("1.8");
    expect(ratioLabel(c.shadeRatio)).toBe("4.8");
  });

  it("stops at the first shade that passes 4.5 to 1, not a darker one", () => {
    const c = dashboardColours({ colorPrimary: "#E7B83A", colorBackground: "#FFFDF5" });
    expect(contrastRatio(c.text, scaleColour("#E7B83A", 0.7))).toBeLessThan(READABLE_RATIO);
    expect(c.shadeRatio).toBeGreaterThanOrEqual(READABLE_RATIO);
  });

  it("keeps a colour that already reads well, with the store's own hover (Grocery)", () => {
    const c = dashboardColours({ colorPrimary: "#3E5A1E", colorBackground: "#F5F2E8", colorPrimaryHover: "#4C6B27" });
    expect(c).toMatchObject({ main: "#3E5A1E", shade: "#3E5A1E", text: "#F5F2E8", hover: "#4C6B27", adjusted: false });
    expect(ratioLabel(c.mainRatio)).toBe("7.0");
  });

  it("keeps the Beauty store's colour and hover", () => {
    const c = dashboardColours({ colorPrimary: "#3D3A5C", colorBackground: "#F6F1EE", colorPrimaryHover: "#4D4A70" });
    expect(c).toMatchObject({ shade: "#3D3A5C", hover: "#4D4A70", adjusted: false });
  });

  it("ignores the store's own hover when the dashboard had to use a darker shade", () => {
    const c = dashboardColours({ colorPrimary: "#E7B83A", colorBackground: "#FFFDF5", colorPrimaryHover: "#F0C850" });
    expect(c.hover).toBe("#876C21");
  });

  it("does not use the store's own hover once the dashboard had to darken the colour, even if it reads", () => {
    const c = dashboardColours({ colorPrimary: "#E7B83A", colorBackground: "#FFFDF5", colorPrimaryHover: "#6B5518" });
    expect(c.hover).toBe("#876C21");
  });

  it("does not use the store's own hover when the text would not read on it", () => {
    const c = dashboardColours({ colorPrimary: "#3E5A1E", colorBackground: "#F5F2E8", colorPrimaryHover: "#FFFFFF" });
    expect(c.hover).toBe(hoverShade("#3E5A1E"));
  });

  it("falls back to a derived hover when the store's hover is not a colour", () => {
    const c = dashboardColours({ colorPrimary: "#3E5A1E", colorBackground: "#F5F2E8", colorPrimaryHover: "nope" });
    expect(c.hover).toBe(hoverShade("#3E5A1E"));
  });

  it("keeps a just-light background as the text and darkens as far as it takes (seven steps)", () => {
    const c = dashboardColours({ colorPrimary: "#E7B83A", colorBackground: "#B0B0B0" });
    expect(c).toMatchObject({ text: "#B0B0B0", shade: "#453711", adjusted: true });
    expect(passes(c.shadeRatio)).toBe(true);
  });

  it("derives a hover when the store set none", () => {
    expect(dashboardColours({ colorPrimary: "#1F4D3A", colorBackground: "#F3EEE4" }).hover).toBe(hoverShade("#1F4D3A"));
  });

  it("falls back to Forest and Bone for missing or bad colours", () => {
    const c = dashboardColours({ colorPrimary: "red", colorBackground: null, colorPrimaryHover: "nope" });
    expect(c).toMatchObject({ main: "#1F4D3A", text: "#F3EEE4", adjusted: false });
  });

  it("puts light text on a dark store background instead of the background itself", () => {
    const c = dashboardColours({ colorPrimary: "#1F4D3A", colorBackground: "#101010" });
    expect(c.text).toBe(LIGHT_TEXT);
  });

  it("always ends with readable text, even for white", () => {
    for (const hex of ["#FFFFFF", "#FFFDF5", "#F3EEE4", "#E7B83A", "#C98F8F", "#00FF00", "#FFFF00"]) {
      const c = dashboardColours({ colorPrimary: hex, colorBackground: "#FFFDF5" });
      expect(c.shadeRatio).toBeGreaterThanOrEqual(READABLE_RATIO);
      expect(c.adjusted).toBe(contrastRatio("#FFFDF5", hex) < READABLE_RATIO);
    }
  });

  it("accepts lower-case input and answers in upper case", () => {
    const c = dashboardColours({ colorPrimary: "#e7b83a", colorBackground: "#fffdf5" });
    expect(c).toMatchObject({ main: "#E7B83A", text: "#FFFDF5", shade: "#8A6E22" });
    const g = dashboardColours({ colorPrimary: "#3e5a1e", colorBackground: "#f5f2e8", colorPrimaryHover: "#4c6b27" });
    expect(g).toMatchObject({ text: "#F5F2E8", hover: "#4C6B27" });
  });
});
