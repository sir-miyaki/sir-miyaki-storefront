import { describe, expect, it } from "vitest";
import { RESPONSIVE_WIDTHS, unsplashSrcSet } from "@/lib/responsive-image";

describe("unsplashSrcSet", () => {
  it("lists every width for an Unsplash photo and keeps its other settings", () => {
    const set = unsplashSrcSet("https://images.unsplash.com/photo-1?w=1400&q=80");
    const parts = set!.split(", ");
    expect(parts).toHaveLength(RESPONSIVE_WIDTHS.length);
    RESPONSIVE_WIDTHS.forEach((w, i) => {
      expect(parts[i]).toBe(`https://images.unsplash.com/photo-1?w=${w}&q=80 ${w}w`);
    });
  });

  it("adds a width when the address has none", () => {
    expect(unsplashSrcSet("https://images.unsplash.com/photo-2")!.split(", ")[0]).toBe(
      "https://images.unsplash.com/photo-2?w=480 480w",
    );
  });

  it.each([
    "/uploads/hero.jpg",
    "https://cdn.example.com/photo?w=1400",
    "http://images.unsplash.com/photo-1?w=1400",
    "https://images.unsplash.com.evil.example/photo",
    "not a url",
    "",
    "https://images.unsplash.com/photo-1?w=1400&h=900&fit=crop",
    "https://images.unsplash.com/photo-1?w=1400&rect=0,0,800,800",
  ])("leaves %s alone", (src) => {
    expect(unsplashSrcSet(src)).toBeUndefined();
  });
});
