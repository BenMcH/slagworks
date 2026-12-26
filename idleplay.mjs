// Mobile idle-cost test: pause via #speed taps, verify requestAnimationFrame
// stops while paused and idle, panning still redraws, and resume restarts it.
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
  // Count callbacks actually invoked by the page's animation loop.
  await p.addInitScript(() => {
    const native = window.requestAnimationFrame.bind(window);
    const stat = (window.__raf = { calls: 0, fires: 0 });
    window.requestAnimationFrame = (cb) => {
      stat.calls++;
      return native((now) => {
        stat.fires++;
        cb(now);
      });
    };
  });
  await p.goto("http://127.0.0.1:8068");
  await p.waitForSelector("nav button", { timeout: 3000 });
  const stat = () => p.evaluate(() => ({ ...window.__raf }));
  const reset = () =>
    p.evaluate(() => {
      window.__raf.calls = 0;
      window.__raf.fires = 0;
    });
  const measure = async (ms) => {
    await reset();
    await p.waitForTimeout(ms);
    return stat();
  };
  // Hash the visible canvas so redraws can be compared without screenshots.
  const digest = () =>
    p.evaluate(() => {
      const cv = document.querySelector("#yard");
      const d = cv
        .getContext("2d")
        .getImageData(0, 0, cv.width, cv.height).data;
      let h = 2166136261;
      for (let i = 0; i < d.length; i += 4)
        h = Math.imul(h ^ (d[i] + d[i + 1] * 3 + d[i + 2] * 7), 16777619);
      return h >>> 0;
    });
  // The loop is live at 1×.
  const live = await measure(400);
  assert.ok(live.fires >= 5, `expected live animation, got ${live.fires}`);
  // Tap once for 2×, again to pause (▶).
  const speed = p.locator("#speed");
  await speed.tap();
  assert.equal(await speed.textContent(), "2×");
  await speed.tap();
  assert.equal(await speed.textContent(), "▶");
  await p.waitForTimeout(800); // let the pause render settle
  const idle = await measure(1000);
  console.log("paused idle rAF:", idle);
  assert.ok(idle.fires < 3, `paused idle ran ${idle.fires} callbacks in 1s`);
  assert.ok(idle.calls < 3, `paused idle scheduled ${idle.calls} in 1s`);
  // A single-finger drag pans the yard even though the loop is stopped.
  const before = await digest();
  const session = await p.context().newCDPSession(p);
  const touch = (type, pt) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pt ? [{ x: pt[0], y: pt[1], id: 1 }] : [],
    });
  await touch("touchStart", [280, 520]);
  for (const pt of [
    [245, 512],
    [210, 504],
    [175, 496],
    [140, 488],
    [105, 480],
  ]) {
    await touch("touchMove", pt);
    await p.waitForTimeout(30);
  }
  await touch("touchEnd");
  await p.waitForTimeout(300);
  const panned = await digest();
  assert.notEqual(panned, before, "pan while paused did not redraw the canvas");
  await p.waitForTimeout(500); // settle the on-demand redraw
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
  await p.waitForTimeout(600);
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
  await p.tap("#stats");
  await p.tap("#saver");
  await p.reload();
  await p.tap("#stats");
  assert.equal(await p.getAttribute("#saver", "aria-pressed"), "true");
  await p.screenshot({ path: "/tmp/saver8.png" });
  await p.tap("#close");
  // Simulate the document visibility events independently of browser throttling.
  const visibility = (hidden) =>
    p.evaluate((hidden) => {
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
  await p.waitForTimeout(1100);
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
