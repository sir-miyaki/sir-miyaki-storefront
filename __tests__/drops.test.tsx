/**
 * Spec 0018 — Drops calendar, route `/drops`, Frontend, jsdom layer.
 *
 * Acceptance criteria (specs/0018-drops.md):
 *  AC1: 3 drops render with correct status treatments; upcoming shows a live countdown.
 *  AC2: "Notify me" captures an email to the waitlist API and confirms.
 *  AC3: Numbered-run text + verbatim copy; responsive 360/460/720px.
 *
 * Verify plan:
 *  - Component test: status→treatment mapping, countdown on upcoming, notify→waitlist call.
 *
 * Tests render the real async server DropsPage (composed via `await DropsPage()`)
 * and the DropRow / NotifyForm client components, binding to the SM_API seam
 * (getDrops() → 3-item SM_DROPS: d002 live, d003 upcoming+target, d001 soldout).
 * Copy is asserted against SM_DROPS / the prototype, never re-hard-coded blindly.
 *
 * NotifyForm POSTs to /api/waitlist via fetch(); jsdom has no server, so we STUB
 * global fetch (vi.fn) and assert URL + { email, dropId } body, then drive the
 * success branch off the stubbed Response.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";

import DropsPage from "@/app/drops/page";
import { DropRow } from "@/app/drops/DropRow";
import { NotifyForm } from "@/app/drops/NotifyForm";
import { SM_API, SM_DROPS, type SMDrop } from "@/lib/sm-api";

afterEach(cleanup);

/* ── Helpers ─────────────────────────────────────────────────────────────── */

const dropById = (id: string): SMDrop => SM_DROPS.find((d) => d.id === id)!;
const LIVE = dropById("d002");
const UPCOMING = dropById("d003");
const SOLDOUT = dropById("d001");

async function renderPage() {
  const el = await DropsPage();
  return render(el);
}

/* ── Verify plan: data shape / fixture sanity ──────────────────────────────
 * The whole suite leans on the seam returning exactly the 3 prototype drops in
 * chronological-chapter order; assert that contract up front so a fixture drift
 * surfaces as one clear failure rather than scattered noise. */
describe("Drops fixture (SM_API.getDrops seam)", () => {
  it("returns exactly 3 drops: live d002, upcoming d003 (with target), soldout d001", async () => {
    const drops = await SM_API.getDrops();
    expect(drops).toHaveLength(3);
    expect(drops.map((d) => d.status).sort()).toEqual(["live", "soldout", "upcoming"]);
    expect(LIVE.status).toBe("live");
    expect(UPCOMING.status).toBe("upcoming");
    expect(typeof UPCOMING.target).toBe("number");
    expect(SOLDOUT.status).toBe("soldout");
    // live drop carries no countdown target
    expect(LIVE.target).toBeUndefined();
  });
});

/* ── AC1: 3 drops render with correct status treatments + live countdown ──── */
describe("AC1 — three drops render with the right status treatment", () => {
  it("renders all 3 chapter rows (one per drop)", async () => {
    await renderPage();
    expect(screen.getByText(LIVE.title)).toBeInTheDocument();
    expect(screen.getByText(UPCOMING.title)).toBeInTheDocument();
    expect(screen.getByText(SOLDOUT.title)).toBeInTheDocument();
    // 3 chapter headings (h2)
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings).toHaveLength(3);
  });

  it("LIVE drop: 'Live now' tag + 'Shop the drop' linking to /shop", async () => {
    await renderPage();
    expect(screen.getByText("Live now")).toBeInTheDocument();
    const shop = screen.getByRole("link", { name: /shop the drop/i });
    expect(shop).toHaveAttribute("href", "/shop");
  });

  it("UPCOMING drop: 'Upcoming' tag + 'Notify me' (no Shop/lookbook CTA)", async () => {
    await renderPage();
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /notify me/i })).toBeInTheDocument();
  });

  it("SOLDOUT drop: 'Sold out' tag + 'View the lookbook' linking to /lookbook + grayscale media", async () => {
    const { container } = await renderPage();
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    const look = screen.getByRole("link", { name: /view the lookbook/i });
    expect(look).toHaveAttribute("href", "/lookbook");
    // grayscale treatment on the soldout media image (the prototype filter)
    const img = container.querySelector(`img[src="${SOLDOUT.image}"]`) as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.style.filter).toContain("grayscale");
  });

  it("status→treatment mapping is exclusive: only the upcoming row shows Notify me", async () => {
    await renderPage();
    expect(screen.getAllByRole("button", { name: /notify me/i })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: /shop the drop/i })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: /view the lookbook/i })).toHaveLength(1);
  });

  it("UPCOMING drop shows a LIVE (ticking) countdown to its target", async () => {
    vi.useFakeTimers();
    try {
      // Render the upcoming row in isolation so countdown assertions are unambiguous.
      // target is ~21 days out → Days unit must be non-zero and ticking.
      render(<DropRow drop={UPCOMING} flip={false} />);

      // Countdown unit labels present (Days/Hrs/Min/Sec).
      expect(screen.getByText("Days")).toBeInTheDocument();
      expect(screen.getByText("Sec")).toBeInTheDocument();

      // The countdown advances on the 1s interval → proves it's live/ticking.
      // (DropCountdown reads Date.now(); vi.useFakeTimers also fakes the clock,
      // so advancing time both fires the interval and moves the displayed diff.)
      const before = screen.getByText("Sec").parentElement!.textContent;
      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      const after = screen.getByText("Sec").parentElement!.textContent;
      expect(after).not.toEqual(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it("countdown is NOT rendered for live or soldout rows", () => {
    const { rerender } = render(<DropRow drop={LIVE} flip={false} />);
    expect(screen.queryByText("Days")).not.toBeInTheDocument();
    rerender(<DropRow drop={SOLDOUT} flip={false} />);
    expect(screen.queryByText("Days")).not.toBeInTheDocument();
  });
});

/* ── AC2: Notify me → reveal email field → POST { email, dropId } → confirm ── */
describe("AC2 — Notify me captures an email to the waitlist API and confirms", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("clicking 'Notify me' reveals an email input field", () => {
    render(<NotifyForm dropId={UPCOMING.id} />);
    // Collapsed initially: a button, no email field.
    expect(screen.queryByLabelText(/email/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));
    const input = screen.getByLabelText(/email/i);
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute("type", "email");
  });

  it("submitting POSTs to /api/waitlist with { email, dropId } and shows the confirmation", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    render(<NotifyForm dropId={UPCOMING.id} />);
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));

    const input = screen.getByLabelText(/email/i);
    fireEvent.change(input, { target: { value: "fan@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/waitlist");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init!.body as string)).toEqual({
      email: "fan@example.com",
      dropId: UPCOMING.id,
    });

    // Confirmation surfaces after a successful response.
    await waitFor(() =>
      expect(screen.getByText(/you're on the list/i)).toBeInTheDocument()
    );
  });

  it("the dropId in the waitlist payload matches the row's drop (not hard-coded)", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    render(<NotifyForm dropId="d999-custom" />);
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "x@y.co" },
    });
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    expect(body.dropId).toBe("d999-custom");
  });

  it("does NOT post (or confirm) when the email field is empty", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    render(<NotifyForm dropId={UPCOMING.id} />);
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));
    // submit with empty value — guard should block the call
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/you're on the list/i)).not.toBeInTheDocument();
  });

  it("wires NotifyForm into the upcoming row on the full page (end-to-end on /drops)", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: "page@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /notify me/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    // The page must wire the UPCOMING drop's id through to the waitlist payload.
    expect(body.dropId).toBe(UPCOMING.id);
  });
});

