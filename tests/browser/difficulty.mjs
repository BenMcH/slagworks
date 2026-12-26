import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://127.0.0.1:8068");
  for (const level of [2, 3, 1]) {
    await page.click("#goal");
    await page.click("#runs");
    await page.selectOption("#difficulty", String(level));
    await page.fill("#seed", "317");
    await page.click("#openSeed");
    const name = ["", "relaxed", "industrial", "survival"][level];
    await page.waitForURL("**/#seed-317~" + name);
    await page.waitForFunction(
      (levelName) =>
        document
          .querySelector("#note")
          .textContent.toLowerCase()
          .includes(levelName),
      name,
    );
    await page.screenshot({ path: "/tmp/" + name + ".png" });
    await page.click("nav button:nth-child(3)");
    assert.equal(
      await page.locator('[data-k="4"]').count(),
      level === 1 ? 1 : 0,
    );
    await page.click('[data-k="3"]');
    await page.touchscreen.tap(195, 349);
    await page.click("#place");
    if (level === 2) {
      await page.click("#speed");
      for (const [machineType, y] of [
        [5, 349],
        [19, 398],
      ]) {
        await page.click("nav button:nth-child(3)");
        await page.click('[data-k="' + machineType + '"]');
        await page.touchscreen.tap(244, y);
        await page.click("#place");
      }
      const cdp = await page.context().newCDPSession(page);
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
          !(await page
            .locator("nav button:nth-child(2)")
            .evaluate((beltButton) => beltButton.classList.contains("active")))
        )
          await page.click("nav button:nth-child(2)");
        for (const [pointIndex, [x, y]] of points.entries())
          await cdp.send("Input.dispatchTouchEvent", {
            type: pointIndex ? "touchMove" : "touchStart",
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
      await page.screenshot({ path: "/tmp/line.png" });
      await page.waitForFunction(
        () => document.querySelector("#goal").textContent.includes("pellets"),
        null,
        { timeout: 14000 },
      );
    }
    if (level === 2) {
      await page.click("nav button:nth-child(3)");
      await page.click('[data-k="6"]');
      await page.touchscreen.tap(146, 398);
      await page.click("#place");
      await page.screenshot({ path: "/tmp/shift.png" });
      await page.waitForFunction(
        () =>
          document.querySelector("#goal").textContent.includes("wire coils"),
        null,
        { timeout: 52000 },
      );
      await page.click("#map");
      await page
        .getByText("East rail bridge", { exact: false })
        .first()
        .click();
      assert.ok(await page.isDisabled("#bridge"));
      await page.click("#close");
    }
    await page.reload();
    await page.waitForSelector("nav button");
    const savedYard = await page.evaluate(
      (levelName) => JSON.parse(localStorage["slagSeed317~" + levelName]),
      name,
    );
    assert.equal(savedYard.rules[0], level);
    assert.ok(savedYard.cells.some((cellRecord) => cellRecord[1] === 3));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
