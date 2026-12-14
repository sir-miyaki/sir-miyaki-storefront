// The owner side's motion and loading screens: the PayFast walkthrough, the
// welcome tour, the loading screens, and the sign-in/sign-up destination rules.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/my-shop" }));

import { PayfastWalkthrough, walkthroughSteps } from "@/components/platform/PayfastWalkthrough";
import { WelcomeTour, tourKey, tourSeen, tourSteps } from "@/components/platform/WelcomeTour";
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

describe("welcome tour", () => {
  // Plain links stand in for the section nav, as SectionNav renders them.
  /* eslint-disable @next/next/no-html-link-for-pages */
  function page() {
    return render(
      <div>
        <nav aria-label="Sections">
          <a href="/dashboard/my-shop/products">Products</a>
          <a href="/dashboard/my-shop/orders">Orders</a>
          <a href="/dashboard/my-shop/settings">Settings</a>
          <a href="/dashboard/my-shop/billing">Billing</a>
        </nav>
        <section data-tour="share">Share</section>
        <button type="button">Elsewhere</button>
        <WelcomeTour ownerId="owner-1" slug="my-shop" />
      </div>,
    );
  }
  /* eslint-enable @next/next/no-html-link-for-pages */

  beforeEach(() => stubMotion(false));

  it("opens for a new owner as a labelled dialog and takes focus", () => {
    page();
    const dialog = screen.getByRole("dialog", { name: "Add your products" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveFocus();
    expect(screen.getByText("1 of 5")).toBeInTheDocument();
  });

  it("points at each real section in turn, and back", () => {
    page();
    const products = screen.getByRole("link", { name: "Products" });
    expect(products).toHaveAttribute("data-tour-on");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(products).not.toHaveAttribute("data-tour-on");
    expect(screen.getByRole("link", { name: "Orders" })).toHaveAttribute("data-tour-on");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("data-tour-on");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Share")).toHaveAttribute("data-tour-on");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("data-tour-on");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("link", { name: "Billing" })).toHaveAttribute("data-tour-on");
    expect(screen.getByText("5 of 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skip tour" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: "Billing" })).not.toHaveAttribute("data-tour-on");
    expect(tourSeen("owner-1")).toBe(true);
  });

  it("closes for good on Skip, and gives focus back", () => {
    const other = document.createElement("button");
    document.body.appendChild(other);
    other.focus();
    page();
    fireEvent.click(screen.getByRole("button", { name: "Skip tour" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(other).toHaveFocus();
    expect(window.localStorage.getItem(tourKey("owner-1"))).toBe("1");
    cleanup();
    page();
    expect(screen.queryByRole("dialog")).toBeNull();
    other.remove();
  });

  it("closes on Escape and on the scrim", () => {
    page();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    window.localStorage.clear();
    cleanup();
    const { container } = page();
    fireEvent.click(container.ownerDocument.querySelector('[aria-hidden="true"][class*="tourScrim"]') as HTMLElement);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps Tab inside the tour", () => {
    page();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const dialog = screen.getByRole("dialog");
    const back = screen.getByRole("button", { name: "Back" });
    const skip = screen.getByRole("button", { name: "Skip tour" });
    skip.focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(back).toHaveFocus();
    back.focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(skip).toHaveFocus();
    // Other keys, and Tab between the ends, are left to the browser.
    fireEvent.keyDown(dialog, { key: "Enter" });
    expect(skip).toHaveFocus();
  });

  it("never shows where the browser won't keep the note", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(tourSeen("owner-2")).toBe(true);
    page();
    expect(screen.queryByRole("dialog")).toBeNull();
    vi.restoreAllMocks();
  });

  it("still closes when the note can't be saved", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    page();
    fireEvent.click(screen.getByRole("button", { name: "Skip tour" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    vi.restoreAllMocks();
  });

  it("copes with a section that isn't on the page", () => {
    render(<WelcomeTour ownerId="owner-3" slug="my-shop" />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("steps point at the store's own sections", () => {
    const steps = tourSteps("candles");
    expect(steps).toHaveLength(5);
    expect(steps[0].target).toContain('a[href="/dashboard/candles/products"]');
    expect(steps[4].target).toContain('a[href="/dashboard/candles/billing"]');
    expect(steps.map((s) => s.body).join(" ")).toMatch(/nothing is charged until your trial ends/);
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
