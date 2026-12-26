import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(4000);
  let errors = [];
  p.on("pageerror", (e) => errors.push(e));
  const tap = (s) => p.locator(s).first().tap();
  await p.goto("http://127.0.0.1:8068/#seed-317");
  async function slot(action, name) {
    await tap("#slotMenu");
    await tap("#" + action);
    await p.fill("#slotName", name);
    if (action === "rename") await tap("#commitSlot");
    else await Promise.all([p.waitForEvent("load"), tap("#commitSlot")]);
    await p.waitForSelector("nav button");
  }
  await slot("rename", "Foundry");
  await tap("#close");
  await tap("nav button:nth-child(3)");
  await tap('[data-k="3"]');
  await p.touchscreen.tap(195, 398);
  await tap("#place");
  await slot("branch", "Test line");
  let id = p.url().split("~")[1];
  assert.ok(id);
  await tap("nav button:nth-child(5)");
  await p.touchscreen.tap(195, 398);
  await slot("fresh", "Clean slate");
  await tap("#slotMenu");
  assert.equal(await p.locator(".slotCard").count(), 3);
  await p.screenshot({ path: "/tmp/slots.png" });
  await Promise.all([
    p.waitForEvent("load"),
    p.getByText("Foundry", { exact: true }).tap(),
  ]);
  await p.waitForSelector("nav button");
  let states = await p.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => /^slagSeed317(~\d+)?$/.test(k))
      .map((k) => JSON.parse(localStorage[k]))
      .map((s) => [s.name, s.cells.length]),
  );
  assert.deepEqual(Object.fromEntries(states), {
    Foundry: 6,
    "Test line": 5,
    "Clean slate": 5,
  });
  await tap("#slotMenu");
  await tap('[aria-label="Delete Clean slate"]');
  await tap("#confirmDelete");
  assert.equal(await p.locator(".slotCard").count(), 2);
  await p.setViewportSize({ width: 320, height: 640 });
  await tap("#slotMenu");
  await tap("#fresh");
  assert.equal(await p.isVisible("#seed"), false);
  await p.selectOption("#difficulty", { label: "Industrial" });
  await tap("#advanced summary");
  assert.equal(await p.inputValue("#seed"), "317");
  await p.fill("#seed", "4294967296");
  await tap("#commitSlot");
  assert.match(await p.innerText("#explain"), /Enter a seed/);
  await p.fill("#seed", "983");
  await Promise.all([p.waitForEvent("load"), tap("#commitSlot")]);
  await p.waitForSelector("nav button");
  assert.match(p.url(), /#seed-983~/);
  assert.match(await p.innerText("#note"), /Industrial/);
  await tap("#slotMenu");
  await tap("#fresh");
  assert.equal(await p.inputValue("#difficulty"), "2");
  await tap("#advanced summary");
  await p.fill("#seed", "");
  await Promise.all([p.waitForEvent("load"), tap("#commitSlot")]);
  await p.waitForSelector("nav button");
  assert.match(p.url(), /#seed-[1-9]\d*~/);
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage.slagSeed317).name),
    "Foundry",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Slot isolation, copy, rename, fresh start, resume and selective deletion passed",
  );
} finally {
  await b.close();
}
