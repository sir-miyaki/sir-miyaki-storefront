// TEMPORARY (removed in the next push): why the icon font isn't used on the
// pages the look check found wider on pull request 97.
import { test, DEMO } from "./helpers";

test(`probe icon font on /${DEMO}`, async ({ page }) => {
  const logs: string[] = [];
  page.on("console", (m) => logs.push(`console.${m.type()}: ${m.text().slice(0, 300)}`));
  page.on("requestfailed", (r) => logs.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    if (/fonts\//.test(r.url())) logs.push(`response: ${r.status()} ${r.url()} ${r.headers()["content-type"]} ${r.headers()["content-length"]}`);
  });
  await page.goto(`/${DEMO}`);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  const state = await page.evaluate(async () => {
    const faces = Array.from(document.fonts).map((f) => `${f.family} ${f.weight} ${f.status}`);
    const fetched = await fetch("/fonts/material-symbols-outlined.woff2").then(async (r) => `${r.status} ${(await r.arrayBuffer()).byteLength}`);
    const face = new FontFace("ProbeIcons", "url(/fonts/material-symbols-outlined.woff2)");
    let loadResult = "";
    try {
      await face.load();
      loadResult = "loaded";
    } catch (e) {
      loadResult = `error ${String(e)}`;
    }
    const css = Array.from(document.styleSheets)
      .map((s) => {
        try {
          return Array.from(s.cssRules).filter((r) => r.cssText.includes("Material Symbols")).map((r) => r.cssText.slice(0, 200));
        } catch {
          return [`(cross-origin ${s.href})`];
        }
      })
      .flat();
    return { faces, fetched, loadResult, check: document.fonts.check('24px "Material Symbols Outlined"', "shopping_bag"), css };
  });
  console.log(`PROBE2 ${JSON.stringify(state, null, 1)}\n${logs.join("\n")}`);
});
