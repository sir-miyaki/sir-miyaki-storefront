// The font check (STYLE_RULES.md). Every button, tab, link, label and form
// field on these pages must draw in one of the original storefront's fonts.
// Browsers don't hand the page's font down to buttons and form fields on their
// own, so without this check a tab or button can quietly fall back to the
// browser's default font. The check reads the font the browser actually uses
// for each element and fails on any that isn't on the list.
import { test, expect, DEMO, signUp, uniqueEmail, waitForHydration } from "./helpers";
import type { Page } from "@playwright/test";

/** The only fonts allowed (next/font adds a prefix, so match by name). */
const ALLOWED = ["Instrument Serif", "Archivo", "JetBrains Mono", "Material Symbols Outlined"];

const CONTROLS = 'button, input, select, textarea, a, label, [role="tab"], [role="button"], [role="menuitem"], summary';

const PUBLIC_PAGES = [
  "/",
  "/pricing",
  "/about",
  "/refunds",
  "/privacy",
  "/terms",
  "/signin",
  "/signup",
  `/${DEMO}`,
  `/${DEMO}/shop`,
  `/${DEMO}/p/meridian-tee`,
  `/${DEMO}/cart`,
  `/${DEMO}/wishlist`,
  `/${DEMO}/shipping`,
  "/kgosi-demo-bakery",
  "/kgosi-demo-beauty",
];

/** The first font each visible control asks for, where it isn't an allowed one. */
async function wrongFonts(page: Page): Promise<string[]> {
  return page.evaluate(
    ({ selector, allowed }) => {
      const bad: string[] = [];
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden") continue;
        const first = style.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
        // next/font names a family like "__Archivo_5a9e3b" (or its "_Fallback_"
        // twin), so drop that wrapping and compare the whole name: "Archivo"
        // must not let "Archivo Black" through.
        const family = first
          .replace(/^_+/, "")
          .replace(/(_Fallback)?_[0-9a-f]{4,}$/, "")
          .replace(/_/g, " ");
        const ok = allowed.includes(family);
        if (!ok) {
          const label = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || "").trim().slice(0, 40);
          bad.push(`<${el.tagName.toLowerCase()}> "${label}" uses ${first}`);
        }
      }
      return bad;
    },
    { selector: CONTROLS, allowed: ALLOWED },
  );
}

test.describe("only the original fonts on buttons, tabs and fields", () => {
  for (const path of PUBLIC_PAGES) {
    test(`page ${path}`, async ({ page }) => {
      await page.goto(path);
      await waitForHydration(page);
      expect(await wrongFonts(page)).toEqual([]);
    });
  }

  test("owner pages after sign-up", async ({ page }) => {
    await signUp(page, { name: "Font Check", email: uniqueEmail("fonts"), password: "Correct-Horse-9-Battery" });
    expect(await wrongFonts(page)).toEqual([]);
    await page.goto("/account");
    await waitForHydration(page);
    expect(await wrongFonts(page)).toEqual([]);
  });
});
