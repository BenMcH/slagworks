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
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e);
  });
  const click = (s) =>
    p.getByText(s, { exact: true }).first().tap({ timeout: 2000 });
  const tap = (s) => p.locator(s).first().tap({ timeout: 2000 });
  const saved = () => p.evaluate(() => JSON.parse(localStorage.slag1));
  const lineName = "Sorter strip";
  await p.goto("http://127.0.0.1:8068");
  await p.waitForSelector("nav button", { timeout: 3000 });
  await p.waitForTimeout(500);
  const s = await p.context().newCDPSession(p);
  async function touch(type, ...xy) {
    await s.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: xy.map(([x, y], id) => ({ x, y, id })),
    });
  }
  async function preview() {
    await touch("touchStart", [50, 422], [340, 422]);
    await touch("touchMove", [130, 422], [260, 422]);
    await touch("touchEnd");
    await p.touchscreen.tap(326, 411);
    await p.waitForSelector("#stamp", { state: "visible" });
  }
  await click("Belt");
  await touch("touchStart", [195, 398]);
  await touch("touchMove", [49, 398]);
  await touch("touchEnd");
  await p.waitForTimeout(300);
  await p.locator("#speed").click();
  await p.waitForTimeout(250);
  assert.equal(await p.locator("#speed").textContent(), "2×");
  await p.waitForFunction(
    () => document.querySelector("#goal").textContent.includes("pellets"),
    null,
    { timeout: 11000 },
  );
  const before = (await saved()).cells.length;
  await p.touchscreen.tap(195, 398);
  await click("Copy line");
  await preview();
  const title = await p.locator("section h3").innerText();
  assert.equal(title, "Duplicate 13 tiles");
  assert.equal(await p.locator("#stamp").isDisabled(), false);
  await p.screenshot({ path: "/tmp/blueprint-preview.png" });
  await tap("#saveLine");
  await p.waitForSelector("#lineName", { state: "visible" });
  await p.fill("#lineName", lineName);
  await tap("#storeLine");
  await p.waitForFunction(
    () => document.querySelector("#saveLine")?.textContent.trim() === "✓ Saved",
  );
  assert.equal(await p.locator("#saveLine").isDisabled(), true);
  assert.equal((await saved()).cells.length, before);
  await p.reload();
  await p.waitForSelector("nav button", { timeout: 3000 });
  await click("Build");
  await p.waitForSelector("#library", { state: "visible" });
  await tap("#library");
  await p.waitForSelector(".loadLine", { state: "visible" });
  await p.screenshot({ path: "/tmp/blueprint-library.png" });
  const entry = p.locator(".loadLine").filter({ hasText: lineName });
  assert.equal(await entry.count(), 1);
  await entry.tap();
  assert.match(await p.locator("#note").innerText(), /anchor/);
  await preview();
  assert.equal(await p.locator("section h3").innerText(), title);
  assert.equal(await p.locator("#stamp").isDisabled(), false);
  assert.equal(await p.locator("#stamp").innerText(), "Build line");
  assert.equal(await p.locator("#turnLine").isVisible(), true);
  assert.equal((await saved()).cells.length, before);
  await p.screenshot({ path: "/tmp/blueprint-loaded.png" });
  assert.deepEqual(errors, []);
  console.log("Blueprint save, reload, library load and stamp preview passed");
} finally {
  await browser.close();
}