/* ── AC3: numbered-run text + verbatim copy + responsive intent ────────────── */
describe("AC3 — numbered-run text + verbatim copy", () => {
  it("masthead: verbatim kicker, heading, and blurb", async () => {
    await renderPage();
    expect(screen.getByText("Release calendar")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "The Drops" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Each chapter is cut once and numbered\. When a drop sells through, it's archived — never restocked\. Join the list for first access\./
      )
    ).toBeInTheDocument();
  });

  it("each row carries verbatim 'Chapter NNN' kicker + chapter number on the media", async () => {
    const { container } = await renderPage();
    expect(screen.getByText(`Chapter ${LIVE.n}`)).toBeInTheDocument();
    expect(screen.getByText(`Chapter ${UPCOMING.n}`)).toBeInTheDocument();
    expect(screen.getByText(`Chapter ${SOLDOUT.n}`)).toBeInTheDocument();
    // big chapter number overlay on the media for each drop
    for (const d of [LIVE, UPCOMING, SOLDOUT]) {
      expect(within(container).getAllByText(d.n).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("renders the numbered-run ('pieces') text verbatim for every drop", async () => {
    await renderPage();
    expect(screen.getByText(LIVE.pieces)).toBeInTheDocument(); // "Numbered to 120"
    expect(screen.getByText(UPCOMING.pieces)).toBeInTheDocument(); // "Numbered to 90"
    expect(screen.getByText(SOLDOUT.pieces)).toBeInTheDocument(); // "Sold out · 80 pieces"
  });

  it("renders the window text verbatim for every drop", async () => {
    await renderPage();
    expect(screen.getByText(LIVE.window)).toBeInTheDocument();
    expect(screen.getByText(UPCOMING.window)).toBeInTheDocument();
    expect(screen.getByText(SOLDOUT.window)).toBeInTheDocument();
  });

  it("renders each drop's blurb verbatim", async () => {
    await renderPage();
    expect(screen.getByText(LIVE.blurb)).toBeInTheDocument();
    expect(screen.getByText(UPCOMING.blurb)).toBeInTheDocument();
    expect(screen.getByText(SOLDOUT.blurb)).toBeInTheDocument();
  });

  it("labels Window/Run for each chapter", async () => {
    await renderPage();
    expect(screen.getAllByText("Window")).toHaveLength(3);
    expect(screen.getAllByText("Run")).toHaveLength(3);
  });

  it("responsive intent: rows split into 1fr|1fr at 720px and stack below (image-over-copy)", async () => {
    const { container } = await renderPage();
    const css = container.querySelector("style")!.textContent || "";
    // base (mobile): single column grid
    expect(css).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/);
    // 720px breakpoint splits into two columns
    expect(css).toMatch(/@media\s*\(min-width:\s*720px\)/);
    expect(css).toMatch(
      /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(0,\s*1fr\)/
    );
    // mobile forces media first (image-over-copy) per README §Drops
    expect(css).toMatch(/\.sm-drop-media\s*\{\s*order:\s*0/);
    expect(css).toMatch(/\.sm-drop-body\s*\{\s*order:\s*1/);
  });

  it("alternates the row order: odd rows flip body/media (1fr|1fr swap)", async () => {
    const { container } = await renderPage();
    const rows = container.querySelectorAll(".sm-drop-row");
    expect(rows).toHaveLength(3);
    // index 1 (the 2nd drop, live d002) is flipped
    expect(rows[1].classList.contains("sm-drop-row--flip")).toBe(true);
    expect(rows[0].classList.contains("sm-drop-row--flip")).toBe(false);
    expect(rows[2].classList.contains("sm-drop-row--flip")).toBe(false);
  });
});
