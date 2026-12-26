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
  p.setDefaultTimeout(3500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  await p.goto("http://127.0.0.1:8068/#seed-317");
  await p.waitForSelector("nav button");
  const click = (s) => p.locator(s).first().click();
  await click("nav button:nth-child(3)");
  await click('[data-k="22"]');
  await p.touchscreen.tap(195, 495);
  await p.screenshot({ path: "/tmp/wind.png" });
  await click("#place");
  await p.touchscreen.tap(195, 495);
  assert.match(await p.innerText("#state"), /Wind/);
  await click("#close");
  const s = await p.evaluate(() => JSON.parse(localStorage.slagSeed317));
  s.head[2] = 7;
  s.head[8] = 4;
  s.head[54] = 594;
  s.head.splice(48, 4, 12, 24, 8, 6);
  for (const r of s.cells) if (r[1] === 16) r[9] = 4;
  await p.addInitScript(
    (v) => (localStorage.slagSeed317 = JSON.stringify(v)),
    s,
  );
  await p.reload();
  await p.waitForSelector("#cityRows button");
  await p.screenshot({ path: "/tmp/city.png" });
  assert.match(await p.innerText("section"), /City online/);
  await click("#cityRows button");
  assert.match(await p.innerText("#requirements"), /Restored/);
  assert.deepEqual(errors, []);
  console.log(
    "Wind placement, commissioning and restored district navigation passed",
  );
} finally {
  await browser.close();
}
