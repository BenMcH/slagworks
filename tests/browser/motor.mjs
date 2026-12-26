import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
page.setDefaultTimeout(3500);
const errors = [];
page.on("pageerror", (error) => errors.push(error));
const tap = (x, y) =>
  page.touchscreen.tap(
    Math.round(195 + x * 48.75),
    Math.round(398 + y * 48.75),
  );
async function build(machineType, x, y, direction = 0) {
  await page.click("nav button:nth-child(3)");
  await page.click('[data-k="' + machineType + '"]');
  await tap(x, y);
  for (let turnIndex = 0; turnIndex < direction; turnIndex++)
    await page.click("#turn");
  await page.click("#place");
}
async function remove(x, y) {
  await page.click("nav button:nth-child(5)");
  await tap(x, y);
}
async function reach(item) {
  await page.waitForFunction(
    (goalText) =>
      document
        .querySelector("#goal")
        .innerText.toLowerCase()
        .includes(goalText),
    item,
    { timeout: 55000 },
  );
  console.log(item, await page.innerText("#cash"));
}
try {
  await page.goto("http://127.0.0.1:8068/#seed-317");
  await page.click("#speed");
  await build(3, 0, -1);
  await build(5, 1, -1);
  await build(4, 2, -1);
  await build(4, 0, 0);
  await reach("pellets");
  await remove(0, 0);
  await build(4, 1, 0);
  await build(6, 0, 0);
  await reach("wire");
  await remove(1, -1);
  await build(7, 1, -1);
  await reach("circuit");
  await remove(1, -1);
  await remove(1, 0);
  await build(4, 2, 0);
  await build(8, 1, 0);
  await build(7, 1, -1, 1);
  await reach("motor");
  await page.screenshot({ path: "/tmp/circuit317.png" });
  for (const [x, y] of [
    [1, -1],
    [0, 0],
    [1, 0],
    [2, 0],
    [2, -1],
  ])
    await remove(x, y);
  await build(4, 0, 0);
  await build(4, 3, 0);
  await build(9, 2, 0);
  await build(5, 2, -1, 1);
  await build(7, 1, 0);
  await build(12, 1, -1);
  await reach("servo");
  await page.screenshot({ path: "/tmp/motor317.png" });
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  const state = await page.evaluate(() => JSON.parse(localStorage.slagSeed317));
  console.log("ticks", state.head[0], "reserve", state.reserves[0]);
  assert(state.head[39] >= 20);
  assert.deepEqual(errors, []);
} catch (error) {
  console.log(await page.innerText("body"));
  await page.screenshot({ path: "/tmp/motorfail.png" });
  throw error;
} finally {
  await browser.close();
}
