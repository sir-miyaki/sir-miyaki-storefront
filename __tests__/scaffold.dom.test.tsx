/**
 * Spec 0001 — Project scaffold (Foundation), jsdom layer.
 * AC3: root layout applies data-theme="base" on <html>.
 * AC2: the placeholder page renders.
 *
 * The App Router root layout/page are plain function components; we invoke them
 * directly and inspect the produced React element tree (rendering <html> into
 * jsdom's existing document is invalid, so we assert on the element props).
 */
import { describe, it, expect, vi } from "vitest";
import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import RootLayout from "@/app/layout";

const h = vi.hoisted(() => ({ path: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(h.path ? { "x-kgosi-path": h.path } : {}),
}));
import HomePage from "@/app/page";
import { TAGLINE, VISION } from "@/components/marketing/Home";

describe('AC3 — root layout sets data-theme="base" on <html>', () => {
  it('RootLayout renders an <html> element carrying data-theme="base"', async () => {
    const el = (await RootLayout({ children: null })) as ReactElement<
      Record<string, unknown>
    >;
    expect(el.type).toBe("html");
    expect(el.props["data-theme"]).toBe("base");
  });

  it('layout source declares <html data-theme="base">', async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(
      path.resolve(__dirname, "../app/layout.tsx"),
      "utf8",
    );
    expect(src).toMatch(/<html[^>]*data-theme=["']base["']/);
  });
});

describe("AC2 — a page renders at /", () => {
  // app/page.tsx is now the Kgosi marketing home: an async server component
  // that reads the demo stores from the DB (and shows none if it can't).
  // Full coverage lives in __tests__/marketing.test.tsx.
  it("HomePage renders the Kgosi marketing home", async () => {
    const el = await HomePage();
    render(el);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(TAGLINE);
    expect(screen.getByText(VISION)).toBeInTheDocument();
  });
});
