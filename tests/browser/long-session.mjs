import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  let page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  let errors = [];
  page.on("pageerror", (error) => {
    errors.push(error);
    console.error(error);
  });
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button", { timeout: 3000 });
  const tap = (selector) =>
    page.locator(selector).first().tap({ timeout: 2200 });
  const tile = (x, y) => [
    Math.round(195 + x * 48.75),
    Math.round(398 + y * 48.75),
  ];
  const point = (x, y) => page.touchscreen.tap(...tile(x, y));
  const pic = (name) => page.screenshot({ path: "/tmp/" + name + ".png" });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.slag1));
  const session = await page.context().newCDPSession(page);
  async function drag(...steps) {
    await tap("nav button:nth-child(2)");
    let first = true;
    for (let [x, y] of steps.map(([tileX, tileY]) => tile(tileX, tileY))) {
      await session.send("Input.dispatchTouchEvent", {
        type: first ? "touchStart" : "touchMove",
        touchPoints: [{ x, y }],
      });
      first = false;
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await page.waitForTimeout(160);
  }
  async function build(machineType, x, y, turns = 0) {
    await tap("nav button:nth-child(3)");
    await tap('[data-k="' + machineType + '"]');
    await point(x, y);
    for (let turnIndex = 0; turnIndex < turns; turnIndex++) await tap("#turn");
    await tap("#place");
  }
  await tap("#speed");
  await drag([0, 0], [-3, 0]);
  await page.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("pellets"),
    null,
    { timeout: 9500 },
  );
  await build(6, -1, 0);
  await pic("pellets");
  await tap("#map");
  await pic("atlas");
  await tap('[data-dest="0"]');
  await pic("site");
  await tap("#close");
  await tap("#home");
  await page.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("wire coils"),
    null,
    { timeout: 12000 },
  );
  await build(7, 1, 1);
  await tap("nav button:nth-child(5)");
  await point(2, 1);
  await build(4, 2, 1);
  await drag([-1, -2], [1, -2]);
  assert.ok(
    (await saved()).cells.some(([, machineType]) => machineType === 13),
  );
  await page.locator("#stats").click();
  await tap("#audio");
  await pic("ledger");
  await tap("#close");
  await page.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("circuits"),
    null,
    { timeout: 18000 },
  );
  await pic("circuits");
  console.log(
    "Shipped totals",
    (
      await page.evaluate(() => {
        dispatchEvent(new Event("pagehide"));
        return JSON.parse(localStorage.slag1);
      })
    ).head.slice(32, 43),
  );
  await page.evaluate(() => {
    localStorage.slag1 = "broken";
  });
  await page.reload();
  await page.waitForSelector("nav button", { timeout: 3000 });
  assert.match(await page.locator("#goal").innerText(), /circuits/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
