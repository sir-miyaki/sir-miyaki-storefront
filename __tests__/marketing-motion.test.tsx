/**
 * Motion on the Kgosi site: scroll reveals, the pricing explainers, the store
 * set-up film, the loading outlines and the prefetch rules. Each motion must
 * come to rest on the original design, and must stay still for visitors who
 * ask for less motion.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { Reveal, prefersReducedMotion, usePlayOnView } from "@/components/motion";
import {
  BillingExplainer,
  RefundExplainer,
  Strip,
  Timeline,
  TrialExplainer,
  runLength,
  trialCells,
} from "@/components/explainers";
import { SCENES, SCENE_MS, StoreSetupFilm } from "@/components/marketing/StoreSetupFilm";
import { SplitBand } from "@/components/marketing/Sections";
import { DemoStoreGridSkeleton, MarketingPageSkeleton } from "@/components/marketing/Skeletons";
import { SPECULATION_RULES, Speculation } from "@/components/marketing/Speculation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import PricingLoading from "@/app/pricing/loading";
import AboutLoading from "@/app/about/loading";
import RefundsLoading from "@/app/refunds/loading";

/* ── Browser stand-ins ───────────────────────────────────────────────── */

type IOCallback = (entries: { isIntersecting: boolean }[]) => void;
let observers: { cb: IOCallback; disconnected: boolean }[] = [];

class FakeIO {
  entry: { cb: IOCallback; disconnected: boolean };
  constructor(cb: IOCallback) {
    this.entry = { cb, disconnected: false };
    observers.push(this.entry);
  }
  observe() {}
  disconnect() {
    this.entry.disconnected = true;
  }
}

/** Tells every live observer whether its element is on screen. */
function intersect(isIntersecting: boolean) {
  act(() => {
    for (const o of observers.filter((o) => !o.disconnected)) o.cb([{ isIntersecting }]);
  });
}

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: reduce && q.includes("reduce"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

/** Puts every element below the fold, as content further down the page is. */
function belowTheFold(below: boolean) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    top: below ? 5000 : 0,
  } as DOMRect);
}

const realMatchMedia = window.matchMedia;
const realIO = globalThis.IntersectionObserver;

