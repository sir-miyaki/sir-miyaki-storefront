/**
 * Spec 0001 — Project scaffold (Foundation), jsdom layer.
 * AC3: root layout applies data-theme="miyaki" on <html>.
 * AC2: the placeholder page renders.
 *
 * The App Router root layout/page are plain function components; we invoke them
 * directly and inspect the produced React element tree (rendering <html> into
 * jsdom's existing document is invalid, so we assert on the element props).
 */
import { describe, it, expect } from "vitest";
import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import RootLayout from "@/app/layout";
import HomePage from "@/app/page";

describe('AC3 — root layout sets data-theme="miyaki" on <html>', () => {
  it('RootLayout renders an <html> element carrying data-theme="miyaki"', () => {
    const el = RootLayout({ children: null }) as ReactElement<
      Record<string, unknown>
    >;
    expect(el.type).toBe("html");
    expect(el.props["data-theme"]).toBe("miyaki");
  });

  it('layout source declares <html data-theme="miyaki">', async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(
      path.resolve(__dirname, "../app/layout.tsx"),
      "utf8",
    );
    expect(src).toMatch(/<html[^>]*data-theme=["']miyaki["']/);
  });
});

describe("AC2 — placeholder page renders at /", () => {
  it("HomePage renders the Sir Miyaki placeholder content", () => {
    render(<HomePage />);
    expect(
      screen.getByRole("heading", { name: /sir miyaki/i }),
    ).toBeInTheDocument();
  });
});
