// Mobile idle-cost test: pause via #speed taps, verify requestAnimationFrame
// stops while paused and idle, panning still redraws, and resume restarts it.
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
  // Count callbacks actually invoked by the page's animation loop.
  await page.addInitScript(() => {
    const native = window.requestAnimationFrame.bind(window);
    const stat = (window.__raf = { calls: 0, fires: 0 });
    window.requestAnimationFrame = (callback) => {
      stat.calls++;
      return native((now) => {
        stat.fires++;
        callback(now);
      });
    };
  });
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button", { timeout: 3000 });
  const stat = () => page.evaluate(() => ({ ...window.__raf }));
  const reset = () =>
    page.evaluate(() => {
      window.__raf.calls = 0;
      window.__raf.fires = 0;
    });
  const measure = async (durationMs) => {
    await reset();
    await page.waitForTimeout(durationMs);
    return stat();
  };
  // Hash the visible canvas so redraws can be compared without screenshots.
  const digest = () =>
    page.evaluate(() => {
      const canvas = document.querySelector("#yard");
      const pixels = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height).data;
      let checksum = 2166136261;
      for (let pixelOffset = 0; pixelOffset < pixels.length; pixelOffset += 4)
        checksum = Math.imul(
          checksum ^
            (pixels[pixelOffset] +
              pixels[pixelOffset + 1] * 3 +
              pixels[pixelOffset + 2] * 7),
          16777619,
        );
      return checksum >>> 0;
    });
  // The loop is live at 1×.
  const live = await measure(400);
  assert.ok(live.fires >= 5, `expected live animation, got ${live.fires}`);
  // Tap once for 2×, again to pause (▶).
  const speed = page.locator("#speed");
  await speed.tap();
  assert.equal(await speed.textContent(), "2×");
  await speed.tap();
  assert.equal(await speed.textContent(), "▶");
  await page.waitForTimeout(800); // let the pause render settle
  const idle = await measure(1000);
  console.log("paused idle rAF:", idle);
  assert.ok(idle.fires < 3, `paused idle ran ${idle.fires} callbacks in 1s`);
  assert.ok(idle.calls < 3, `paused idle scheduled ${idle.calls} in 1s`);
  // A single-finger drag pans the yard even though the loop is stopped.
  const before = await digest();
  const session = await page.context().newCDPSession(page);
  const touch = (type, touchPoint) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: touchPoint
        ? [{ x: touchPoint[0], y: touchPoint[1], id: 1 }]
        : [],
    });
  await touch("touchStart", [280, 520]);
  for (const touchPoint of [
    [245, 512],
    [210, 504],
    [175, 496],
    [140, 488],
    [105, 480],
  ]) {
    await touch("touchMove", touchPoint);
    await page.waitForTimeout(30);
  }
  await touch("touchEnd");
  await page.waitForTimeout(300);
  const panned = await digest();
  assert.notEqual(panned, before, "pan while paused did not redraw the canvas");
  await page.waitForTimeout(500); // settle the on-demand redraw
  const afterPan = await measure(1000);
  console.log("paused idle rAF after pan:", afterPan);
  assert.ok(
    afterPan.fires < 3,
    `paused idle after pan ran ${afterPan.fires} callbacks in 1s`,
  );
  assert.equal(
    await digest(),
    panned,
    "paused canvas kept changing while idle",
  );
  // Resume: 1× again, callbacks and animation return.
  await speed.tap();
  assert.equal(await speed.textContent(), "1×");
  await reset();
  const resumedStart = await digest();
  await page.waitForTimeout(600);
  const resumed = await stat();
  console.log("resumed rAF:", resumed);
  assert.ok(
    resumed.fires >= 10,
    `resumed loop ran only ${resumed.fires} callbacks in 600ms`,
  );
  assert.notEqual(
    await digest(),
    resumedStart,
    "resumed animation did not update the canvas",
  );
  await page.tap("#stats");
  await page.tap("#saver");
  await page.reload();
  await page.tap("#stats");
  assert.equal(await page.getAttribute("#saver", "aria-pressed"), "true");
  await page.screenshot({ path: "/tmp/saver8.png" });
  await page.tap("#close");
  // Simulate the document visibility events independently of browser throttling.
  const visibility = (hidden) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: hidden,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      return JSON.parse(localStorage.slag1).head[0];
    }, hidden);
  const tick = await visibility(true);
  assert.equal((await measure(500)).fires, 0);
  await visibility(false);
  await page.waitForTimeout(1100);
  const advanced = (await visibility(true)) - tick;
  assert(
    advanced >= 9 && advanced <= 12,
    "unexpected ticks after resuming: " + advanced,
  );
  await visibility(false);
  assert.deepEqual(errors, []);
  console.log(
    "Idle rAF stops while paused, pan redraws, resume restarts animations",
  );
} finally {
  await browser.close();
}
