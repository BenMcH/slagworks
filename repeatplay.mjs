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
  page.on("pageerror", (error) => {
    console.log(error);
    errors.push(error);
  });
  const click = (selector) =>
    page.getByText(selector, { exact: true }).first().tap({ timeout: 2000 });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.slag1));
  const salvagers = (state) =>
    state.cells.filter(
      ([, machineType, direction]) => machineType === 2 && direction === 1,
    );
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button", { timeout: 3000 });
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const base = await saved();
  const baseSalvagers = salvagers(base);
  const baseIds = new Set(base.cells.map(([cellOffset]) => cellOffset));
  await click("Build");
  await page.locator('[data-k="2"]').tap({ timeout: 2000 });
  await page.touchscreen.tap(98, 300);
  await click("↻ Rotate");
  const repeat = page.locator("#repeatMachine");
  await repeat.tap({ timeout: 2000 });
  assert.equal(await repeat.getAttribute("aria-pressed"), "true");
  await click("Build here");
  let state = await saved();
  let built = salvagers(state).filter(
    ([cellOffset]) => !baseIds.has(cellOffset),
  );
  assert.equal(built.length, 1);
  assert.equal(state.cells.length, base.cells.length + 1);
  const first = built[0][0];
  await page.touchscreen.tap(49, 300);
  await click("Build here");
  state = await saved();
  built = salvagers(state).filter(([cellOffset]) => !baseIds.has(cellOffset));
  assert.equal(built.length, 2);
  assert.equal(state.cells.length, base.cells.length + 2);
  assert.notEqual(built[0][0], built[1][0]);
  assert.equal(salvagers(state).length, baseSalvagers.length + 2);
  await page.screenshot({ path: "/tmp/repeat.png" });
  await page.locator("#undo").tap();
  state = await saved();
  built = salvagers(state).filter(([cellOffset]) => !baseIds.has(cellOffset));
  assert.equal(built.length, 1);
  assert.equal(built[0][0], first);
  assert.equal(state.cells.length, base.cells.length + 1);
  assert.equal(salvagers(state).length, baseSalvagers.length + 1);
  const session = await page.context().newCDPSession(page);
  const touch = (type, x) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 300, id: 1 }] : [],
    });
  await click("Belt");
  await touch("touchStart", 49);
  await touch("touchMove", 147);
  await touch("touchMove", 49);
  await touch("touchEnd");
  assert.equal((await saved()).cells.length, state.cells.length);
  await touch("touchStart", 49);
  await touch("touchMove", 147);
  await page.screenshot({ path: "/tmp/bend.png" });
  await touch("touchEnd");
  assert.equal((await saved()).cells.length, state.cells.length + 5);
  await page.tap("#undo");
  assert.equal((await saved()).cells.length, state.cells.length);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
