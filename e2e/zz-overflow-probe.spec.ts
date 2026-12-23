// TEMPORARY (removed in the next push): lists what sticks out to the right on
// the pages the look check found wider on pull request 97.
import { test, DEMO } from "./helpers";

for (const path of [`/${DEMO}`, "/about"]) {
  test(`probe overflow ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    const found = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const out: string[] = [`clientWidth=${w} scrollWidth=${document.documentElement.scrollWidth}`];
      for (const el of Array.from(document.querySelectorAll("body *"))) {
        const r = el.getBoundingClientRect();
        if (r.right > w + 0.5 && r.width > 0) {
          const s = getComputedStyle(el);
          out.push(`${el.tagName}.${String(el.className).slice(0, 60)} right=${r.right.toFixed(1)} w=${r.width.toFixed(1)} pos=${s.position} font=${s.fontFamily.slice(0, 40)} text=${(el.textContent ?? "").trim().slice(0, 40)}`);
        }
      }
      return out.slice(0, 40);
    });
    console.log(`PROBE ${path}\n${found.join("\n")}`);
  });
}
