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
  for (const level of [2, 3, 1]) {
    await p.click("#goal");
    await p.click("#runs");
    await p.selectOption("#difficulty", String(level));
    await p.fill("#seed", "317");
    await p.click("#openSeed");
    const name = ["", "relaxed", "industrial", "survival"][level];
    await p.waitForURL("**/#seed-317~" + name);
    await p.waitForFunction(
      (n) =>
        document.querySelector("#note").textContent.toLowerCase().includes(n),
      name,
    );
    await p.screenshot({ path: "/tmp/" + name + ".png" });
    await p.click("nav button:nth-child(3)");
    assert.equal(await p.locator('[data-k="4"]').count(), level === 1 ? 1 : 0);
    await p.click('[data-k="3"]');
    await p.touchscreen.tap(195, 349);
    await p.click("#place");
    if (level === 2) {
      await p.click("#speed");
      for (const [k, y] of [
        [5, 349],
        [19, 398],
      ]) {
        await p.click("nav button:nth-child(3)");
        await p.click('[data-k="' + k + '"]');
        await p.touchscreen.tap(244, y);
        await p.click("#place");
      }
      const cdp = await p.context().newCDPSession(p);
      for (const points of [
        [
          [0, -1],
          [0, 0],
          [-3, 0],
          [-3, -3],
        ],
        [
          [1, -1],
          [3, -1],
          [3, 3],
        ],
        [
          [1, 0],
          [3, 0],
        ],
      ]) {
        if (
          !(await p
            .locator("nav button:nth-child(2)")
            .evaluate((b) => b.classList.contains("active")))
        )
          await p.click("nav button:nth-child(2)");
        for (const [n, [x, y]] of points.entries())
          await cdp.send("Input.dispatchTouchEvent", {
            type: n ? "touchMove" : "touchStart",
            touchPoints: [
              {
                x: Math.round(195 + x * 48.75),
                y: Math.round(398 + y * 48.75),
              },
            ],
          });
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      }
      await p.screenshot({ path: "/tmp/line.png" });
      await p.waitForFunction(
        () => document.querySelector("#goal").textContent.includes("pellets"),
        null,
        { timeout: 14000 },
      );
    }
    if (level === 2) {
      await p.click("nav button:nth-child(3)");
      await p.click('[data-k="6"]');
      await p.touchscreen.tap(146, 398);
      await p.click("#place");
      await p.screenshot({ path: "/tmp/shift.png" });
      await p.waitForFunction(
        () =>
          document.querySelector("#goal").textContent.includes("wire coils"),
        null,
        { timeout: 52000 },
      );
      await p.click("#map");
      await p.getByText("East rail bridge", { exact: false }).first().click();
      assert.ok(await p.isDisabled("#bridge"));
      await p.click("#close");
    }
    await p.reload();
    await p.waitForSelector("nav button");
    const s = await p.evaluate(
      (n) => JSON.parse(localStorage["slagSeed317~" + n]),
      name,
    );
    assert.equal(s.rules[0], level);
    assert.ok(s.cells.some((c) => c[1] === 3));
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
