// The look check. Every page below is photographed on desktop and phone and
// compared, pixel by pixel, with the approved picture kept in
// e2e/visual.spec.ts-snapshots/. A change to fonts, colours, spacing or layout
// fails this test, so no look changes without written approval (STYLE_RULES.md).
//
// To make the steady pictures:
//   - motion is set to "reduced", so reveals and films show their still state;
//   - photos from other sites are swapped for one plain grey tile, because the
//     photo hosts can change or be slow, and that is not a change to our look;
//   - the cookie choice is already made, so the banner doesn't cover the page.
//
// Approved pictures are made in CI only (fonts draw differently on other
// machines): run the "Visual baselines" workflow on the branch, after the
// change has written approval.
import { test, expect, DEMO } from "./helpers";
import type { Page } from "@playwright/test";

const PAGES: Array<{ name: string; path: string }> = [
  { name: "kgosi-home", path: "/" },
  { name: "kgosi-pricing", path: "/pricing" },
  { name: "kgosi-about", path: "/about" },
  { name: "kgosi-refunds", path: "/refunds" },
  { name: "kgosi-privacy", path: "/privacy" },
  { name: "kgosi-terms", path: "/terms" },
  { name: "sign-in", path: "/signin" },
  { name: "sign-up", path: "/signup" },
  { name: "streetwear-home", path: `/${DEMO}` },
  { name: "streetwear-shop", path: `/${DEMO}/shop` },
  { name: "streetwear-product", path: `/${DEMO}/p/meridian-tee` },
  { name: "streetwear-cart", path: `/${DEMO}/cart` },
  { name: "streetwear-wishlist", path: `/${DEMO}/wishlist` },
  { name: "streetwear-shipping", path: `/${DEMO}/shipping` },
  { name: "bakery-home", path: "/kgosi-demo-bakery" },
  { name: "beauty-home", path: "/kgosi-demo-beauty" },
];

// A 1x1 grey PNG, stretched by the page to the photo's box.
const GREY = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4efU8AAUIAn44PGhAAAAAAElFTkSuQmCC",
  "base64",
);

async function steady(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "sm-cookie-consent",
      JSON.stringify({ essential: true, analytics: false, marketing: false }),
    );
  });
  const grey = { status: 200, contentType: "image/png", body: GREY };
  await page.route(/images\.unsplash\.com|images\.pexels\.com|\/_next\/image\?/, (route) => route.fulfill(grey));
}

test.use({ contextOptions: { reducedMotion: "reduce" } });

for (const { name, path } of PAGES) {
  test(`the ${name} page looks as approved`, async ({ page }) => {
    await steady(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`${name}.png`, {
      fullPage: true,
      animations: "disabled",
      caret: "hide",
      // Small anti-aliasing differences between runs are not a change of look.
      maxDiffPixelRatio: 0.002,
    });
  });
}
