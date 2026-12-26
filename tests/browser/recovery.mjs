import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://127.0.0.1:8068/#seed-317~fix");
  await page.waitForSelector("nav button");
  await page.addInitScript(() => {
    if (sessionStorage.recovered) return;
    sessionStorage.recovered = "1";
    const key = "slagSeed317~fix",
      snapshot = JSON.parse(localStorage[key]);
    snapshot.head[1] = 777;
    snapshot.name = "Recovered yard";
    localStorage[key + "Backup"] = JSON.stringify(snapshot);
    localStorage.removeItem(key);
  });
  await page.reload();
  await page.waitForSelector("nav button");
  assert.match(await page.innerText("#cash"), /777/);
  await page.click("#speed");
  await page.click("#speed");
  await page.tap("#slotMenu");
  await page.tap("#rename");
  await page.fill("#slotName", "Edited");
  await page.tap("#commitSlot");
  await page.tap("#close");
  await page.tap("#stats");
  await page.tap("#saves");
  assert.equal(await page.innerText("#note"), "");
  await page.screenshot({ path: "/tmp/phone-saves.png" });
  await page.tap("#recover");
  await page.tap("#restoreAll");
  await page.tap("#slotMenu");
  const labels = await page.locator(".slotCard span div").allTextContents();
  assert.deepEqual(labels.sort(), ["Edited", "Recovered yard · restored"]);
  assert.deepEqual(errors, []);
  console.log(
    "Missing primary restored, previous slot recovered independently at 320px",
  );
} finally {
  await browser.close();
}
