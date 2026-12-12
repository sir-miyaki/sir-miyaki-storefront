/**
 * Demo content pass: brand-neutral wording, matching demo photos, extra
 * gallery photos and the runway loop.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

import { brandCopy, getBrand } from "@/lib/brand";
import { galleryFor } from "@/lib/demo-gallery";
import { SM_CATALOGUE } from "@/lib/sm-api";
import { RunwayLoop, RUNWAY_CLIP, prefersStill } from "@/components/ui/RunwayLoop";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const root = path.resolve(__dirname, "..");
const seed = fs.readFileSync(path.join(root, "prisma/seed.ts"), "utf8");

describe("brand wording", () => {
  it("keeps Sir Miyaki copy unchanged by default", () => {
    expect(getBrand().name).toBe("Sir Miyaki");
    expect(brandCopy("Orders from Sir Miyaki ship in 2 days.")).toBe(
      "Orders from Sir Miyaki ship in 2 days.",
    );
  });

  it("swaps the name for the Kgosi brand", () => {
    vi.stubEnv("STORE_BRAND", "kgosi");
    expect(brandCopy("Orders from Sir Miyaki ship in 2 days.")).toBe(
      "Orders from Kgosi ship in 2 days.",
    );
    expect(getBrand().email).toBe("hello@kgosi.shop");
  });
});

describe("demo photos", () => {
  const OLD = [
    "photo-1473966968600-fa801b869a1a",
    "photo-1594633312681-425c7b97ccd1",
    "photo-1576566588028-4147f3842f27",
    "photo-1620012253295-c15cc3e65df4",
    "photo-1517941823-815bea90d291",
  ];

  it("no longer uses the mismatched photos for the cargo pant, knit and beanie", () => {
    for (const id of ["p2", "p5", "p6"]) {
      const p = SM_CATALOGUE.find((x) => x.id === id)!;
      for (const old of OLD) {
        expect(p.image).not.toContain(old);
        expect(p.hoverImage ?? "").not.toContain(old);
      }
    }
  });

  it("keeps the seed and the mock catalogue on the same photos", () => {
    for (const p of SM_CATALOGUE) {
      expect(seed).toContain(p.image);
      if (p.hoverImage) expect(seed).toContain(p.hoverImage);
    }
  });

  it("adds extra gallery photos after the main and hover photo", () => {
    const knit = SM_CATALOGUE.find((x) => x.id === "p5")!;
    const photos = galleryFor(knit);
    expect(photos.slice(0, 2)).toEqual([knit.image, knit.hoverImage]);
    expect(photos.length).toBe(3);
  });

  it("leaves other products with their two photos and drops repeats", () => {
    const hoodie = SM_CATALOGUE.find((x) => x.id === "p1")!;
    expect(galleryFor(hoodie)).toEqual([hoodie.image, hoodie.hoverImage]);
    expect(galleryFor({ id: "x", image: "a.jpg", hoverImage: "a.jpg" })).toEqual(["a.jpg"]);
  });
});

describe("runway loop", () => {
  const mockMotion = (reduce: boolean) =>
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((q: string) => ({
        matches: reduce && q.includes("reduce"),
        media: q,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })),
    );

  it("shows only the still poster when motion can't be checked", () => {
    expect(prefersStill()).toBe(true);
    const { container } = render(<RunwayLoop />);
    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(RUNWAY_CLIP.poster);
  });

  it("shows only the still poster for visitors who ask for reduced motion", () => {
    mockMotion(true);
    const { container } = render(<RunwayLoop />);
    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("img")).not.toBeNull();
  });

  it("plays a muted, looping, inline video with a poster otherwise", async () => {
    mockMotion(false);
    const { container, getByRole } = render(<RunwayLoop />);
    await waitFor(() => expect(container.querySelector("video")).not.toBeNull());
    const video = container.querySelector("video") as HTMLVideoElement;
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.hasAttribute("playsinline")).toBe(true);
    expect(video.getAttribute("poster")).toBe(RUNWAY_CLIP.poster);
    expect(video.getAttribute("preload")).toBe("none");
    expect(getByRole("button", { name: /pause video/i })).toBeInTheDocument();
  });
});
