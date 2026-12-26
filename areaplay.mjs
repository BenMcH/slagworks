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
    s.head[2] = 1;
    s.head[36] = 25;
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
  p.setDefaultTimeout(3000);
  await click("nav button:nth-child(3)");
  assert.equal(
    await p.locator("[data-k]").first().getAttribute("data-k"),
    "12",
  );
  await p.screenshot({ path: "/tmp/shop.png" });
  await click("#area");
  const cdp = await p.context().newCDPSession(p);
  for (const [type, y] of [
    ["touchStart", 251],
    ["touchMove", 349],
    ["touchEnd", 0],
  ])
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: y ? [{ x: 195, y }] : [],
    });
  await p.waitForSelector("#quickSave");
  await p.screenshot({ path: "/tmp/area.png" });
  assert.match(await p.innerText("#note"), /^3 tiles/);
  await click("#quickSave");
  await click("#storeLine");
  await p.touchscreen.tap(98, 251);
  assert.equal(await p.innerText("section h3"), "Duplicate 3 tiles");
  const count = () =>
    p.evaluate(() => {
      dispatchEvent(new Event("pagehide"));
      return JSON.parse(localStorage.slag1).cells.length;
    });
  const before = await count();
  await click("#stamp");
  assert.equal(await count(), before + 3);
  await click("#undo");
  assert.equal(await count(), before);
  await click("nav button:nth-child(2)");
  for (const [type, x] of [
    ["touchStart", 98],
    ["touchMove", 195],
    ["touchEnd", 0],
  ])
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 300 }] : [],
    });
  assert.equal(await count(), before + 2);
  const cells = await p.evaluate(() => JSON.parse(localStorage.slag1).cells);
  const junction = 1024 + (62 * 128 + 64) * 16;
  assert.deepEqual(cells.find(([i]) => i === junction).slice(1, 3), [1, 1]);
  assert.deepEqual(
    cells.find(([i]) => i === junction - 16).slice(1, 3),
    [1, 0],
  );
  assert.deepEqual(errors, []);
  console.log("Workshop, area selection, direct save, paste and undo passed");
} finally {
  await browser.close();
}
