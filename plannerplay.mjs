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
  await p.goto("http://127.0.0.1:8068");
  await p.waitForSelector("nav button", { timeout: 3000 });
  await p.waitForTimeout(500);
  await p.locator("#stats").tap({ timeout: 2000 });
  await p.locator("#planner").tap({ timeout: 2000 });
  await p.waitForSelector("#planRows", { state: "visible" });
  const rows = () => p.locator("#planRows").innerText();
  const initial = await rows();
  await p.screenshot({ path: "/tmp/planrows.png" });
  assert.match(initial, /Plastic blocked/);
  for (const part of ["Plate", "Metal", "Scrap"])
    assert.ok(initial.includes(part), `planner rows should include ${part}`);
  await p.locator("#planItem").selectOption("8");
  await p.waitForFunction(
    () => {
      const text = document.querySelector("#planRows")?.innerText || "";
      return text.includes("Servo") && text.includes("Circuit");
    },
    null,
    { timeout: 2000 },
  );
  assert.equal(await p.locator("#planItem").inputValue(), "8");
  assert.match(await p.innerText("#surplus"), /30 spare Plastic/);
  await p.selectOption("#planRate", "20");
  assert.match(await p.innerText("#surplus"), /60 spare Plastic/);
  await p.selectOption("#planRate", "10");
  await p.locator("#planItem").selectOption("4");
  assert.equal(await p.locator("#planItem").inputValue(), "4");
  await p.locator("#planRows button[data-item='2']").first().tap();
  await p.waitForFunction(
    () => document.querySelector("section h3")?.textContent.trim() === "Sorter",
    null,
    { timeout: 2000 },
  );
  assert.equal(
    (await p.locator("section h3").first().innerText()).trim(),
    "Sorter",
  );
  await p.screenshot({ path: "/tmp/planner.png" });
  await p.getByText("‹ Plate plan").tap();
  await p.tap("#close");
  await p.tap("#home");
  await p.getByText("Belt", { exact: true }).tap();
  const session = await p.context().newCDPSession(p);
  for (const [type, x] of [
    ["touchStart", 195],
    ["touchMove", 49],
    ["touchEnd", 0],
  ])
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 398, id: 1 }] : [],
    });
  await p.waitForTimeout(350);
  await p.click("#stats");
  await p.click("#planner");
  await p.waitForSelector("#planRows");
  await p.waitForFunction(
    () =>
      !document
        .querySelector("#planRows")
        .innerText.includes("Plastic blocked"),
  );
  await p.waitForFunction(
    () => parseInt(document.querySelector('[data-item="4"] b').textContent) > 0,
    null,
    { timeout: 8000 },
  );
  assert.deepEqual(errors, []);
  console.log("Planner rows, item recipes and machine inspection passed");
} finally {
  await browser.close();
}
