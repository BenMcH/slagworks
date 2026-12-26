// Late-game UI smoke test. Only the lab prerequisites are pre-earned.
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
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button", { timeout: 3000 });
  await page.evaluate(() => {
    dispatchEvent(new Event("pagehide"));
    let savedYard = JSON.parse(localStorage.slag1);
    savedYard.head[1] = 2000;
    savedYard.head[2] = 6;
    savedYard.head[42] = 6;
    savedYard.cells = savedYard.cells.filter(
      ([, machineType]) => machineType === 16,
    );
    localStorage.slag1 = JSON.stringify(savedYard);
  });
  // Read the late-game fixture into a fresh page before the old page autosaves.
  let fixture = await page.evaluate(() => localStorage.slag1);
  await page.addInitScript((savedYard) => {
    if (!sessionStorage.loaded) {
      sessionStorage.loaded = 1;
      localStorage.slag1 = savedYard;
    }
  }, fixture);
  await page.reload();
  const click = (selector) =>
    page.locator(selector).first().click({ timeout: 3000 });
  page.setDefaultTimeout(4000);
  const tapTile = (x, y) =>
    page.touchscreen.tap(
      Math.round(195 + x * 48.75),
      Math.round(398 + y * 48.75),
    );
  async function place(machineType, x, y) {
    await click("nav button:nth-child(3)");
    await click('[data-k="' + machineType + '"]');
    await tapTile(x, y);
    await click("#place");
  }
  await place(12, 0, 0);
  await place(4, 1, 0);
  await place(4, 0, 1);
  await tapTile(0, 0);
  assert.equal(await page.locator(".ratios").count(), 0);
  await click("#close");
  await click("#goal");
  await click("#lab");
  await click('[data-tech="4"]');
  await tapTile(0, 0);
  await page.tap('[data-ratio="2"]');
  await page.waitForSelector('[data-ratio="2"][aria-pressed=true]');
  await page.screenshot({ path: "/tmp/meter.png" });
  await click("#close");
  await place(2, -1, 0);
  await click("#speed");
  await page.waitForTimeout(3500);
  await click("#speed");
  const read = () =>
    page.evaluate(() => {
      dispatchEvent(new Event("pagehide"));
      return JSON.parse(localStorage.slag1);
    });
  const savedYard = await read(),
    row = savedYard.cells.find((cellRecord) => cellRecord[1] === 12);
  assert.equal(savedYard.head[59], 6);
  assert.equal(savedYard.head[13], 0);
  const [east, south] = [16, 2048].map(
    (off) =>
      savedYard.cells.find((cellRecord) => cellRecord[0] === row[0] + off)[9],
  );
  console.log({ east, south });
  assert(south > 0 && east === south * 2 + row[11]);
  await page.reload();
  await page.waitForSelector("nav button");
  await tapTile(0, 0);
  await page.waitForSelector('[data-ratio="2"][aria-pressed=true]');
  await click('[data-ratio="5"]');
  await click("#undo");
  assert.equal(
    (await read()).cells.find((cellRecord) => cellRecord[1] === 12)[16],
    2,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
