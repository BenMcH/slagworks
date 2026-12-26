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
  const tap = (selector) =>
    page.locator(selector).first().tap({ timeout: 2000 });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.slag1));
  const lineName = "Sorter strip";
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button", { timeout: 3000 });
  await page.waitForTimeout(500);
  const touchSession = await page.context().newCDPSession(page);
  async function touch(type, ...touchCoordinates) {
    await touchSession.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: touchCoordinates.map(([x, y], id) => ({ x, y, id })),
    });
  }
  async function preview() {
    await touch("touchStart", [50, 422], [340, 422]);
    await touch("touchMove", [130, 422], [260, 422]);
    await touch("touchEnd");
    await page.touchscreen.tap(326, 411);
    await page.waitForSelector("#stamp", { state: "visible" });
  }
  await click("Belt");
  await touch("touchStart", [195, 398]);
  await touch("touchMove", [49, 398]);
  await touch("touchEnd");
  await page.waitForTimeout(300);
  await page.locator("#speed").click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#speed").textContent(), "2×");
  await page.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("pellets"),
    null,
    { timeout: 11000 },
  );
  const before = (await saved()).cells.length;
  await page.touchscreen.tap(195, 398);
  await click("Copy line");
  await preview();
  const title = await page.locator("section h3").innerText();
  assert.equal(title, "Duplicate 13 tiles");
  assert.equal(await page.locator("#stamp").isDisabled(), false);
  await page.screenshot({ path: "/tmp/blueprint-preview.png" });
  await tap("#saveLine");
  await page.waitForSelector("#lineName", { state: "visible" });
  await page.fill("#lineName", lineName);
  await tap("#storeLine");
  await page.waitForFunction(
    () => document.querySelector("#saveLine")?.textContent.trim() === "✓ Saved",
  );
  assert.equal(await page.locator("#saveLine").isDisabled(), true);
  assert.equal((await saved()).cells.length, before);
  await page.reload();
  await page.waitForSelector("nav button", { timeout: 3000 });
  await click("Build");
  await page.waitForSelector("#library", { state: "visible" });
  await tap("#library");
  await page.waitForSelector(".loadLine", { state: "visible" });
  await page.screenshot({ path: "/tmp/blueprint-library.png" });
  const entry = page.locator(".loadLine").filter({ hasText: lineName });
  assert.equal(await entry.count(), 1);
  await entry.tap();
  assert.match(await page.locator("#note").innerText(), /anchor/);
  await preview();
  assert.equal(await page.locator("section h3").innerText(), title);
  assert.equal(await page.locator("#stamp").isDisabled(), false);
  assert.equal(await page.locator("#stamp").innerText(), "Build line");
  assert.equal(await page.locator("#turnLine").isVisible(), true);
  assert.equal((await saved()).cells.length, before);
  await page.screenshot({ path: "/tmp/blueprint-loaded.png" });
  assert.deepEqual(errors, []);
  console.log("Blueprint save, reload, library load and stamp preview passed");
} finally {
  await browser.close();
}
