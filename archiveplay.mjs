// Mobile archive round-trip at 320px: export both slots, import them as copies.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const b = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const p = await b.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(5000);
  let errors = [];
  p.on("pageerror", (e) => errors.push(e));
  const tap = (s) => p.locator(s).first().tap();
  await p.goto("http://127.0.0.1:8068/#seed-317");
  await p.waitForSelector("nav button");
  async function slot(action, name) {
    await tap("#slotMenu");
    await tap("#" + action);
    await p.fill("#slotName", name);
    if (action === "rename") await tap("#commitSlot");
    else await Promise.all([p.waitForEvent("load"), tap("#commitSlot")]);
    await p.waitForSelector("nav button");
  }
  await slot("rename", "Foundry");
  await tap("#close");
  await tap("nav button:nth-child(3)");
  await tap('[data-k="3"]');
  await p.touchscreen.tap(160, 270);
  await tap("#place");
  await slot("branch", "Copy");
  const branchId = p.url().split("~")[1];
  assert.ok(branchId, "branch id in URL");
  const slotKey = /^slagSeed317(~[a-z0-9]+)?$/;
  const originals = await p.evaluate((src) => {
    const re = new RegExp(src);
    return Object.fromEntries(
      Object.keys(localStorage)
        .filter((k) => re.test(k))
        .map((k) => [k, JSON.parse(localStorage[k]).name]),
    );
  }, slotKey.source);
  assert.deepEqual(Object.values(originals).sort(), ["Copy", "Foundry"]);
  const originalKeys = Object.keys(originals);

  await tap("#stats");
  await tap("#saves");
  const [download] = await Promise.all([
    p.waitForEvent("download"),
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

  await p.locator("input[type=file]").setInputFiles(archive);
  await p.locator("#restoreAll").waitFor({ state: "visible" });
  assert.match(
    await p.locator("footer section").innerText(),
    /2 factories/,
    "import preview counts both factories",
  );
  await tap("#restoreAll");
  await tap("#slotMenu");
  await p.waitForFunction(
    () => document.querySelectorAll(".slotCard").length === 4,
  );
  const labels = await p.locator(".slotCard span div").allInnerTexts();
  assert.equal(labels.length, 4);
  assert.equal(labels.filter((l) => l === "Foundry").length, 1);
  assert.equal(labels.filter((l) => l === "Copy").length, 1);

  const after = await p.evaluate(
    ({ src, keys }) => {
      const re = new RegExp(src);
      const names = Object.fromEntries(
        Object.keys(localStorage)
          .filter((k) => re.test(k))
          .map((k) => [k, JSON.parse(localStorage[k]).name]),
      );
      return {
        names,
        kept: keys.every((k) => localStorage.getItem(k) !== null),
      };
    },
    { src: slotKey.source, keys: originalKeys },
  );
  assert.ok(after.kept, "original slot keys still exist");
  assert.equal(Object.keys(after.names).length, 4);
  for (const k of originalKeys) assert.equal(after.names[k], originals[k]);

  const overflow = await p.evaluate(() => {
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

  await p.screenshot({ path: "/tmp/archiveplay.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Archive export of both slots, copy import, four slots and 320px layout passed",
  );
} finally {
  await b.close();
}