beforeEach(() => {
  observers = [];
  globalThis.IntersectionObserver = FakeIO as unknown as typeof IntersectionObserver;
  setReducedMotion(false);
  belowTheFold(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.matchMedia = realMatchMedia;
  globalThis.IntersectionObserver = realIO;
});

/* ── Reveal ──────────────────────────────────────────────────────────── */

describe("Reveal", () => {
  it("waits below the fold, then shows once scrolled into view", () => {
    render(<Reveal delay={90}>Rows</Reveal>);
    const el = screen.getByText("Rows");
    expect(el).toHaveAttribute("data-reveal", "waiting");
    expect(el.style.transitionDelay).toBe("90ms");
    intersect(false);
    expect(el).toHaveAttribute("data-reveal", "waiting");
    intersect(true);
    expect(el).toHaveAttribute("data-reveal", "shown");
  });

  it("leaves content alone that's already on screen at load, so nothing flickers", () => {
    belowTheFold(false);
    render(<Reveal>Hero</Reveal>);
    expect(screen.getByText("Hero")).toHaveAttribute("data-reveal", "static");
  });

  it("stays still for visitors who ask for less motion", () => {
    setReducedMotion(true);
    render(<Reveal as="li">Pillar</Reveal>);
    const el = screen.getByText("Pillar");
    expect(el.tagName).toBe("LI");
    expect(el).toHaveAttribute("data-reveal", "static");
    expect(prefersReducedMotion()).toBe(true);
  });
});

describe("usePlayOnView", () => {
  it("won't replay for visitors who ask for less motion", () => {
    setReducedMotion(true);
    const raf = vi.spyOn(window, "requestAnimationFrame");
    const { result } = renderHook(() => usePlayOnView(1000));
    act(() => result.current.replay());
    expect(result.current.state).toBe("static");
    expect(result.current.reduced).toBe(true);
    expect(raf).not.toHaveBeenCalled();
  });
});

/* ── Explainers ──────────────────────────────────────────────────────── */

describe("Timeline", () => {
  const steps = [
    { marker: "One", title: "First", text: "First words" },
    { marker: "Two", title: "Second" },
  ];

  it("has every word in the page before it plays", () => {
    render(<Timeline label="Test" steps={steps} />);
    const fig = screen.getByRole("figure", { name: "Test" });
    expect(fig).toHaveAttribute("data-play", "idle");
    expect(within(fig).getByRole("heading", { name: "First" })).toBeInTheDocument();
    expect(within(fig).getByText("First words")).toBeInTheDocument();
    expect(within(fig).getAllByRole("listitem")).toHaveLength(2);
  });

  it("plays when scrolled into view, rests on the final frame, and plays again on request", () => {
    vi.useFakeTimers();
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 0;
    });
    render(<Timeline label="Test" steps={steps} />);
    const fig = screen.getByRole("figure", { name: "Test" });
    expect(screen.queryByRole("button")).toBeNull();
    intersect(true);
    expect(fig).toHaveAttribute("data-play", "play");
    act(() => {
      vi.advanceTimersByTime(runLength(steps.length));
    });
    expect(fig).toHaveAttribute("data-play", "done");
    fireEvent.click(screen.getByRole("button", { name: "Play again: Test" }));
    expect(raf).toHaveBeenCalled();
    expect(fig).toHaveAttribute("data-play", "play");
  });

  it("shows the final frame, with no button, for visitors who ask for less motion", () => {
    setReducedMotion(true);
    render(<Timeline label="Test" steps={steps} />);
    expect(screen.getByRole("figure", { name: "Test" })).toHaveAttribute("data-play", "static");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the final frame when it's already on screen at load, with a button to play it", () => {
    belowTheFold(false);
    render(<Timeline label="Test" steps={steps} />);
    expect(screen.getByRole("figure", { name: "Test" })).toHaveAttribute("data-play", "static");
    expect(screen.getByRole("button", { name: "Play again: Test" })).toBeInTheDocument();
  });

  it("draws a strip of cells with the last one picked out", () => {
    const { container } = render(<Strip cells={trialCells()} from="Start" to="End" />);
    const cells = container.querySelectorAll("span[style*='--c']");
    expect(cells).toHaveLength(15);
    expect(cells[14].className).toMatch(/cellAccent/);
    expect(cells[13].className).not.toMatch(/cellAccent/);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Pricing explainers", () => {
  it("explains the free trial with the plan's own numbers", () => {
    render(<TrialExplainer />);
    const fig = screen.getByRole("figure", { name: "How the free trial works" });
    expect(within(fig).getByText(/on PayFast's own page\. Nothing is charged\./)).toBeInTheDocument();
    expect(within(fig).getByText("Days 1 to 14")).toBeInTheDocument();
    expect(within(fig).getByText(/at least 7 days before your first charge/)).toBeInTheDocument();
    expect(within(fig).getByText(/Starter is R575 a month, unless you cancelled before day 15/)).toBeInTheDocument();
    expect(within(fig).getByText("Day 15: first charge")).toBeInTheDocument();
  });

  it("explains monthly billing and keeps yearly as coming soon, with no yearly terms", () => {
    render(<BillingExplainer />);
    const fig = screen.getByRole("figure", { name: "How billing works" });
    expect(within(fig).getByText("Every plan is billed monthly. Kgosi takes no cut of your sales.")).toBeInTheDocument();
    expect(within(fig).getByText("Pay yearly: coming soon.")).toBeInTheDocument();
    expect(fig.textContent).not.toMatch(/discount|save|per year|annual/i);
  });

  it("explains the 30-day refund window", () => {
    render(<RefundExplainer />);
    const fig = screen.getByRole("figure", { name: "How refunds work" });
    expect(within(fig).getByText("Within 30 days")).toBeInTheDocument();
    expect(within(fig).getByText(/more than 30 days ago aren't covered/)).toBeInTheDocument();
  });
});

/* ── Store set-up film ───────────────────────────────────────────────── */

describe("StoreSetupFilm", () => {
  it("lists every step, still, in the same frame for visitors who ask for less motion", () => {
    setReducedMotion(true);
    render(<StoreSetupFilm />);
    const film = screen.getByRole("figure", { name: "A store being set up on Kgosi" });
    expect(film).toHaveAttribute("data-film", "still");
    expect(within(film).getAllByRole("listitem")).toHaveLength(6);
    for (const s of SCENES) expect(within(film).getByText(s.title)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("plays only on screen, steps through each scene and loops", () => {
    vi.useFakeTimers();
    render(<StoreSetupFilm />);
    const film = screen.getByRole("figure", { name: "A store being set up on Kgosi" });
    expect(film).toHaveAttribute("data-film", "paused");
    intersect(true);
    expect(film).toHaveAttribute("data-film", "playing");
    expect(film).toHaveAttribute("data-scene", "0");
    for (let i = 1; i < SCENES.length; i++) {
      act(() => {
        vi.advanceTimersByTime(SCENE_MS);
      });
      expect(film).toHaveAttribute("data-scene", String(i));
    }
    act(() => {
      vi.advanceTimersByTime(SCENE_MS);
    });
    expect(film).toHaveAttribute("data-scene", "0");
    // The steps stay readable to screen readers while it plays.
    expect(within(film).getAllByRole("listitem")).toHaveLength(6);
  });

  it("pauses when it scrolls off screen", () => {
    vi.useFakeTimers();
    render(<StoreSetupFilm />);
    const film = screen.getByRole("figure", { name: "A store being set up on Kgosi" });
    intersect(true);
    intersect(false);
    expect(film).toHaveAttribute("data-film", "paused");
    act(() => {
      vi.advanceTimersByTime(SCENE_MS * 3);
    });
    expect(film).toHaveAttribute("data-scene", "0");
  });

  it("pauses while the tab is hidden and goes on when it shows again", () => {
    vi.useFakeTimers();
    render(<StoreSetupFilm />);
    const film = screen.getByRole("figure", { name: "A store being set up on Kgosi" });
    intersect(true);
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(film).toHaveAttribute("data-film", "paused");
    state.mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(film).toHaveAttribute("data-film", "playing");
  });

  it("has the runway clip's pause button", () => {
    render(<StoreSetupFilm />);
    intersect(true);
    fireEvent.click(screen.getByRole("button", { name: "Pause the store set-up film" }));
    const film = screen.getByRole("figure", { name: "A store being set up on Kgosi" });
    expect(film).toHaveAttribute("data-film", "paused");
    fireEvent.click(screen.getByRole("button", { name: "Play the store set-up film" }));
    expect(film).toHaveAttribute("data-film", "playing");
  });

  it("plays straight away where the browser can't tell what's on screen", () => {
    globalThis.IntersectionObserver = undefined as unknown as typeof IntersectionObserver;
    render(<StoreSetupFilm />);
    expect(screen.getByRole("figure", { name: "A store being set up on Kgosi" })).toHaveAttribute(
      "data-film",
      "playing",
    );
  });

  it("draws each scene from the shop's own pieces, with nothing in it to tab to", () => {
    vi.useFakeTimers();
    const { container } = render(<StoreSetupFilm />);
    intersect(true);
    const seen: string[] = [];
    for (let i = 0; i < SCENES.length; i++) {
      const stage = container.querySelector("[inert]") as HTMLElement;
      expect(stage).not.toBeNull();
      seen.push(stage.textContent ?? "");
      act(() => {
        vi.advanceTimersByTime(SCENE_MS);
      });
    }
    expect(seen[0]).toMatch(/Start free trial/);
    expect(seen[1]).toMatch(/kgosi\.shop\/yourname/);
    expect(seen[2]).toMatch(/Meridian Tee/);
    expect(seen[3]).toMatch(/payfast\.co\.za/);
    expect(seen[4]).toMatch(/WhatsApp.*Instagram.*Facebook/);
    expect(seen[5]).toMatch(/Paid through PayFast/);
  });
});

describe("SplitBand", () => {
  it("still takes a photo, loaded lazily, where there's no film", () => {
    const { container } = render(
      <SplitBand image="https://example.test/p.jpg" kicker="K" title="T">
        <p>Words</p>
      </SplitBand>,
    );
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.src).toBe("https://example.test/p.jpg");
  });
});

/* ── Waiting less ────────────────────────────────────────────────────── */

describe("Loading outlines", () => {
  it("shows the demo stores' heading and three cards while they load", () => {
    const { container } = render(<DemoStoreGridSkeleton />);
    const section = container.querySelector("[data-skeleton='demo-stores']") as HTMLElement;
    expect(section).toHaveAttribute("aria-busy", "true");
    expect(section.id).toBe("demo-stores");
    expect(section.querySelectorAll("[class*='card']")).toHaveLength(3);
  });

  it("shows the real chrome with the page in outline on pricing, about and refunds", () => {
    for (const Loading of [PricingLoading, AboutLoading, RefundsLoading]) {
      const { container, unmount } = render(<Loading />);
      expect(container.querySelector("[data-skeleton='page']")).toHaveAttribute("aria-busy", "true");
      expect(container.querySelector("header")).not.toBeNull();
      expect(container.querySelector("footer")).not.toBeNull();
      unmount();
    }
    render(<MarketingPageSkeleton />);
    expect(screen.queryByText(/loading…/i)).toBeNull();
  });
});

describe("Speculation rules", () => {
  it("prefetches sign-up and pricing at once, and other Kgosi pages on hover", () => {
    const [list, doc] = SPECULATION_RULES.prefetch;
    expect(list.urls).toEqual(["/signup", "/pricing"]);
    expect(list.eagerness).toBe("immediate");
    expect(doc.eagerness).toBe("moderate");
  });

  it("never prefetches a page that changes something or needs a sign-in", () => {
    const json = JSON.stringify(SPECULATION_RULES);
    for (const path of ["signout", "crm", "dashboard", "checkout", "pay", "api", "cart"]) {
      expect(json).not.toContain(path);
    }
  });

  it("is on every Kgosi page, as JSON the browser reads", () => {
    const { container } = render(
      <MarketingShell>
        <p>Page</p>
      </MarketingShell>,
    );
    const script = container.querySelector("script[type='speculationrules']") as HTMLScriptElement;
    expect(JSON.parse(script.innerHTML)).toEqual(SPECULATION_RULES);
    cleanup();
    const { container: c2 } = render(<Speculation />);
    expect(c2.querySelector("script")).not.toBeNull();
  });
});
