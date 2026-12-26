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
  let errors = [];
  page.on("pageerror", (error) => errors.push(error));
  const tap = (selector) => page.locator(selector).first().tap();
  await page.goto("http://127.0.0.1:8068/#seed-317");
  async function slot(action, name) {
    await tap("#slotMenu");
    await tap("#" + action);
    await page.fill("#slotName", name);
    if (action === "rename") await tap("#commitSlot");
    else await Promise.all([page.waitForEvent("load"), tap("#commitSlot")]);
    await page.waitForSelector("nav button");
  }
  await slot("rename", "Foundry");
  await tap("#close");
  await tap("nav button:nth-child(3)");
  await tap('[data-k="3"]');
  await page.touchscreen.tap(195, 398);
  await tap("#place");
  await slot("branch", "Test line");
  let id = page.url().split("~")[1];
  assert.ok(id);
  await tap("nav button:nth-child(5)");
  await page.touchscreen.tap(195, 398);
  await slot("fresh", "Clean slate");
  await tap("#slotMenu");
  assert.equal(await page.locator(".slotCard").count(), 3);
  await page.screenshot({ path: "/tmp/slots.png" });
  await Promise.all([
    page.waitForEvent("load"),
    page.getByText("Foundry", { exact: true }).tap(),
  ]);
  await page.waitForSelector("nav button");
  let states = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((storageKey) => /^slagSeed317(~\d+)?$/.test(storageKey))
      .map((storageKey) => JSON.parse(localStorage[storageKey]))
      .map((savedYard) => [savedYard.name, savedYard.cells.length]),
  );
  assert.deepEqual(Object.fromEntries(states), {
    Foundry: 6,
    "Test line": 5,
    "Clean slate": 5,
  });
  await tap("#slotMenu");
  await tap('[aria-label="Delete Clean slate"]');
  await tap("#confirmDelete");
  assert.equal(await page.locator(".slotCard").count(), 2);
  await page.setViewportSize({ width: 320, height: 640 });
  await tap("#slotMenu");
  await tap("#fresh");
  assert.equal(await page.isVisible("#seed"), false);
  await page.selectOption("#difficulty", { label: "Industrial" });
  await tap("#advanced summary");
  assert.equal(await page.inputValue("#seed"), "317");
  await page.fill("#seed", "4294967296");
  await tap("#commitSlot");
  assert.match(await page.innerText("#explain"), /Enter a seed/);
  await page.fill("#seed", "983");
  await Promise.all([page.waitForEvent("load"), tap("#commitSlot")]);
  await page.waitForSelector("nav button");
  assert.match(page.url(), /#seed-983~/);
  assert.match(await page.innerText("#note"), /Industrial/);
  await tap("#slotMenu");
  await tap("#fresh");
  assert.equal(await page.inputValue("#difficulty"), "2");
  await tap("#advanced summary");
  await page.fill("#seed", "");
  await Promise.all([page.waitForEvent("load"), tap("#commitSlot")]);
  await page.waitForSelector("nav button");
  assert.match(page.url(), /#seed-[1-9]\d*~/);
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.slagSeed317).name),
    "Foundry",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Slot isolation, copy, rename, fresh start, resume and selective deletion passed",
  );
} finally {
  await browser.close();
}
