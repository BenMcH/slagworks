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
  assert.match(await p.innerText("#reward"), /Active · Express freight/);
  await click("#planSite");
  assert.equal(await p.inputValue("#planItem"), "7");
  assert.equal(await p.inputValue("#planRate"), "24");
  // Resume a nearly restored pier and physically turn the last robot into the site.
  const pier = s.cells.find((r) => r[1] === 16 && r[2] === 2);
  s.head[8] = 3;
  s.head[54] = 0;
  s.head.fill(0, 48, 52);
  pier[9] = 3;
  pier[6] = 119;
  const cell = (pier[0] - 1024) / 16;
  s.cx = (cell % 128) - 64;
  s.cy = Math.floor(cell / 128) - 64;
  s.z = 50;
  const belt = Array(17).fill(0);
  belt[0] = pier[0] - 16;
  belt[1] = 1;
  belt[2] = 3;
  belt[3] = 8;
  belt[5] = 5;
  s.cells.push(belt);
  const q = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  q.on("pageerror", (e) => errors.push(e));
  q.setDefaultTimeout(4000);
  await q.addInitScript(
    (v) => (localStorage.slagSeed317 = JSON.stringify(v)),
    s,
  );
  await q.goto("http://127.0.0.1:8068/#seed-317");
  await q.waitForSelector("nav button");
  await q.touchscreen.tap(195, 422);
  assert.match(await q.innerText("#reward"), /Unlock · Full recovery/);
  await q.click("#close");
  await q.getByText("Rotate", { exact: true }).tap();
  await q.touchscreen.tap(145, 422);
  await q.waitForFunction(
    () => JSON.parse(localStorage.slagSeed317).head[8] === 4,
  );
  await q.touchscreen.tap(195, 422);
  assert.match(await q.innerText("#reward"), /Active · Full recovery/);
  await q.screenshot({ path: "/tmp/pier-reward.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Wind placement, commissioning and restored district navigation passed",
  );
} finally {
  await browser.close();
}
