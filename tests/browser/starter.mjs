import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const cellOffsetAt = (x, y) => 1024 + ((64 + y) * 128 + 64 + x) * 16;
const tilePoint = (x, y) => [
  Math.round(195 + x * 48.75),
  Math.round(398 + y * 48.75),
];
try {
  async function freshPage() {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error));
    await page.goto("http://127.0.0.1:8068");
    await page.waitForSelector("nav button", { timeout: 3000 });
    await page.waitForFunction(
      () =>
        document
          .querySelector("#goal")
          ?.textContent.includes("Plastic blocked"),
      null,
      { timeout: 3000 },
    );
    assert.match(await page.innerText("#note"), /blue arrow/i);
    return { page, errors };
  }
  async function beltStroke(page, points) {
    await page.tap("nav button:nth-child(2)");
    const session = await page.context().newCDPSession(page);
    const touch = (type, point) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: point ? [{ x: point[0], y: point[1], id: 1 }] : [],
      });
    await touch("touchStart", points[0]);
    for (const point of points.slice(1)) await touch("touchMove", point);
    await touch("touchEnd");
    await session.detach();
  }
  const assertBlockedGuidance = async (page) => {
    assert.match(await page.innerText("#goal"), /Plastic blocked/);
    assert.match(await page.innerText("#note"), /blue arrow/i);
  };
  async function assertGuidanceHeld(page) {
    for (let check = 0; check < 4; check++) {
      await page.waitForTimeout(200);
      await assertBlockedGuidance(page);
    }
  }
  const assertGuidanceCleared = async (page) => {
    assert.doesNotMatch(await page.innerText("#goal"), /Plastic blocked/);
    assert.doesNotMatch(await page.innerText("#note"), /blue arrow/i);
  };
  const savedCells = (page) =>
    page.evaluate(() => JSON.parse(localStorage.slag1).cells);

  // A single belt from the blue outlet is incomplete and must not dismiss it.
  {
    const { page, errors } = await freshPage();
    await beltStroke(page, [tilePoint(0, 0), tilePoint(-1, 0)]);
    const cells = await savedCells(page);
    assert.ok(
      cells.some(
        ([cellOffset, machineType, direction]) =>
          cellOffset === cellOffsetAt(-1, 0) &&
          machineType === 1 &&
          direction === 2,
      ),
    );
    await assertGuidanceHeld(page);
    assert.deepEqual(errors, []);
    await page.close();
  }

  // A belt route that runs into a dead end must keep the outlet guidance.
  {
    const { page, errors } = await freshPage();
    await beltStroke(page, [tilePoint(-2, 1), tilePoint(-2, 0)]);
    await beltStroke(page, [tilePoint(0, 0), tilePoint(-1, 0)]);
    const cells = await savedCells(page);
    assert.ok(
      cells.some(
        ([cellOffset, machineType, direction]) =>
          cellOffset === cellOffsetAt(-2, 0) &&
          machineType === 1 &&
          direction === 3,
      ),
    );
    await assertGuidanceHeld(page);
    assert.deepEqual(errors, []);
    await page.close();
  }

  // Belts facing back toward the sorter are the wrong direction.
  {
    const { page, errors } = await freshPage();
    await beltStroke(page, [tilePoint(-2, 0), tilePoint(-1, 0)]);
    const cells = await savedCells(page);
    assert.ok(
      cells.some(
        ([cellOffset, machineType, direction]) =>
          cellOffset === cellOffsetAt(-1, 0) &&
          machineType === 1 &&
          direction === 0,
      ),
    );
    await assertGuidanceHeld(page);
    assert.deepEqual(errors, []);
    await page.close();
  }

  // Completing the route clears the guidance, and shipping plastic keeps it
  // dismissed even after the route is later removed.
  {
    const { page, errors } = await freshPage();
    await beltStroke(page, [tilePoint(0, 0), tilePoint(-3, 0)]);
    await assertGuidanceCleared(page);
    const cells = await savedCells(page);
    for (let x = -2; x <= -1; x++)
      assert.ok(
        cells.some(
          ([cellOffset, machineType, direction]) =>
            cellOffset === cellOffsetAt(x, 0) &&
            machineType === 1 &&
            direction === 2,
        ),
      );
    await page.waitForFunction(
      () => {
        window.dispatchEvent(new Event("pagehide"));
        return JSON.parse(localStorage.slag1).head[35] > 0;
      },
      null,
      { timeout: 6000, polling: 200 },
    );
    await page.tap("nav button:nth-child(5)");
    await page.touchscreen.tap(...tilePoint(-1, 0));
    await page.waitForTimeout(1800);
    await assertGuidanceCleared(page);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Starter plastic guidance survives partial routes and clears");
} finally {
  await browser.close();
}
