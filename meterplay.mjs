// Late-game UI smoke test. Only the lab prerequisites are pre-earned.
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
  p.on("pageerror", (e) => errors.push(e));
  await p.goto("http://127.0.0.1:8068");
  await p.waitForSelector("nav button", { timeout: 3000 });
  await p.evaluate(() => {
    dispatchEvent(new Event("pagehide"));
    let s = JSON.parse(localStorage.slag1);
    s.head[1] = 2000;
    s.head[2] = 6;
    s.head[42] = 6;
    s.cells = s.cells.filter(([, k]) => k === 16);
    localStorage.slag1 = JSON.stringify(s);
  });
  // Read the late-game fixture into a fresh page before the old page autosaves.
  let fixture = await p.evaluate(() => localStorage.slag1);
  await p.addInitScript((s) => {
    if (!sessionStorage.loaded) {
      sessionStorage.loaded = 1;
      localStorage.slag1 = s;
    }
  }, fixture);
  await p.reload();
  const click = (s) => p.locator(s).first().click({ timeout: 3000 });
  p.setDefaultTimeout(4000);
  const at = (x, y) =>
    p.touchscreen.tap(Math.round(195 + x * 48.75), Math.round(398 + y * 48.75));
  async function place(k, x, y) {
    await click("nav button:nth-child(3)");
    await click('[data-k="' + k + '"]');
    await at(x, y);
    await click("#place");
  }
  await place(12, 0, 0);
  await place(4, 1, 0);
  await place(4, 0, 1);
  await at(0, 0);
  assert.equal(await p.locator(".ratios").count(), 0);
  await click("#close");
  await click("#goal");
  await click("#lab");
  await click('[data-tech="4"]');
  await at(0, 0);
  await p.tap('[data-ratio="2"]');
  await p.waitForSelector('[data-ratio="2"][aria-pressed=true]');
  await p.screenshot({ path: "/tmp/meter.png" });
  await click("#close");
  await place(2, -1, 0);
  await click("#speed");
  await p.waitForTimeout(3500);
  await click("#speed");
  const read = () =>
    p.evaluate(() => {
      dispatchEvent(new Event("pagehide"));
      return JSON.parse(localStorage.slag1);
    });
  const s = await read(),
    row = s.cells.find((c) => c[1] === 12);
  assert.equal(s.head[59], 6);
  assert.equal(s.head[13], 0);
  const [east, south] = [16, 2048].map(
    (off) => s.cells.find((c) => c[0] === row[0] + off)[9],
  );
  console.log({ east, south });
  assert(south > 0 && east === south * 2 + row[11]);
  await p.reload();
  await p.waitForSelector("nav button");
  await at(0, 0);
  await p.waitForSelector('[data-ratio="2"][aria-pressed=true]');
  await click('[data-ratio="5"]');
  await click("#undo");
  assert.equal((await read()).cells.find((c) => c[1] === 12)[16], 2);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
