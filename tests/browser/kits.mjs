import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://127.0.0.1:8068/#seed-317~industrial");
  await page.waitForSelector("nav button");
  // Pre-earn the tier and one blueprint's plate. All building goes through touch.
  await page.addInitScript(() => {
    if (sessionStorage.prepared) return;
    const slot = JSON.parse(localStorage["slagSeed317~industrial"]);
    slot.head[1] = 500;
    slot.head[2] = 3;
    slot.head[36] = 1;
    localStorage["slagSeed317~industrial"] = JSON.stringify(slot);
    sessionStorage.prepared = 1;
  });
  await page.reload();
  const tap = (selector) => page.locator(selector).tap();
  const build = "nav button:nth-child(3)";
  await tap(build);
  await tap('[data-k="8"]');
  await page.touchscreen.tap(195, 398);
  await tap("#place");
  await tap(build);
  await tap("#area");
  await page.touchscreen.tap(195, 398);
  await page.touchscreen.tap(244, 398);
  await tap("#stamp");
  await page.reload();
  await page.waitForSelector("nav button");
  const kits = () =>
    page.evaluate(() =>
      JSON.parse(localStorage["slagSeed317~industrial"])
        .cells.filter(([, kind]) => kind === 8)
        .map((record) => record[11]),
    );
  assert.deepEqual(await kits(), [1, 1]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
