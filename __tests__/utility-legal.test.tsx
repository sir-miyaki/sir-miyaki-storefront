/**
 * Spec 0022 — Utility & legal (routes `/about` `/contact` `/stockists`
 * `/size-guide` `/policy/:slug` + 404), Frontend / jsdom layer.
 *
 * Acceptance criteria (specs/0022-utility-legal.md):
 *  AC1: All policy slugs present in SM_POLICIES render from SM_POLICIES;
 *       an unknown slug -> 404 (notFound()).
 *  AC2: About / contact / stockists / size guide render with verbatim copy.
 *  AC3: Cookie banner defaults Analytics/Marketing OFF, persists choice,
 *       and clears the hero CTA on first paint (slim band, fixed low).
 *  AC4: 404 page present; responsive 360/460/720px.
 *
 * Test / verify plan:
 *  - Component test: policy slug routing + 404; cookie banner default-off
 *    + persistence; each utility page renders verbatim copy.
 *
 * The async server pages are rendered via `await Page({ params })` then handed
 * to RTL `render`. Policy/page truth is bound to the SM_POLICIES seam (NOT a
 * hard-coded key list) so the suite tracks the prototype's source of truth.
 *
 * SOURCE-OF-TRUTH NOTE (returns slug): the prototype's SM_POLICIES
 * (designs/components/legal.jsx) has FOUR keys — shipping, faq, privacy, terms
 * — and folds "Returns" into the "Shipping & returns" doc as a section. There is
 * no standalone `returns` key. README §13 names the five policy TOPICS
 * (Shipping, Returns, FAQ, Privacy, Terms); the prototype satisfies "Returns" by
 * folding it into shipping. So `/policy/returns` is (correctly, per the frozen
 * prototype) NOT a key and resolves to 404. These tests assert that contract.
 *
 * Test files only — never edits implementation or designs/.
 */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

import AboutPage from "@/app/about/LegacyAbout";
import ContactPage from "@/app/contact/page";
import { ContactForm } from "@/app/contact/ContactForm";
import { sendContact } from "@/app/contact/capture";
import StockistsPage from "@/app/stockists/page";
import SizeGuidePage from "@/app/size-guide/page";
import PolicyPage from "@/app/policy/[slug]/page";
import NotFound from "@/app/not-found";
import { CookieBanner } from "@/app/_components/CookieBanner";
import { SM_POLICIES } from "@/lib/sm-api";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/* Render an async server component (returns a React element) into the DOM. */
async function renderAsync(node: Promise<React.ReactElement>) {
  const el = await node;
  return render(el);
}

