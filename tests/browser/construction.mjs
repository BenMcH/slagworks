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
  const errors = [];
  page.on("pageerror", (error) => {
    console.log(error);
    errors.push(error);
  });
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button", { timeout: 3000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: "/tmp/yard.png" });
  const click = (selector) =>
    page.getByText(selector, { exact: true }).first().tap({ timeout: 2000 });
  await click("Belt");
  let touchSession = await page.context().newCDPSession(page);
  async function touch(type, ...touchCoordinates) {
    await touchSession.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: touchCoordinates.map(([x, y], id) => ({ x, y, id })),
    });
  }
  await touch("touchStart", [195, 398]);
  await touch("touchMove", [49, 398]);
  await touch("touchEnd");
  await page.waitForTimeout(300);
  await page.locator("#speed").click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#speed").textContent(), "2×");
  await page.waitForTimeout(1600);
  await page.screenshot({ path: "/tmp/line.png" });
  console.log(await page.locator("body").innerText());
  await click("Build");
  await page.locator('[data-k="2"]').tap({ timeout: 2000 });
  await page.touchscreen.tap(98, 300);
  await click("↻ Rotate");
  await click("Build here");
  const saved = () => page.evaluate(() => JSON.parse(localStorage.slag1));
  assert(
    (await saved()).cells.some(
      ([, machineType, direction], recordIndex) =>
        machineType === 2 && direction === 1,
    ),
  );
  await click("Remove");
  await page.touchscreen.tap(98, 300);
  await page.locator("#undo").tap();
  assert.equal((await saved()).cells.length, 18);
  await page.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("pellets"),
    null,
    { timeout: 11000 },
  );
  await page.touchscreen.tap(195, 398);
  await click("Copy line");
  await touch("touchStart", [50, 422], [340, 422]);
  await touch("touchMove", [130, 422], [260, 422]);
  await touch("touchEnd");
  await page.touchscreen.tap(326, 411);
  await page.touchscreen.tap(195, 411);
  assert(await page.locator("#stamp").isDisabled());
  await page.touchscreen.tap(326, 411);
  for (let iteration = 0; iteration < 4; iteration++)
    await page.locator("#turnLine").tap({ timeout: 2000 });
  assert(await page.locator("#stamp").isEnabled());
  await page.screenshot({ path: "/tmp/stamp.png" });
  await page.tap("#repeatLine");
  await click("Build line");
  await page.touchscreen.tap(326, 411);
  assert(await page.locator("#stamp").isDisabled());
  assert.equal(await page.getAttribute("#repeatLine", "aria-pressed"), "true");
  await click("Move");
  assert.equal((await saved()).cells.length, 31);
  assert.ok((await saved()).z < 30);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector("nav button", { timeout: 2000 });
  assert.equal((await saved()).cells.length, 31);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
