import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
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
  async function open(seed) {
    await page.locator("#goal").click();
    await page.locator("#runs").click();
    if (seed) {
      await page.fill("#seed", String(seed));
      await page.click("#openSeed");
    } else await page.click("#random");
    await page.waitForFunction(
      (old) =>
        location.hash.startsWith("#seed-") &&
        document
          .querySelector("#note")
          ?.innerText.includes("Seed " + location.hash.slice(6) + " ·") &&
        location.hash !== old,
      seed ? "#seed-0" : "#seed-317",
    );
  }
  await open(317);
  await page.screenshot({ path: "/tmp/map317.png" });
  async function build(machineType, x, y) {
    await page.click("nav button:nth-child(3)");
    await page.click('[data-k="' + machineType + '"]');
    await page.touchscreen.tap(
      Math.round(195 + x * 48.75),
      Math.round(398 + y * 48.75),
    );
    await page.click("#place");
  }
  await page.click("#speed");
  await build(3, 0, -1);
  await build(5, 1, -1);
  await build(4, 2, -1);
  await build(4, 0, 0);
  await page.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("pellets"),
    null,
    { timeout: 11000 },
  );
  const cells = () =>
    page.evaluate(() => JSON.parse(localStorage.slagSeed317).cells);
  let first = await cells();
  assert.equal(first.length, 9);
  await open();
  await page.waitForSelector("nav button");
  await page.screenshot({ path: "/tmp/maprandom.png" });
  await open(317);
  assert.deepEqual(
    (await cells()).map((record) => record.slice(0, 3)),
    first.map((record) => record.slice(0, 3)),
  );
  await page.click("#goal");
  await page.click("#runs");
  await page.click('[data-id="0"]');
  await page.waitForFunction(() =>
    document.querySelector("#note")?.innerText.includes("blue arrow"),
  );
  assert.deepEqual(errors, []);
  console.log("Seed switching, placement and resume passed");
} finally {
  await browser.close();
}
