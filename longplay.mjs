import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  let p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  let errors = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  await p.goto("http://127.0.0.1:8068");
  await p.waitForSelector("nav button", { timeout: 3000 });
  const tap = (s) => p.locator(s).first().tap({ timeout: 2200 });
  const tile = (x, y) => [
    Math.round(195 + x * 48.75),
    Math.round(398 + y * 48.75),
  ];
  const point = (x, y) => p.touchscreen.tap(...tile(x, y));
  const pic = (name) => p.screenshot({ path: "/tmp/" + name + ".png" });
  const saved = () => p.evaluate(() => JSON.parse(localStorage.slag1));
  const session = await p.context().newCDPSession(p);
  async function drag(...steps) {
    await tap("nav button:nth-child(2)");
    let first = true;
    for (let [x, y] of steps.map(([u, v]) => tile(u, v))) {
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
    await p.waitForTimeout(160);
  }
  async function build(k, x, y, turns = 0) {
    await tap("nav button:nth-child(3)");
    await tap('[data-k="' + k + '"]');
    await point(x, y);
    for (let n = 0; n < turns; n++) await tap("#turn");
    await tap("#place");
  }
  await tap("#speed");
  await drag([0, 0], [-3, 0]);
  await p.waitForFunction(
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
  await p.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("wire coils"),
    null,
    { timeout: 12000 },
  );
  await build(7, 1, 1);
  await tap("nav button:nth-child(5)");
  await point(2, 1);
  await build(4, 2, 1);
  await drag([-1, -2], [1, -2]);
  assert.ok((await saved()).cells.some(([, k]) => k === 13));
  await p.locator("#stats").click();
  await tap("#audio");
  await pic("ledger");
  await tap("#close");
  await p.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("circuits"),
    null,
    { timeout: 18000 },
  );
  await pic("circuits");
  console.log(
    "Shipped totals",
    (
      await p.evaluate(() => {
        dispatchEvent(new Event("pagehide"));
        return JSON.parse(localStorage.slag1);
      })
    ).head.slice(32, 43),
  );
  await p.evaluate(() => {
    localStorage.slag1 = "broken";
  });
  await p.reload();
  await p.waitForSelector("nav button", { timeout: 3000 });
  assert.match(await p.locator("#goal").innerText(), /circuits/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
