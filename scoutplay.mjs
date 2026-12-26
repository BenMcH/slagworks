import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://127.0.0.1:8068/#seed-317");
  await page.click("#speed");
  await page.click("#speed");
  await page.tap("#map");
  await page.click("#scout");
  await page.screenshot({ path: "/tmp/scout317.png" });
  await page
    .locator("#sites button")
    .filter({ hasText: "6, -3" })
    .first()
    .tap();
  assert.match(await page.innerText("#state"), /rich units/);
  await page.click("#close");
  await page.click("nav button:nth-child(3)");
  await page.click('[data-k="3"]');
  const machine = () => page.touchscreen.tap(152, 422);
  await machine();
  assert.match(await page.innerText("#state"), /No power/);
  await page.click("#place");
  await machine();
  await page.click("#wind");
  await page.screenshot({ path: "/tmp/wind317.png" });
  await page.click("#place");
  await machine();
  assert.match(await page.innerText("#state"), /Powered/);
  assert.equal(await page.isVisible("#wind"), false);
  await page.click("#undo");
  await machine();
  assert.match(await page.innerText("#state"), /No power/);
  // Resume an older low-reserve yard, then claim the second heap.
  await page.addInitScript(() => {
    const yard = JSON.parse(localStorage.slagSeed317);
    yard.reserves[0] = 60;
    localStorage.slagSeed317 = JSON.stringify(yard);
  });
  await page.reload();
  await page.tap("#prospect");
  await page.locator("#sites button").first().tap();
  await page.click("#place");
  await page.waitForSelector("#note", { state: "visible" });
  assert.equal(await page.isVisible("#prospect"), false);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
