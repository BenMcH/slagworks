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
    s.head[2] = 5;
    s.head[39] = 25;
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
  await click("#goal");
  await click("#lab");
  await click('[data-tech="3"]');
  async function build(k, x, y) {
    await click("nav button:nth-child(3)");
    await click('[data-k="' + k + '"]');
    await p.touchscreen.tap(
      Math.round(195 + x * 48.75),
      Math.round(398 + y * 48.75),
    );
    if (k === 20 || k === 21)
      await p.locator("select").selectOption("2", { timeout: 2000 });
    await click("#place");
  }
  await build(2, -2, 0);
  await build(20, -1, 0);
  await build(21, 1, 2);
  await build(4, 2, 2);
  await click("#speed");
  await click("#map");
  await p.waitForFunction(
    () => document.querySelector("#rail")?.innerText.includes("In transit"),
    null,
    { timeout: 8000 },
  );
  await p.screenshot({ path: "/tmp/rail.png" });
  await click("#close");
  await click("#stats");
  await p.waitForFunction(
    () => document.querySelectorAll("#ledger .flow b")[0]?.textContent > 0,
    null,
    { timeout: 6500 },
  );
  await click("#saves");
  const download = p.waitForEvent("download");
  await click("#download");
  let file = await (await download).path();
  await p.locator("input[type=file]").setInputFiles(file);
  await click("#restore");
  await p.waitForFunction(
    () => document.querySelector("#cash")?.textContent.includes("◆"),
    null,
    { timeout: 3000 },
  );
  assert.ok(
    await p.evaluate(() => JSON.parse(localStorage.slag1).head[33] > 0),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Rail research, Line C freight, delivery, backup download and restore passed.",
  );
} finally {
  await browser.close();
}
