import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error);
    console.error(error);
  });
  await page.goto("http://127.0.0.1:8068");
  const click = (selector) =>
    page.locator(selector).first().click({ timeout: 3000 });
  await page.waitForSelector("nav button", { timeout: 3000 });
  const session = await page.context().newCDPSession(page);
  for (let [type, touchPoints] of [
    ["touchStart", [{ x: 161, y: 348 }]],
    ["touchMove", [{ x: 45, y: 348 }]],
    ["touchEnd", []],
  ])
    await session.send("Input.dispatchTouchEvent", { type, touchPoints });
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.slag1).cells.length),
    17,
  );
  await click("#goal");
  await click("#yards");
  await page.screenshot({ path: "/tmp/challenges.png" });
  await click('[data-yard="1"]');
  await page.waitForFunction(
    () => document.querySelector("#goal")?.textContent.includes("Tin can"),
    null,
    { timeout: 4000 },
  );
  await click("nav button:nth-child(3)");
  await click('[data-k="2"]');
  await page.touchscreen.tap(180, 348);
  await click("#place");
  await page.screenshot({ path: "/tmp/trial.png" });
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.slagTrial1).head[1]),
    110,
  );
  await click("#map");
  await click("#mainyard");
  await page.waitForFunction(
    () => document.querySelector("#goal")?.textContent.includes("plates"),
    null,
    { timeout: 3000 },
  );
  await click("#speed");
  await page.waitForFunction(
    () => document.querySelector("#goal")?.textContent.includes("pellets"),
    null,
    { timeout: 9000 },
  );
  await page.waitForTimeout(3800);
  await click("#goal");
  await click("#lab");
  await page.screenshot({ path: "/tmp/lab.png" });
  await click('[data-tech="0"]');
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.slag1).head[9]),
    8,
  );
  await click("nav button:nth-child(3)");
  await click('[data-k="17"]');
  await page.touchscreen.tap(135, 348);
  await click("#place");
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.slag1).cells.filter(
          ([, machineType]) => machineType === 17,
        ).length,
    ),
    1,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Outlet routing, isolated saves, optional research and overflow placement passed.",
  );
} finally {
  await browser.close();
}
