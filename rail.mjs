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
    savedYard.head[2] = 5;
    savedYard.head[39] = 25;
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
  await click("#goal");
  await click("#lab");
  await click('[data-tech="3"]');
  async function build(machineType, x, y) {
    await click("nav button:nth-child(3)");
    await click('[data-k="' + machineType + '"]');
    await page.touchscreen.tap(
      Math.round(195 + x * 48.75),
      Math.round(398 + y * 48.75),
    );
    if (machineType === 20 || machineType === 21)
      await page.locator("select").selectOption("2", { timeout: 2000 });
    await click("#place");
  }
  await build(2, -2, 0);
  await build(20, -1, 0);
  await build(21, 1, 2);
  await build(4, 2, 2);
  await click("#speed");
  await click("#map");
  await page.waitForFunction(
    () => document.querySelector("#rail")?.innerText.includes("In transit"),
    null,
    { timeout: 8000 },
  );
  await page.screenshot({ path: "/tmp/rail.png" });
  await click("#close");
  await click("#stats");
  await page.waitForFunction(
    () => document.querySelectorAll("#ledger .flow b")[0]?.textContent > 0,
    null,
    { timeout: 6500 },
  );
  await click("#saves");
  const download = page.waitForEvent("download");
  await click("#download");
  let file = await (await download).path();
  await page.locator("input[type=file]").setInputFiles(file);
  await click("#restore");
  await page.waitForFunction(
    () => document.querySelector("#cash")?.textContent.includes("◆"),
    null,
    { timeout: 3000 },
  );
  assert.ok(
    await page.evaluate(() => JSON.parse(localStorage.slag1).head[33] > 0),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Rail research, Line C freight, delivery, backup download and restore passed.",
  );
} finally {
  await browser.close();
}
