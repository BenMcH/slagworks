import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
const p = await b.newPage({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
p.setDefaultTimeout(3500);
const errors = [];
p.on("pageerror", (e) => errors.push(e));
const tap = (x, y) =>
  p.touchscreen.tap(Math.round(195 + x * 48.75), Math.round(398 + y * 48.75));
async function build(k, x, y, d = 0) {
  await p.click("nav button:nth-child(3)");
  await p.click('[data-k="' + k + '"]');
  await tap(x, y);
  for (let j = 0; j < d; j++) await p.click("#turn");
  await p.click("#place");
}
async function remove(x, y) {
  await p.click("nav button:nth-child(5)");
  await tap(x, y);
}
async function reach(item) {
  await p.waitForFunction(
    (v) => document.querySelector("#goal").innerText.toLowerCase().includes(v),
    item,
    { timeout: 55000 },
  );
  console.log(item, await p.innerText("#cash"));
}
try {
  await p.goto("http://127.0.0.1:8068/#seed-317");
  await p.click("#speed");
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
  await p.screenshot({ path: "/tmp/circuit317.png" });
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
  await p.screenshot({ path: "/tmp/motor317.png" });
  await p.evaluate(() => dispatchEvent(new Event("pagehide")));
  const state = await p.evaluate(() => JSON.parse(localStorage.slagSeed317));
  console.log("ticks", state.head[0], "reserve", state.reserves[0]);
  assert(state.head[39] >= 20);
  assert.deepEqual(errors, []);
} catch (e) {
  console.log(await p.innerText("body"));
  await p.screenshot({ path: "/tmp/motorfail.png" });
  throw e;
} finally {
  await b.close();
}
