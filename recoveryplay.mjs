import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const ctx = await b.newContext({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  await p.goto("http://127.0.0.1:8068/#seed-317~fix");
  await p.waitForSelector("nav button");
  await p.addInitScript(() => {
    if (sessionStorage.recovered) return;
    sessionStorage.recovered = "1";
    const key = "slagSeed317~fix",
      snapshot = JSON.parse(localStorage[key]);
    snapshot.head[1] = 777;
    snapshot.name = "Recovered yard";
    localStorage[key + "Backup"] = JSON.stringify(snapshot);
    localStorage.removeItem(key);
  });
  await p.reload();
  await p.waitForSelector("nav button");
  assert.match(await p.innerText("#cash"), /777/);
  await p.click("#speed");
  await p.click("#speed");
  await p.tap("#slotMenu");
  await p.tap("#rename");
  await p.fill("#slotName", "Edited");
  await p.tap("#commitSlot");
  await p.tap("#close");
  await p.tap("#stats");
  await p.tap("#saves");
  assert.equal(await p.innerText("#note"), "");
  await p.screenshot({ path: "/tmp/phone-saves.png" });
  await p.tap("#recover");
  await p.tap("#restoreAll");
  await p.tap("#slotMenu");
  const labels = await p.locator(".slotCard span div").allTextContents();
  assert.deepEqual(labels.sort(), ["Edited", "Recovered yard · restored"]);
  assert.deepEqual(errors, []);
  console.log(
    "Missing primary restored, previous slot recovered independently at 320px",
  );
} finally {
  await b.close();
}
