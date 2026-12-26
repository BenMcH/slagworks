import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(3500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  await p.goto("http://127.0.0.1:8068/#seed-317");
  await p.click("#speed");
  await p.click("#speed");
  await p.tap("#map");
  await p.click("#scout");
  await p.screenshot({ path: "/tmp/scout317.png" });
  await p.locator("#sites button").filter({ hasText: "6, -3" }).first().tap();
  assert.match(await p.innerText("#state"), /rich units/);
  await p.click("#close");
  await p.click("nav button:nth-child(3)");
  await p.click('[data-k="3"]');
  const machine = () => p.touchscreen.tap(152, 422);
  await machine();
  assert.match(await p.innerText("#state"), /No power/);
  await p.click("#place");
  await machine();
  await p.click("#wind");
  await p.screenshot({ path: "/tmp/wind317.png" });
  await p.click("#place");
  await machine();
  assert.match(await p.innerText("#state"), /Powered/);
  assert.equal(await p.isVisible("#wind"), false);
  await p.click("#undo");
  await machine();
  assert.match(await p.innerText("#state"), /No power/);
  // Resume an older low-reserve yard, then claim the second heap.
  await p.addInitScript(() => {
    const yard = JSON.parse(localStorage.slagSeed317);
    yard.reserves[0] = 60;
    localStorage.slagSeed317 = JSON.stringify(yard);
  });
  await p.reload();
  await p.tap("#prospect");
  await p.locator("#sites button").first().tap();
  await p.click("#place");
  await p.waitForSelector("#note", { state: "visible" });
  assert.equal(await p.isVisible("#prospect"), false);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
