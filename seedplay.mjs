import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  await p.goto("http://127.0.0.1:8068");
  async function open(seed) {
    await p.locator("#goal").click();
    await p.locator("#runs").click();
    if (seed) {
      await p.fill("#seed", String(seed));
      await p.click("#openSeed");
    } else await p.click("#random");
    await p.waitForFunction(
      (old) =>
        location.hash.startsWith("#seed-") &&
        document
          .querySelector("#note")
          ?.innerText.includes("Seed " + location.hash.slice(6) + " ·") &&
        location.hash !== old,
      seed ? "#seed-0" : "#seed-317",
    );
  }
  await open(317);
  await p.screenshot({ path: "/tmp/map317.png" });
  async function build(k, x, y) {
    await p.click("nav button:nth-child(3)");
    await p.click('[data-k="' + k + '"]');
    await p.touchscreen.tap(
      Math.round(195 + x * 48.75),
      Math.round(398 + y * 48.75),
    );
    await p.click("#place");
  }
  await p.click("#speed");
  await build(3, 0, -1);
  await build(5, 1, -1);
  await build(4, 2, -1);
  await build(4, 0, 0);
  await p.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("pellets"),
    null,
    { timeout: 11000 },
  );
  const cells = () =>
    p.evaluate(() => JSON.parse(localStorage.slagSeed317).cells);
  let first = await cells();
  assert.equal(first.length, 9);
  await open();
  await p.waitForSelector("nav button");
  await p.screenshot({ path: "/tmp/maprandom.png" });
  await open(317);
  assert.deepEqual(
    (await cells()).map((r) => r.slice(0, 3)),
    first.map((r) => r.slice(0, 3)),
  );
  await p.click("#goal");
  await p.click("#runs");
  await p.click('[data-id="0"]');
  await p.waitForFunction(() =>
    document.querySelector("#note")?.innerText.includes("blue arrow"),
  );
  assert.deepEqual(errors, []);
  console.log("Seed switching, placement and resume passed");
} finally {
  await b.close();
}
