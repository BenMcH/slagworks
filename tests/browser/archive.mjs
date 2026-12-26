// Mobile archive round-trip at 320px: export both slots, import them as copies.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(5000);
  let errors = [];
  page.on("pageerror", (error) => errors.push(error));
  const tap = (selector) => page.locator(selector).first().tap();
  await page.goto("http://127.0.0.1:8068/#seed-317");
  await page.waitForSelector("nav button");
  async function slot(action, name) {
    await tap("#slotMenu");
    await tap("#" + action);
    await page.fill("#slotName", name);
    if (action === "rename") await tap("#commitSlot");
    else await Promise.all([page.waitForEvent("load"), tap("#commitSlot")]);
    await page.waitForSelector("nav button");
  }
  await slot("rename", "Foundry");
  await tap("#close");
  await tap("nav button:nth-child(3)");
  await tap('[data-k="3"]');
  await page.touchscreen.tap(160, 270);
  await tap("#place");
  await slot("branch", "Copy");
  const branchId = page.url().split("~")[1];
  assert.ok(branchId, "branch id in URL");
  const slotKey = /^slagSeed317(~[a-z0-9]+)?$/;
  const originals = await page.evaluate((src) => {
    const pattern = new RegExp(src);
    return Object.fromEntries(
      Object.keys(localStorage)
        .filter((storageKey) => pattern.test(storageKey))
        .map((storageKey) => [
          storageKey,
          JSON.parse(localStorage[storageKey]).name,
        ]),
    );
  }, slotKey.source);
  assert.deepEqual(Object.values(originals).sort(), ["Copy", "Foundry"]);
  const originalKeys = Object.keys(originals);

  await tap("#stats");
  await tap("#saves");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    tap("#downloadAll"),
  ]);
  const archive = await download.path();
  assert.ok(archive, "archive downloaded");
  assert.match(download.suggestedFilename(), /\.json$/i);
  const text = await readFile(archive, "utf8");
  JSON.parse(text);
  assert.ok(
    text.includes("Foundry") && text.includes("Copy"),
    "archive holds both slots",
  );

  await page.locator("input[type=file]").setInputFiles(archive);
  await page.locator("#restoreAll").waitFor({ state: "visible" });
  assert.match(
    await page.locator("footer section").innerText(),
    /2 factories/,
    "import preview counts both factories",
  );
  await tap("#restoreAll");
  await tap("#slotMenu");
  await page.waitForFunction(
    () => document.querySelectorAll(".slotCard").length === 4,
  );
  const labels = await page.locator(".slotCard span div").allInnerTexts();
  assert.equal(labels.length, 4);
  assert.equal(labels.filter((link) => link === "Foundry").length, 1);
  assert.equal(labels.filter((link) => link === "Copy").length, 1);

  const after = await page.evaluate(
    ({ src, keys }) => {
      const pattern = new RegExp(src);
      const names = Object.fromEntries(
        Object.keys(localStorage)
          .filter((storageKey) => pattern.test(storageKey))
          .map((storageKey) => [
            storageKey,
            JSON.parse(localStorage[storageKey]).name,
          ]),
      );
      return {
        names,
        kept: keys.every(
          (storageKey) => localStorage.getItem(storageKey) !== null,
        ),
      };
    },
    { src: slotKey.source, keys: originalKeys },
  );
  assert.ok(after.kept, "original slot keys still exist");
  assert.equal(Object.keys(after.names).length, 4);
  for (const storageKey of originalKeys)
    assert.equal(after.names[storageKey], originals[storageKey]);

  const overflow = await page.evaluate(() => {
    const panel = document.querySelector("footer section");
    return {
      viewport: window.innerWidth,
      page: Math.max(
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      ),
      panelScroll: panel ? panel.scrollWidth : 0,
      panelWidth: panel ? panel.clientWidth : 0,
    };
  });
  assert.ok(
    overflow.page <= overflow.viewport,
    "page overflows horizontally: " + JSON.stringify(overflow),
  );
  assert.ok(
    overflow.panelScroll <= overflow.panelWidth,
    "slot panel overflows horizontally: " + JSON.stringify(overflow),
  );

  await page.screenshot({ path: "/tmp/archiveplay.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Archive export of both slots, copy import, four slots and 320px layout passed",
  );
} finally {
  await browser.close();
}
