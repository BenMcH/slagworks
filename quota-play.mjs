// A browser quota failure must leave the unsaved, playable yard in memory.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(4000);
  const base = process.env.YARD_URL || "http://127.0.0.1:8068/";
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto(base);
  await page.waitForSelector("nav button");
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (storageKey, storedValue) {
      if (storageKey === "slag1")
        throw new DOMException("Storage full", "QuotaExceededError");
      return set.call(this, storageKey, storedValue);
    };
  });
  await page.tap("#goal");
  await page.tap("#runs");
  await page.fill("#seed", "317");
  await page.tap("#openSeed");
  await page.waitForTimeout(300);
  assert.equal(page.url(), base);
  assert.match(await page.innerText("#note"), /Storage full/);
  await page.tap("#close");
  await page.tap("#goal");
  await page.tap("#yards");
  await page.tap('[data-yard="1"]');
  await page.waitForTimeout(300);
  assert.equal(page.url(), base);
  assert.match(await page.innerText("#note"), /Storage full/);
  await page.click("#stats");
  await page.click("#saves");
  const download = page.waitForEvent("download");
  await page.click("#download");
  assert.equal(await (await download).failure(), null);
  assert.deepEqual(errors, []);
  console.log("Full storage blocks unsafe map changes and still allows export");
} finally {
  await browser.close();
}
