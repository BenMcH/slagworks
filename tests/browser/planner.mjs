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
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button", { timeout: 3000 });
  await page.waitForTimeout(500);
  await page.locator("#stats").tap({ timeout: 2000 });
  await page.locator("#planner").tap({ timeout: 2000 });
  await page.waitForSelector("#planRows", { state: "visible" });
  const rows = () => page.locator("#planRows").innerText();
  const initial = await rows();
  await page.screenshot({ path: "/tmp/planrows.png" });
  assert.match(initial, /Plastic blocked/);
  for (const part of ["Plate", "Metal", "Scrap"])
    assert.ok(initial.includes(part), `planner rows should include ${part}`);
  await page.locator("#planItem").selectOption("8");
  await page.waitForFunction(
    () => {
      const text = document.querySelector("#planRows")?.innerText || "";
      return text.includes("Servo") && text.includes("Circuit");
    },
    null,
    { timeout: 2000 },
  );
  assert.equal(await page.locator("#planItem").inputValue(), "8");
  assert.match(await page.innerText("#surplus"), /30 spare Plastic/);
  await page.selectOption("#planRate", "20");
  assert.match(await page.innerText("#surplus"), /60 spare Plastic/);
  await page.selectOption("#planRate", "10");
  await page.locator("#planItem").selectOption("4");
  assert.equal(await page.locator("#planItem").inputValue(), "4");
  await page.locator("#planRows button[data-item='2']").first().tap();
  await page.waitForFunction(
    () => document.querySelector("section h3")?.textContent.trim() === "Sorter",
    null,
    { timeout: 2000 },
  );
  assert.equal(
    (await page.locator("section h3").first().innerText()).trim(),
    "Sorter",
  );
  await page.screenshot({ path: "/tmp/planner.png" });
  await page.getByText("‹ Plate plan").tap();
  await page.tap("#close");
  await page.tap("#home");
  await page.getByText("Belt", { exact: true }).tap();
  const session = await page.context().newCDPSession(page);
  for (const [type, x] of [
    ["touchStart", 195],
    ["touchMove", 49],
    ["touchEnd", 0],
  ])
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 398, id: 1 }] : [],
    });
  await page.waitForTimeout(350);
  await page.click("#stats");
  await page.click("#planner");
  await page.waitForSelector("#planRows");
  await page.waitForFunction(
    () =>
      !document
        .querySelector("#planRows")
        .innerText.includes("Plastic blocked"),
  );
  await page.waitForFunction(
    () => parseInt(document.querySelector('[data-item="4"] b').textContent) > 0,
    null,
    { timeout: 8000 },
  );
  assert.deepEqual(errors, []);
  console.log("Planner rows, item recipes and machine inspection passed");
} finally {
  await browser.close();
}
