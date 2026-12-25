// TEMPORARY (removed in the next push): what the speed check's slow /signup
// paint is, on a throttled phone like Lighthouse's.
import { test } from "./helpers";

for (const path of ["/signup", "/pricing"]) {
  test(`probe LCP ${path}`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      (window as unknown as { __lcp: unknown[] }).__lcp = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as Array<{ startTime: number; size: number; element: Element | null; url: string; renderTime: number; loadTime: number }>) {
          (window as unknown as { __lcp: unknown[] }).__lcp.push({
            t: Math.round(e.startTime),
            size: e.size,
            el: e.element ? `${e.element.tagName}.${e.element.className} "${(e.element.textContent ?? "").slice(0, 40)}"` : null,
            url: e.url,
          });
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    await page.goto(path, { waitUntil: "load" });
    await page.waitForTimeout(6000);
    const info = await page.evaluate(() => ({
      lcp: (window as unknown as { __lcp: unknown[] }).__lcp,
      res: performance.getEntriesByType("resource").map((r) => {
        const x = r as PerformanceResourceTiming;
        return `${Math.round(x.startTime)}-${Math.round(x.responseEnd)} ${x.initiatorType} ${x.name.replace(location.origin, "")} ${x.transferSize}`;
      }),
      nav: (() => {
        const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        return { ttfb: Math.round(n.responseStart), domContent: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), size: n.transferSize };
      })(),
      fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
    }));
    console.log(`LCPPROBE ${path} ${JSON.stringify(info, null, 1)}`);
  });
}
