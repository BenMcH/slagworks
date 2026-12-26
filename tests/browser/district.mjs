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
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://127.0.0.1:8068/#seed-317");
  await page.waitForSelector("nav button");
  const click = (selector) => page.locator(selector).first().click();
  await click("nav button:nth-child(3)");
  await click('[data-k="22"]');
  await page.touchscreen.tap(195, 495);
  await page.screenshot({ path: "/tmp/wind.png" });
  await click("#place");
  await page.touchscreen.tap(195, 495);
  assert.match(await page.innerText("#state"), /Wind/);
  await click("#close");
  const savedYard = await page.evaluate(() =>
    JSON.parse(localStorage.slagSeed317),
  );
  savedYard.head[2] = 7;
  savedYard.head[8] = 4;
  savedYard.head[54] = 594;
  savedYard.head.splice(48, 4, 12, 24, 8, 6);
  for (const record of savedYard.cells) if (record[1] === 16) record[9] = 4;
  await page.addInitScript(
    (value) => (localStorage.slagSeed317 = JSON.stringify(value)),
    savedYard,
  );
  await page.reload();
  await page.waitForSelector("#cityRows button");
  await page.screenshot({ path: "/tmp/city.png" });
  assert.match(await page.innerText("section"), /City online/);
  await click("#cityRows button");
  assert.match(await page.innerText("#requirements"), /Restored/);
  assert.match(await page.innerText("#reward"), /Active · Express freight/);
  await click("#planSite");
  assert.equal(await page.inputValue("#planItem"), "7");
  assert.equal(await page.inputValue("#planRate"), "24");
  // Resume a nearly restored pier and physically turn the last robot into the site.
  const pier = savedYard.cells.find(
    (record) => record[1] === 16 && record[2] === 2,
  );
  savedYard.head[8] = 3;
  savedYard.head[54] = 0;
  savedYard.head.fill(0, 48, 52);
  pier[9] = 3;
  pier[6] = 119;
  const cell = (pier[0] - 1024) / 16;
  savedYard.cx = (cell % 128) - 64;
  savedYard.cy = Math.floor(cell / 128) - 64;
  savedYard.z = 50;
  const belt = Array(17).fill(0);
  belt[0] = pier[0] - 16;
  belt[1] = 1;
  belt[2] = 3;
  belt[3] = 8;
  belt[5] = 5;
  savedYard.cells.push(belt);
  const secondPage = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  secondPage.on("pageerror", (error) => errors.push(error));
  secondPage.setDefaultTimeout(4000);
  await secondPage.addInitScript(
    (value) => (localStorage.slagSeed317 = JSON.stringify(value)),
    savedYard,
  );
  await secondPage.goto("http://127.0.0.1:8068/#seed-317");
  await secondPage.waitForSelector("nav button");
  await secondPage.touchscreen.tap(195, 422);
  assert.match(await secondPage.innerText("#reward"), /Unlock · Full recovery/);
  await secondPage.click("#close");
  await secondPage.getByText("Rotate", { exact: true }).tap();
  await secondPage.touchscreen.tap(145, 422);
  await secondPage.waitForFunction(
    () => JSON.parse(localStorage.slagSeed317).head[8] === 4,
  );
  await secondPage.touchscreen.tap(195, 422);
  assert.match(await secondPage.innerText("#reward"), /Active · Full recovery/);
  await secondPage.screenshot({ path: "/tmp/pier-reward.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Wind placement, commissioning and restored district navigation passed",
  );
} finally {
  await browser.close();
}
