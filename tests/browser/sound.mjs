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
  await page.addInitScript(() => {
    window.contexts = 0;
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        window.contexts++;
        const meter = this.createAnalyser();
        const samples = new Float32Array(meter.fftSize);
        window.level = () => {
          meter.getFloatTimeDomainData(samples);
          return Math.max(...samples.map(Math.abs));
        };
        const createGain = this.createGain.bind(this);
        this.createGain = () => {
          const gain = createGain();
          const connect = gain.connect.bind(gain);
          gain.connect = (target, ...args) => {
            if (target === this.destination) connect(meter);
            return connect(target, ...args);
          };
          return gain;
        };
      }
    };
  });
  await page.goto("http://127.0.0.1:8068/");
  const audio = page.locator("#audio");
  for (const enabled of [false, true, false]) {
    await page.waitForSelector("nav button");
    assert.equal(await page.evaluate(() => window.contexts), 0);
    await page.locator("#stats").tap();
    assert.equal(await audio.getAttribute("aria-pressed"), String(enabled));
    assert.equal(await page.evaluate(() => window.contexts), Number(enabled));
    if (enabled) {
      // A restored session has no toggle click to mask missing ambience.
      await page.waitForFunction(() => window.level() > 0.0001);
      await page.locator("#close").tap();
      await page.locator("#speed").tap();
      await page.locator("#speed").tap();
      await page.waitForFunction(() => window.level() < 0.00001);
      await page.locator("#speed").tap();
      await page.waitForFunction(() => window.level() > 0.0001);
      await page.locator("#stats").tap();
    }
    await audio.tap();
    assert.equal(await audio.getAttribute("aria-pressed"), String(!enabled));
    await page.reload();
  }
} finally {
  await browser.close();
}