/* ────────────────────────────────────────────────────────────────────────
 * AC1 — Policy slugs render from SM_POLICIES; unknown slug -> 404.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC1 — policy slug routing (SM_POLICIES) + unknown slug 404", () => {
  const slugs = Object.keys(SM_POLICIES);

  it("the seam exposes the prototype's policy keys (shipping/faq/privacy/terms)", () => {
    // Bound to source of truth (legal.jsx). If a `returns` key is later added,
    // this records the change rather than silently passing.
    expect(slugs.sort()).toEqual(["faq", "privacy", "shipping", "terms"]);
  });

  it.each(Object.entries(SM_POLICIES))(
    "renders the '%s' policy doc verbatim from SM_POLICIES",
    async (slug, policy) => {
      await renderAsync(PolicyPage({ params: Promise.resolve({ slug }) }));

      // Title (h1 via PageHead) + kicker.
      expect(
        screen.getByRole("heading", { level: 1, name: policy.title }),
      ).toBeInTheDocument();
      expect(screen.getByText(policy.kicker)).toBeInTheDocument();

      // Every section heading + body renders verbatim.
      for (const [h, b] of policy.sections) {
        expect(screen.getByRole("heading", { name: h })).toBeInTheDocument();
        expect(screen.getByText(b)).toBeInTheDocument();
      }

      // Verbatim footer line.
      expect(
        screen.getByText(
          "Last updated 06 Jun 2026 · This is practical guidance, not legal advice.",
        ),
      ).toBeInTheDocument();
    },
  );

  it("the shipping doc folds Returns in as a section (title 'Shipping & returns')", () => {
    expect(SM_POLICIES.shipping.title).toBe("Shipping & returns");
    expect(SM_POLICIES.shipping.sections.map(([h]) => h)).toContain("Returns");
  });

  it("an unknown slug -> notFound() (throws NEXT_NOT_FOUND)", async () => {
    // The prototype falls back to shipping, but spec 0022 requires 404; the impl
    // calls notFound(), which throws a digest-tagged error. Assert gracefully.
    let threw = false;
    let digest: unknown;
    try {
      await PolicyPage({ params: Promise.resolve({ slug: "does-not-exist" }) });
    } catch (e) {
      threw = true;
      digest = (e as { digest?: unknown })?.digest;
    }
    expect(threw).toBe(true);
    // notFound() throws a digest-tagged error. Across Next versions the digest is
    // either "NEXT_NOT_FOUND" or "NEXT_HTTP_ERROR_FALLBACK;404" — both mean 404.
    expect(String(digest)).toMatch(/NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it("the `returns` slug specifically -> 404 (folded into shipping in the prototype)", async () => {
    let threw = false;
    try {
      await PolicyPage({ params: Promise.resolve({ slug: "returns" }) });
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC2 — About / Contact / Stockists / Size guide render verbatim copy.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC2 — About page verbatim copy", () => {
  beforeEach(async () => {
    render(AboutPage());
  });

  it("renders the opener kicker + headline", () => {
    expect(screen.getByText("Est. 2026 · Johannesburg")).toBeInTheDocument();
    const h1 = screen.getByRole("heading", { level: 1 });
    // headline split across a <br/>: "We make few" + "things, slowly."
    expect(h1.textContent).toContain("We make few");
    expect(h1.textContent).toContain("things, slowly.");
  });

  it("renders the manifesto opener + body paragraphs verbatim", () => {
    expect(
      screen.getByText(
        "Kgosi began with a refusal — to chase the calendar, to follow the hype, to make more than we could stand behind.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Every piece is cut to a line, dyed to a shadow, numbered and released once. When a drop sells through it is archived, never restocked. What's left is a small, honest record of the work.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "We cut, dye and finish in Johannesburg, working with a single mill and a team we know by name. Heavyweight cottons, technical nylons, tonal embroidery — built to outlast the season that made them.",
      ),
    ).toBeInTheDocument();
  });

  it("renders the three pillars verbatim", () => {
    for (const [t, b] of [
      ["Numbered runs", "80–120 pieces per chapter. Sold through, then archived."],
      ["Made in Joburg", "Cut, dyed and finished locally, end to end."],
      ["Built to last", "480gsm cottons and technical fabrics, made to outlive the hype."],
    ] as const) {
      expect(screen.getByRole("heading", { name: t })).toBeInTheDocument();
      expect(screen.getByText(b)).toBeInTheDocument();
    }
  });

  it("the shop CTA links to /shop with verbatim label", () => {
    const link = screen.getByRole("link", { name: /Shop the collection/ });
    expect(link).toHaveAttribute("href", "/shop");
  });
});

describe("AC2 — Contact page verbatim copy + details", () => {
  beforeEach(() => {
    render(ContactPage());
  });

  it("renders the masthead kicker/title/sub verbatim", () => {
    expect(screen.getByText("Contact")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Say hello" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Questions on sizing, orders or wholesale — we read every message and reply within one working day.",
      ),
    ).toBeInTheDocument();
  });

  it("renders the studio contact details verbatim", () => {
    expect(screen.getByText("hello@kgosi.shop")).toBeInTheDocument();
    expect(screen.getByText("+27 11 000 0000")).toBeInTheDocument();
    expect(screen.getByText("Mon–Fri · 09:00–17:00 SAST")).toBeInTheDocument();
    expect(
      screen.getByText("12 Fox Street, Maboneng, Johannesburg"),
    ).toBeInTheDocument();
  });

  it("renders the message form with the verbatim send label", () => {
    expect(screen.getByRole("button", { name: "Send message" })).toBeInTheDocument();
  });
});

describe("AC2 — Stockists page: 5 stockists verbatim", () => {
  beforeEach(() => {
    render(StockistsPage());
  });

  it("renders the masthead verbatim", () => {
    expect(screen.getByText("Find us")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Stockists" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Stocked in five locations across South Africa, plus the full range online.",
      ),
    ).toBeInTheDocument();
  });

  it("renders all five stockists (city / name / address / note) verbatim", () => {
    const stockists: [string, string, string, string][] = [
      ["Johannesburg", "The Stable — Maboneng", "12 Fox Street", "Flagship · full range"],
      ["Cape Town", "Unknown Union", "Cavendish, Claremont", "Selected drops"],
      ["Durban", "Glasshouse", "Florida Road", "Core line"],
      ["Pretoria", "Cool Runnings", "Brooklyn Mall", "Accessories"],
      ["Online", "kgosi.shop", "Ships nationwide", "Full range + drops"],
    ];
    for (const [city, name, addr, note] of stockists) {
      expect(screen.getByText(city)).toBeInTheDocument();
      expect(screen.getByText(name)).toBeInTheDocument();
      expect(screen.getByText(addr)).toBeInTheDocument();
      expect(screen.getByText(note)).toBeInTheDocument();
    }
  });
});

describe("AC2 — Size guide: measurements table + how-to-measure", () => {
  beforeEach(() => {
    render(SizeGuidePage());
  });

  it("renders the masthead verbatim", () => {
    expect(screen.getByText("Fit")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Size guide" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Our cuts run boxy with a dropped shoulder. Between sizes? Size down for a cleaner line, up for volume.",
      ),
    ).toBeInTheDocument();
  });

  it("renders the table headers verbatim", () => {
    for (const h of ["Size", "Chest (cm)", "Length (cm)", "Sleeve (cm)"]) {
      expect(screen.getByRole("columnheader", { name: h })).toBeInTheDocument();
    }
  });

  it("renders every measurement row verbatim", () => {
    const rows: string[][] = [
      ["XS", "44", "66", "40"],
      ["S", "47", "68", "42"],
      ["M", "50", "70", "44"],
      ["L", "53", "72", "46"],
      ["XL", "56", "74", "48"],
    ];
    const table = screen.getByRole("table");
    for (const r of rows) {
      const row = within(table).getByRole("row", {
        // size label cell is first; match the row that contains the size
        name: new RegExp(`^${r[0]}\\b`),
      });
      for (const cell of r) {
        expect(within(row).getByText(cell)).toBeInTheDocument();
      }
    }
  });

  it("renders the how-to-measure note verbatim", () => {
    expect(screen.getByText("How to measure")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Lay a garment that fits you flat. Measure chest pit-to-pit, length from the high shoulder point, sleeve from the shoulder seam. Compare against the table above — measurements are of the garment, not the body.",
      ),
    ).toBeInTheDocument();
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC2 (form) — Contact form submit posts via the swappable helper.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC2 — contact form submit posts via swappable sendContact (stubbed fetch)", () => {
  it("posts the email to /api/newsletter and shows the 'Message sent' state", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);

    render(<ContactForm />);

    fireEvent.change(screen.getByPlaceholderText("Your name"), {
      target: { value: "Thandi" },
    });
    fireEvent.change(screen.getByPlaceholderText("you@email.com"), {
      target: { value: "thandi@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("How can we help?"), {
      target: { value: "Sizing question" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    // Posts via the swappable helper to the newsletter endpoint with the email.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/newsletter");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toMatchObject({ email: "thandi@example.com" });

    // Acknowledgement state (verbatim).
    expect(await screen.findByText("Message sent")).toBeInTheDocument();
    expect(
      screen.getByText("Thanks — we'll be in touch within a working day."),
    ).toBeInTheDocument();
  });

  it("still acknowledges even when the network call rejects (best-effort)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<ContactForm />);
    fireEvent.change(screen.getByPlaceholderText("you@email.com"), {
      target: { value: "x@y.za" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Message sent")).toBeInTheDocument();
  });

  it("sendContact helper resolves and posts the email (unit, direct)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      sendContact({ name: "A", email: "a@b.za", message: "hi" }),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/newsletter",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC3 — Cookie banner: defaults Analytics/Marketing OFF, persists, clears CTA.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC3 — CookieBanner POPIA opt-in (default-off + persistence)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders on first visit (no stored choice) with verbatim copy", () => {
    render(<CookieBanner />);
    expect(screen.getByRole("dialog", { name: "Cookie consent" })).toBeInTheDocument();
    expect(screen.getByText("Cookies")).toBeInTheDocument();
    expect(
      screen.getByText(
        /We use essential cookies to run the store\. With your consent we also use analytics to improve it\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept all" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject all" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Manage" })).toBeInTheDocument();
  });

  it("Manage panel: Essential locked ON, Analytics + Marketing default OFF", () => {
    render(<CookieBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));

    const essential = screen.getByRole("switch", { name: "Essential cookies" });
    const analytics = screen.getByRole("switch", { name: "Analytics cookies" });
    const marketing = screen.getByRole("switch", { name: "Marketing cookies" });

    expect(essential).toHaveAttribute("aria-checked", "true");
    expect(essential).toBeDisabled(); // locked / required
    expect(analytics).toHaveAttribute("aria-checked", "false");
    expect(marketing).toHaveAttribute("aria-checked", "false");
    // Required label visible.
    expect(screen.getByText("Essential · required")).toBeInTheDocument();
  });

  it("'Reject all' persists Analytics/Marketing OFF (Essential on) and closes", () => {
    const { container } = render(<CookieBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Reject all" }));

    const stored = JSON.parse(
      window.localStorage.getItem("sm-cookie-consent") || "{}",
    );
    expect(stored).toEqual({ essential: true, analytics: false, marketing: false });
    // Banner dismissed.
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("'Accept all' persists Analytics/Marketing ON and closes", () => {
    render(<CookieBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    const stored = JSON.parse(
      window.localStorage.getItem("sm-cookie-consent") || "{}",
    );
    expect(stored).toEqual({ essential: true, analytics: true, marketing: true });
  });

  it("a stored choice suppresses the banner on the next visit (does not re-show)", () => {
    window.localStorage.setItem(
      "sm-cookie-consent",
      JSON.stringify({ essential: true, analytics: false, marketing: false }),
    );
    const { container } = render(<CookieBanner />);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("is in the server's page from the first paint, marked so a stored choice hides it before paint", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = renderToStaticMarkup(<CookieBanner />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('data-cookie-banner=""');
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(`${process.cwd()}/app/globals.css`, "utf8");
    expect(css).toContain("html[data-cookie-choice] [data-cookie-banner] { display: none; }");
  });

  it("the check before the first paint marks <html> only when a choice is stored, and the page policy allows exactly it", async () => {
    const { CONSENT_PRECHECK } = await import("@/lib/cookie-consent");
    const { CONSENT_PRECHECK_HASH, contentSecurityPolicy } = await import("@/lib/security-headers");
    const { createHash } = await import("node:crypto");
    expect(CONSENT_PRECHECK_HASH).toBe(`'sha256-${createHash("sha256").update(CONSENT_PRECHECK).digest("base64")}'`);
    expect(contentSecurityPolicy(true, "abc")).toContain(CONSENT_PRECHECK_HASH);
    document.documentElement.removeAttribute("data-cookie-choice");
    new Function(CONSENT_PRECHECK)();
    expect(document.documentElement.hasAttribute("data-cookie-choice")).toBe(false);
    window.localStorage.setItem("sm-cookie-consent", "{}");
    new Function(CONSENT_PRECHECK)();
    expect(document.documentElement.hasAttribute("data-cookie-choice")).toBe(true);
    document.documentElement.removeAttribute("data-cookie-choice");
    const { readFileSync } = await import("node:fs");
    const layout = readFileSync(`${process.cwd()}/app/layout.tsx`, "utf8");
    expect(layout).toMatch(/<head>\s*\{\/\*[^*]*\*\/\}\s*<script dangerouslySetInnerHTML=\{\{ __html: CONSENT_PRECHECK \}\} \/>/);
  });

  it("a stored value that can't be read asks again, and lifts the before-paint hide", () => {
    window.localStorage.setItem("sm-cookie-consent", "not json");
    document.documentElement.setAttribute("data-cookie-choice", "");
    render(<CookieBanner />);
    expect(screen.getByRole("dialog", { name: "Cookie consent" })).toBeInTheDocument();
    expect(document.documentElement.hasAttribute("data-cookie-choice")).toBe(false);
  });

  it("toggling Analytics in Manage flips it on (user opt-in path)", () => {
    render(<CookieBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    const analytics = screen.getByRole("switch", { name: "Analytics cookies" });
    expect(analytics).toHaveAttribute("aria-checked", "false");
    fireEvent.click(analytics);
    expect(analytics).toHaveAttribute("aria-checked", "true");
  });

  it("does not cover the hero CTA: fixed low band, capped at 560px, 16px insets", () => {
    render(<CookieBanner />);
    const dialog = screen.getByRole("dialog", { name: "Cookie consent" });
    expect(dialog.style.position).toBe("fixed");
    expect(dialog.style.bottom).toBe("16px"); // anchored to the bottom, clear of the hero CTA
    expect(dialog.style.left).toBe("16px");
    expect(dialog.style.right).toBe("16px");
    expect(dialog.style.maxWidth).toBe("560px");
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC4 — 404 page present + verbatim copy + route back.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC4 — 404 page", () => {
  beforeEach(() => {
    render(NotFound());
  });

  it("renders the '404' glyph + verbatim sold-out line", () => {
    expect(screen.getByText("404")).toBeInTheDocument();
    expect(
      screen.getByText("This page sold out, or never existed"),
    ).toBeInTheDocument();
  });

  it("offers a route back to the collection, straight to the streetwear demo store", () => {
    // Not /shop: that old address only redirects, and a link to it made the
    // browser prefetch a redirect on every 404 page.
    const link = screen.getByRole("link", { name: /Back to the collection/ });
    expect(link).toHaveAttribute("href", "/kgosi-demo-streetwear");
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC4 — Responsive: mobile-first authoring (360 base, 460/720 breakpoints).
 *
 * jsdom does not lay out media queries, so we assert the responsive CONTRACT is
 * authored: base styles are single-column and the documented breakpoints
 * (460 / 720) exist in the surfaces that reflow. The README mandates 360 base
 * with 460/720 layered upward.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC4 — responsive contract authored (360 base, 460/720 up)", () => {
  it("About pillars: 1-col base, 3-up at 720px", () => {
    const { container } = render(AboutPage());
    const css = Array.from(container.querySelectorAll("style"))
      .map((s) => s.textContent || "")
      .join("\n");
    expect(css).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/@media\s*\(min-width:\s*720px\)/);
    expect(css).toMatch(/repeat\(3,\s*1fr\)/);
  });

  it("Contact grid: stacked base, 2-up at 720px", () => {
    const { container } = render(ContactPage());
    const css = Array.from(container.querySelectorAll("style"))
      .map((s) => s.textContent || "")
      .join("\n");
    expect(css).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/@media\s*\(min-width:\s*720px\)/);
    expect(css).toMatch(/1fr\s+1fr/);
  });

  it("Size guide table scrolls horizontally on narrow viewports (>= 360 legible)", () => {
    const { container } = render(SizeGuidePage());
    const scroller = container.querySelector('[style*="overflow"]') as HTMLElement;
    expect(scroller).not.toBeNull();
    expect(scroller.style.overflowX).toBe("auto");
    const table = container.querySelector("table") as HTMLElement;
    expect(table.style.minWidth).toBe("360px");
  });
});
