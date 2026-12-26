// The owner side's motion and loading screens: the PayFast walkthrough, the
// welcome tour, the loading screens, and the sign-in/sign-up destination rules.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/my-shop" }));

import { PayfastWalkthrough, walkthroughSteps } from "@/components/platform/PayfastWalkthrough";
import { LoadingScreen } from "@/components/platform/LoadingScreen";
import { AppShell } from "@/components/platform/AppShell";
import { isCrmPath, switchHref } from "@/components/auth/destination";
import CrmLoading from "@/app/crm/loading";
import DashboardLoading from "@/app/dashboard/loading";

type IOCallback = (entries: Array<{ isIntersecting: boolean }>) => void;
let observers: Array<{ cb: IOCallback; disconnect: ReturnType<typeof vi.fn> }> = [];

function stubMotion(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })),
  );
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
  observers = [];
  class FakeIO {
    disconnect = vi.fn();
    constructor(cb: IOCallback) {
      observers.push({ cb, disconnect: this.disconnect });
    }
    observe() {}
  }
  vi.stubGlobal("IntersectionObserver", FakeIO);
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PayFast walkthrough", () => {
  it("has every step's words in the page, in order, and says cards go only on PayFast's page", () => {
    stubMotion(false);
    render(<PayfastWalkthrough sandbox />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => li.querySelector("strong")?.textContent)).toEqual([
      "Find your details in PayFast",
      "Paste them into Kgosi",
      "Try a test order",
      "Shoppers pay on PayFast's own page",
    ]);
    expect(screen.getByText(/card details only on PayFast's own page, never on Kgosi/)).toBeInTheDocument();
    expect(screen.getByText(/only once PayFast confirms the payment/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /PayFast details go into Kgosi's settings/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the PayFast fields" })).toHaveAttribute("href", "#payfastMerchantId");
  });

  it("names only the fields Kgosi has, and no test order on the live site", () => {
    const live = walkthroughSteps(false);
    expect(live[2].title).toBe("Check your store");
    expect(live.map((s) => s.body).join(" ")).not.toMatch(/sandbox|test account/);
    const words = walkthroughSteps(true).map((s) => s.body).join(" ");
    expect(words).toMatch(/merchant ID, merchant key and passphrase/);
    expect(words).toMatch(/Save settings/);
    expect(words).toMatch(/Kgosi never takes a cut/);
  });

  it("waits off screen, then plays once it scrolls into view", () => {
    stubMotion(false);
    const { container } = render(<PayfastWalkthrough sandbox />);
    const card = container.querySelector("section") as HTMLElement;
    expect(card.dataset.play).toBe("waiting");
    act(() => observers[0].cb([{ isIntersecting: false }]));
    expect(card.dataset.play).toBe("waiting");
    act(() => observers[0].cb([{ isIntersecting: true }]));
    expect(card.dataset.play).toBe("playing");
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it("shows the last frame straight away with reduced motion", () => {
    stubMotion(true);
    const { container } = render(<PayfastWalkthrough sandbox={false} />);
    expect((container.querySelector("section") as HTMLElement).dataset.play).toBe("still");
    expect(observers).toHaveLength(0);
  });

  it("shows the last frame where the browser can't watch scrolling", () => {
    stubMotion(false);
    vi.stubGlobal("IntersectionObserver", undefined);
    const { container } = render(<PayfastWalkthrough sandbox />);
    expect((container.querySelector("section") as HTMLElement).dataset.play).toBe("still");
  });
});

describe("loading screens", () => {
  it("show the app frame, a Loading line and placeholders, with no spinner", () => {
    render(<LoadingScreen area="My shop" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.getByText("My shop")).toBeInTheDocument();
    // Signed-in frame: My stores, not Pricing.
    expect(screen.getByRole("link", { name: "My stores" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Pricing" })).toBeNull();
  });

  it("are used by the CRM and the dashboard", () => {
    render(<CrmLoading />);
    expect(screen.getByText("Kgosi CRM")).toBeInTheDocument();
    cleanup();
    render(<DashboardLoading />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("the app frame shows Pricing to a visitor who isn't signed in", () => {
    render(
      <AppShell>
        <p>Hi</p>
      </AppShell>,
    );
    expect(screen.getByRole("link", { name: "Pricing" })).toBeInTheDocument();
  });
});

describe("where sign-in and sign-up lead", () => {
  it("knows the CRM and pages inside it", () => {
    expect(isCrmPath("/crm")).toBe(true);
    expect(isCrmPath("/crm/stores/new?x=1")).toBe(true);
    expect(isCrmPath("/crmx")).toBe(false);
    expect(isCrmPath("/dashboard")).toBe(false);
  });

  it("keeps next on the link to the other form", () => {
    expect(switchHref("/signup", "/crm")).toBe("/signup?next=%2Fcrm");
    expect(switchHref("/signin", "/dashboard/new?plan=starter")).toBe(
      "/signin?next=%2Fdashboard%2Fnew%3Fplan%3Dstarter",
    );
    expect(switchHref("/signup", null)).toBe("/signup");
  });
});
