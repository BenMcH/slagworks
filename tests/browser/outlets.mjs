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
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button");

  // Inspecting a placed machine names each outlet side and shows its item.
  await page.touchscreen.tap(195, 398);
  await page.waitForSelector("section h3");
  assert.equal(await page.locator("section h3").innerText(), "Sorter");
  assert.match(
    await page.locator(".outlets").innerText(),
    /Metal[\s\S]*forward[\s\S]*Plastic[\s\S]*clockwise/i,
  );
  assert.equal(await page.locator(".outlet canvas").count(), 2);
  await page.screenshot({ path: "/tmp/sorter-outlets.png" });
  await page.locator("#close").tap();

  // Workshop recipes state which side each fixed output uses.
  await page.tap("nav button:nth-child(3)");
  assert.match(
    await page.locator('[data-k="3"] small').innerText(),
    /Metal forward \+ Plastic clockwise/,
  );

  // Preview labels the rotated outlet side and shows the output icon.
  await page.locator('[data-k="5"]').tap();
  await page.touchscreen.tap(49, 300);
  await page.waitForSelector("section h3");
  assert.match(await page.locator("section h3").innerText(), /^Press/);
  assert.match(
    await page.locator(".outlets").innerText(),
    /Plate[\s\S]*forward/i,
  );
  assert.equal(await page.locator(".outlet canvas").count(), 1);
  await page.screenshot({ path: "/tmp/press-outlets.png" });
  assert.deepEqual(errors, []);
  console.log("Outlet side labels, icons and workshop recipes passed");
} finally {
  await browser.close();
}
