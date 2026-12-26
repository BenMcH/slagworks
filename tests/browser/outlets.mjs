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
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://127.0.0.1:8068");
  await page.waitForSelector("nav button");

  // Inspecting a placed machine names each outlet side and shows its item.
  await page.touchscreen.tap(195, 398);
  await page.waitForSelector("section h3");
  assert.equal(await page.locator("section h3").innerText(), "Sorter");
  assert.match(
    await page.locator(".outlets").innerText(),
    /Metal[\s\S]*forward[\s\S]*Plastic[\s\S]*clockwise/i,
  );
  assert.equal(await page.locator(".outlet canvas").count(), 2);
  await page.screenshot({ path: "/tmp/sorter-outlets.png" });
  await page.locator("#close").tap();

  // Workshop recipes state which side each fixed output uses.
  await page.tap("nav button:nth-child(3)");
  assert.match(
    await page.locator('[data-k="3"] small').innerText(),
    /Metal forward \+ Plastic clockwise/,
  );

  // Preview labels the rotated outlet side and shows the output icon.
  await page.locator('[data-k="5"]').tap();
  await page.touchscreen.tap(49, 300);
  await page.waitForSelector("section h3");
  assert.match(await page.locator("section h3").innerText(), /^Press/);
  assert.match(
    await page.locator(".outlets").innerText(),
    /Plate[\s\S]*forward/i,
  );
  assert.equal(await page.locator(".outlet canvas").count(), 1);
  await page.screenshot({ path: "/tmp/press-outlets.png" });

  // Seeded industrial yards keep the rich-deposit survey hint, but only
  // Salvagers can use the bonus clockwise outlet.
  await page.goto("http://127.0.0.1:8068/#seed-317~industrial");
  await page.reload();
  await page.waitForSelector("nav button");
  await page.waitForFunction(() => !!localStorage["slagSeed317~industrial"]);
  await page.locator("#map").tap();
  await page.locator("#scout").tap();
  await page.waitForSelector("#sites");
  const site = page.locator("#sites button").filter({ hasText: "6, -3" });
  assert.match(await site.innerText(), /\+ Plastic every 4/);
  await page.locator("#close").tap();

  // Seed 317's rich scrap deposit at (6, -3) yields a Plastic bonus.
  await page.addInitScript(() => {
    const stage = sessionStorage.outletStage;
    if (!stage) return;
    const key = "slagSeed317~industrial",
      saved = JSON.parse(localStorage[key] || "null");
    if (!saved) return;
    const deposit = 1024 + ((64 - 3) * 128 + 64 + 6) * 16;
    saved.cells = saved.cells.filter(([cellOffset]) => cellOffset !== deposit);
    if (stage === "granulator")
      saved.cells.push([deposit, 6, 0, ...Array(14).fill(0)]);
    if (stage === "salvager")
      saved.cells.push([deposit, 2, 0, ...Array(14).fill(0)]);
    saved.head[2] = 1;
    saved.cx = 6;
    saved.cy = -2.5;
    saved.z = 48.75;
    localStorage[key] = JSON.stringify(saved);
    sessionStorage.removeItem("outletStage");
  });
  const prepare = async (stage) => {
    await page.evaluate((stage) => (sessionStorage.outletStage = stage), stage);
    await page.reload();
    await page.waitForSelector("nav button");
  };
  const zoomOut = async () => {
    await page.evaluate(() =>
      document.querySelector("#yard").dispatchEvent(
        new WheelEvent("wheel", { deltaY: 1200, cancelable: true }),
      ),
    );
    await page.waitForTimeout(120);
  };
  // At minimum zoom, find badge rings outside the fixed arrow reach around
  // the selected cell at screen center.
  const badgePixels = () =>
    page.evaluate(() => {
      const canvas = document.querySelector("#yard"),
        context = canvas.getContext("2d"),
        ratio = canvas.width / innerWidth,
        cellX = (innerWidth / 2) * ratio,
        cellY = (innerHeight / 2 - 0.5 * 19) * ratio,
        extent = 32 * ratio,
        left = Math.max(0, Math.floor(cellX - extent)),
        top = Math.max(0, Math.floor(cellY - extent)),
        width = Math.min(canvas.width - left, Math.ceil(extent * 2)),
        height = Math.min(canvas.height - top, Math.ceil(extent * 2)),
        pixels = context.getImageData(left, top, width, height).data;
      let gold = 0,
        blue = 0;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const distance = Math.hypot(
            (left + x + 0.5 - cellX) / ratio,
            (top + y + 0.5 - cellY) / ratio,
          );
          if (distance < 12 || distance > 28) continue;
          const offset = (y * width + x) * 4,
            red = pixels[offset],
            green = pixels[offset + 1],
            blueChannel = pixels[offset + 2];
          if (red > 220 && green > 140 && blueChannel < 120) gold++;
          if (blueChannel > 190 && green > 150 && red < 140) blue++;
        }
      return { gold, blue };
    });

  // A non-Salvager preview on the deposit exposes only its real outlet.
  await prepare("empty");
  await page.tap("nav button:nth-child(3)");
  await page.locator('[data-k="6"]').tap();
  await page.touchscreen.tap(195, 398);
  await page.waitForSelector("section h3");
  assert.match(await page.locator("section h3").innerText(), /^Granulator/);
  assert.match(
    await page.locator(".outlets").innerText(),
    /Pellets[\s\S]*forward/i,
  );
  assert.doesNotMatch(await page.locator(".outlets").innerText(), /clockwise/i);
  assert.equal(await page.locator(".outlet canvas").count(), 1);
  await zoomOut();
  const previewBadges = await badgePixels();
  assert.ok(previewBadges.gold > 3, "preview output badge visible at min zoom");
  await page.screenshot({ path: "/tmp/outlets-minzoom-preview.png" });
  await page.locator("#close").tap();

  // A placed non-Salvager does not grow a clockwise route from the deposit.
  await prepare("granulator");
  await page.touchscreen.tap(195, 398);
  await page.waitForSelector("section h3");
  assert.equal(await page.locator("section h3").innerText(), "Granulator");
  assert.match(
    await page.locator(".outlets").innerText(),
    /Pellets[\s\S]*forward/i,
  );
  assert.doesNotMatch(await page.locator(".outlets").innerText(), /clockwise/i);
  assert.equal(await page.locator(".outlet canvas").count(), 1);
  await page.locator("#close").tap();
  const savedCellCount = () =>
    page.evaluate(
      () => JSON.parse(localStorage["slagSeed317~industrial"]).cells.length,
    );
  const beforeDrag = await savedCellCount();
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 195, y: 419, id: 1 }],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 195, y: 447, id: 1 }],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(150);
  assert.equal(await savedCellCount(), beforeDrag);

  // A Salvager keeps the rich-deposit bonus outlet and both min-zoom badges.
  await prepare("salvager");
  await page.touchscreen.tap(195, 398);
  await page.waitForSelector("section h3");
  assert.equal(await page.locator("section h3").innerText(), "Salvager");
  assert.match(
    await page.locator(".outlets").innerText(),
    /Scrap[\s\S]*forward[\s\S]*Plastic[\s\S]*clockwise/i,
  );
  assert.equal(await page.locator(".outlet canvas").count(), 2);
  assert.match(
    await page.innerText("#state"),
    /Every fourth scrap also outputs Plastic clockwise/,
  );
  await zoomOut();
  const salvageBadges = await badgePixels();
  assert.ok(salvageBadges.gold > 3, "gold output badge visible at min zoom");
  assert.ok(salvageBadges.blue > 3, "bonus output badge visible at min zoom");
  await page.screenshot({ path: "/tmp/outlets-minzoom.png" });

  assert.deepEqual(errors, []);
  console.log(
    "Outlet side labels, icons, rich-deposit routing and min-zoom badges passed",
  );
} finally {
  await browser.close();
}
