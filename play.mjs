import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e);
  });
  await p.goto("http://127.0.0.1:8068");
  await p.waitForSelector("nav button", { timeout: 3000 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: "/tmp/yard.png" });
  const click = (s) =>
    p.getByText(s, { exact: true }).first().tap({ timeout: 2000 });
  await click("Belt");
  let s = await p.context().newCDPSession(p);
  async function touch(type, ...xy) {
    await s.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: xy.map(([x, y], id) => ({ x, y, id })),
    });
  }
  await touch("touchStart", [195, 398]);
  await touch("touchMove", [49, 398]);
  await touch("touchEnd");
  await p.waitForTimeout(300);
  await p.locator("#speed").click();
  await p.waitForTimeout(250);
  assert.equal(await p.locator("#speed").textContent(), "2×");
  await p.waitForTimeout(1600);
  await p.screenshot({ path: "/tmp/line.png" });
  console.log(await p.locator("body").innerText());
  await click("Build");
  await p.locator('[data-k="2"]').tap({ timeout: 2000 });
  await p.touchscreen.tap(98, 300);
  await click("↻ Rotate");
  await click("Build here");
  const saved = () => p.evaluate(() => JSON.parse(localStorage.slag1));
  assert((await saved()).cells.some(([, k, d], j) => k === 2 && d === 1));
  await click("Remove");
  await p.touchscreen.tap(98, 300);
  await p.locator("#undo").tap();
  assert.equal((await saved()).cells.length, 18);
  await p.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("pellets"),
    null,
    { timeout: 11000 },
  );
  await p.touchscreen.tap(195, 398);
  await click("Copy line");
  await touch("touchStart", [50, 422], [340, 422]);
  await touch("touchMove", [130, 422], [260, 422]);
  await touch("touchEnd");
  await p.touchscreen.tap(326, 411);
  await p.touchscreen.tap(195, 411);
  assert(await p.locator("#stamp").isDisabled());
  await p.touchscreen.tap(326, 411);
  for (let n = 0; n < 4; n++)
    await p.locator("#turnLine").tap({ timeout: 2000 });
  assert(await p.locator("#stamp").isEnabled());
  await p.screenshot({ path: "/tmp/stamp.png" });
  await p.tap("#repeatLine");
  await click("Build line");
  await p.touchscreen.tap(326, 411);
  assert(await p.locator("#stamp").isDisabled());
  assert.equal(await p.getAttribute("#repeatLine", "aria-pressed"), "true");
  await click("Move");
  assert.equal((await saved()).cells.length, 31);
  assert.ok((await saved()).z < 30);
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.context().setOffline(true);
  await p.reload();
  await p.waitForSelector("nav button", { timeout: 2000 });
  assert.equal((await saved()).cells.length, 31);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
