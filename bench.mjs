// Busy render benchmark: 10,000 belts loaded from a localStorage fixture.
// Requires the local server on http://127.0.0.1:8068 (node serve.mjs).
// Run with: node bench.mjs
import { chromium } from "playwright";
import assert from "node:assert/strict";

const URL = "http://127.0.0.1:8068/";
const WIDTH = 390,
  HEIGHT = 844,
  DPR = 2,
  ZOOM = 22;
const ROWS = 100,
  BELTS_PER_ROW = 100,
  MEASURE_MS = 5000;
const SHOT = "/tmp/slag-busy.png";
const idx = (x, y) => 1024 + ((64 + y) * 128 + 64 + x) * 16;

function cell(k, d = 0, slots = {}) {
  const v = new Array(16).fill(0);
  v[0] = k;
  v[1] = d;
  for (let [slot, value] of Object.entries(slots)) v[slot] = value;
  return v;
}

// Alternating rows: even rows run east (source, 100 belts, depot), odd rows mirror west.
function makeFixture() {
  const cells = [];
  let belts = 0,
    sources = 0,
    depots = 0;
  for (let row = 0; row < ROWS; row++) {
    const y = -50 + row,
      east = row % 2 === 0,
      d = east ? 0 : 2;
    const sx = east ? -62 : 62,
      dx = east ? 39 : -39;
    cells.push([idx(sx, y), ...cell(2, d)]);
    sources++;
    for (let col = 0; col < BELTS_PER_ROW; col++) {
      const x = east ? -61 + col : 61 - col;
      // Slot 2 = cargo item (1 scrap), slot 4 = progress, slot 9 = incoming side.
      cells.push([idx(x, y), ...cell(1, d, { 2: 1, 4: col % 5, 9: d })]);
      belts++;
    }
    cells.push([idx(dx, y), ...cell(4, d)]);
    depots++;
  }
  const head = new Array(64).fill(0);
  head[1] = 100;
  const fixture = {
    cells,
    cars: new Array(96).fill(0),
    head,
    cx: 0,
    cy: 0,
    z: ZOOM,
  };

  // Mirror restore() validation and fixture invariants before touching the browser.
  assert.equal(belts, 10000, "fixture should hold exactly 10,000 belts");
  assert.equal(sources, 100);
  assert.equal(depots, 100);
  assert.equal(head.length, 64);
  for (let key of ["cx", "cy", "z"]) assert.ok(Number.isFinite(fixture[key]));
  assert.ok(fixture.z >= 10 && fixture.z <= 120);
  const seen = new Set();
  for (let [i, k, d] of cells) {
    assert.ok(
      i >= 3088 && i < 261104 && i % 16 === 0,
      "cell index in bounds and aligned",
    );
    assert.ok(!seen.has(i), "duplicate cell");
    seen.add(i);
    assert.ok([1, 2, 4].includes(k), "known machine kind");
    assert.ok(d >= 0 && d <= 3, "valid direction");
  }
  return { fixture, counts: { belts, sources, depots } };
}

// Runs before game.js: stores the fixture and wraps rAF/drawImage.
function makeInitScript(fixture) {
  return `(() => {
  try { localStorage.setItem('slag1', JSON.stringify(${JSON.stringify(fixture)})); } catch (e) {}
  const bench = {
    active: false,
    started: 0,
    stopped: 0,
    rafIntervals: [],
    rafDurations: [],
    drawIntervals: [],
    drawDurations: [],
    drawCounts: [],
    drawImagesTotal: 0,
    strayDrawImages: 0,
    lastRafTs: null,
    lastDrawTs: null,
    rafCallbacks: 0,
    frame: null,
    reset() {
      this.rafIntervals = [];
      this.rafDurations = [];
      this.drawIntervals = [];
      this.drawDurations = [];
      this.drawCounts = [];
      this.drawImagesTotal = 0;
      this.strayDrawImages = 0;
      this.lastRafTs = null;
      this.lastDrawTs = null;
      this.rafCallbacks = 0;
      this.frame = null;
    },
    start(ms) {
      this.reset();
      this.active = true;
      this.started = performance.now();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.stop(), ms);
    },
    stop() {
      if (!this.active) return;
      this.active = false;
      this.stopped = performance.now();
      clearTimeout(this.timer);
    },
    report() {
      const canvas = document.querySelector('#yard');
      return {
        elapsedMs: this.stopped - this.started,
        viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, canvasWidth: canvas ? canvas.width : 0, canvasHeight: canvas ? canvas.height : 0 },
        rafIntervals: this.rafIntervals,
        rafDurations: this.rafDurations,
        drawIntervals: this.drawIntervals,
        drawDurations: this.drawDurations,
        drawCounts: this.drawCounts,
        drawImagesTotal: this.drawImagesTotal,
        strayDrawImages: this.strayDrawImages,
        rafCallbacks: this.rafCallbacks,
      };
    },
  };
  window.__slagBench = bench;

  const requestFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => requestFrame(timestamp => {
    const b = window.__slagBench;
    const start = performance.now();
    const parent = b.frame;
    const frame = { drawImageCalls: 0 };
    b.frame = frame;
    try {
      return callback(timestamp);
    } finally {
      const end = performance.now();
      b.frame = parent;
      if (b.active) {
        b.rafCallbacks++;
        if (b.lastRafTs !== null) b.rafIntervals.push(timestamp - b.lastRafTs);
        b.lastRafTs = timestamp;
        b.rafDurations.push(end - start);
        if (frame.drawImageCalls > 0) {
          if (b.lastDrawTs !== null) b.drawIntervals.push(timestamp - b.lastDrawTs);
          b.lastDrawTs = timestamp;
          b.drawCounts.push(frame.drawImageCalls);
          b.drawDurations.push(end - start);
        }
      }
    }
  });

  const proto = CanvasRenderingContext2D.prototype;
  const drawImage = proto.drawImage;
  proto.drawImage = function (...args) {
    const b = window.__slagBench;
    if (b) {
      if (b.frame) {
        b.frame.drawImageCalls++;
        if (b.active) b.drawImagesTotal++;
      } else if (b.active) {
        b.strayDrawImages++;
      }
    }
    return drawImage.apply(this, args);
  };
})()`;
}

function quantile(sorted, p) {
  const pos = (sorted.length - 1) * p,
    lo = Math.floor(pos),
    hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b),
    n = sorted.length;
  if (!n) return { n: 0 };
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    n,
    sum,
    mean: sum / n,
    min: sorted[0],
    p50: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
    p95: quantile(sorted, 0.95),
    p99: quantile(sorted, 0.99),
    max: sorted[n - 1],
  };
}
const round = (v, d = 2) => (Number.isFinite(v) ? +v.toFixed(d) : v);
function rounded(s) {
  if (!s.n) return s;
  const out = { n: s.n };
  for (let key of ["mean", "min", "p50", "p90", "p95", "p99", "max"])
    out[key] = round(s[key]);
  if (s.sum !== undefined) out.sum = round(s.sum);
  return out;
}
const fmt = (s) =>
  s.n
    ? `n=${s.n} mean=${s.mean.toFixed(2)} p50=${s.p50.toFixed(2)} p95=${s.p95.toFixed(2)} p99=${s.p99.toFixed(2)} max=${s.max.toFixed(2)}`
    : "n=0";

const { fixture, counts } = makeFixture();
try {
  const res = await fetch(URL);
  assert.ok(res.ok, "local server should answer on " + URL);
} catch (e) {
  throw Error(
    "Server not reachable at " +
      URL +
      " — start it with: node serve.mjs (" +
      e.message +
      ")",
  );
}

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: DPR,
    isMobile: true,
    hasTouch: true,
  });
  // The server has no /favicon.ico; answer Chromium's automatic probe so console errors only cover the app.
  await context.route("**/favicon.ico", (route) =>
    route.fulfill({ status: 204, body: "" }),
  );
  await context.addInitScript({ content: makeInitScript(fixture) });
  const page = await context.newPage();
  const pageErrors = [],
    consoleErrors = [],
    failedRequests = [],
    badResponses = [];
  page.on("pageerror", (e) => pageErrors.push(String(e?.stack || e)));
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("requestfailed", (r) =>
    failedRequests.push(r.url() + " " + (r.failure()?.errorText || "")),
  );
  page.on("response", (r) => {
    if (r.status() >= 400) badResponses.push(r.status() + " " + r.url());
  });

  await page.goto(URL, { waitUntil: "load" });
  await page.waitForSelector("nav button", { timeout: 5000 });
  await page.waitForFunction(
    () => /◆\s*\d+/.test(document.querySelector("#cash")?.textContent || ""),
    null,
    { timeout: 5000 },
  );

  if (process.env.SAVER === "1") {
    await page.tap("#stats");
    await page.tap("#saver");
    assert.equal(await page.getAttribute("#saver", "aria-pressed"), "true");
    await page.tap("#close");
  }
  // Warm up: first render builds the terrain, sprites cache, and cargo is already riding.
  await page.waitForFunction(
    () => {
      const m = document.querySelector("#cash")?.textContent.match(/\d+/);
      return m && +m[0] > 100;
    },
    null,
    { timeout: 5000 },
  );
  await page.waitForTimeout(1500);

  const readSave = () =>
    page.evaluate(() => {
      dispatchEvent(new Event("pagehide"));
      const s = JSON.parse(localStorage.slag1);
      return {
        tick: s.head[0],
        cash: s.head[1],
        shippedScrap: s.head[33],
        cells: s.cells.length,
      };
    });
  const before = await readSave();
  assert.equal(
    before.cells,
    counts.belts + counts.sources + counts.depots,
    "fixture cells should survive restore unchanged",
  );
  assert.ok(before.tick > 0, "factory should already be ticking after warm-up");

  await page.evaluate((ms) => window.__slagBench.start(ms), MEASURE_MS);
  await page.waitForFunction(() => !window.__slagBench.active, null, {
    polling: 50,
    timeout: MEASURE_MS + 5000,
  });
  const raw = await page.evaluate(() => window.__slagBench.report());
  const after = await readSave();
  await page.screenshot({ path: SHOT });

  const raf = stats(raw.rafIntervals);
  const draw = stats(raw.drawIntervals);
  const cpu = stats(raw.rafDurations);
  const drawCpu = stats(raw.drawDurations);
  const calls = stats(raw.drawCounts);
  const elapsed = raw.elapsedMs;
  const drawFrames = raw.drawCounts.length;
  const ticks = {
    before: before.tick,
    after: after.tick,
    delta: after.tick - before.tick,
  };
  const shippedScrap = {
    before: before.shippedScrap,
    after: after.shippedScrap,
    delta: after.shippedScrap - before.shippedScrap,
  };
  const cash = {
    before: before.cash,
    after: after.cash,
    delta: after.cash - before.cash,
  };

  const summary = {
    fixture: counts,
    viewport: raw.viewport,
    measuredMs: round(elapsed, 1),
    raf: {
      callbacks: raw.rafCallbacks,
      intervalMs: rounded(raf),
      rateHz: round((1000 * raw.rafCallbacks) / elapsed, 2),
    },
    drawImageFrames: {
      frames: drawFrames,
      intervalMs: rounded(draw),
      rateHz: round((1000 * drawFrames) / elapsed, 2),
      framesWithNoDrawImage: raw.rafCallbacks - drawFrames,
      strayDrawImages: raw.strayDrawImages,
    },
    drawImageCalls: {
      total: raw.drawImagesTotal,
      perFrame: rounded(calls),
    },
    gameCpuFrameMs: {
      allRafFrames: rounded(cpu),
      drawImageFrames: rounded(drawCpu),
      busyPercent: round((100 * cpu.sum) / elapsed, 2),
    },
    screenshot: SHOT,
    checks: {
      ticks,
      shippedScrap,
      cash,
      pageErrors,
      consoleErrors,
      failedRequests,
      badResponses,
    },
  };

  console.log("Slagworks busy render benchmark");
  console.log(
    `fixture: ${counts.belts} belts, ${counts.sources} sources, ${counts.depots} depots | viewport ${raw.viewport.width}x${raw.viewport.height} @ DPR ${raw.viewport.dpr} | canvas ${raw.viewport.canvasWidth}x${raw.viewport.canvasHeight} | zoom ${ZOOM}`,
  );
  console.log(`measured: ${elapsed.toFixed(0)} ms`);
  console.log(
    `rAF: ${raw.rafCallbacks} callbacks | interval ms ${fmt(raf)} | ${((1000 * raw.rafCallbacks) / elapsed).toFixed(2)} Hz`,
  );
  console.log(
    `drawImage frames: ${drawFrames} | interval ms ${fmt(draw)} | ${((1000 * drawFrames) / elapsed).toFixed(2)} fps | ${raw.rafCallbacks - drawFrames} rAF frames without drawImage`,
  );
  console.log(
    `drawImage calls: ${raw.drawImagesTotal} total | per rendered frame avg=${calls.mean.toFixed(1)} p50=${calls.p50.toFixed(0)} max=${calls.max}`,
  );
  console.log(
    `game CPU per rAF callback ms: ${fmt(cpu)} | busy ${((100 * cpu.sum) / elapsed).toFixed(1)}%`,
  );
  console.log(`game CPU per drawImage frame ms: ${fmt(drawCpu)}`);
  console.log(
    `factory: tick ${ticks.before} -> ${ticks.after} (+${ticks.delta}) | scrap shipped ${shippedScrap.before} -> ${shippedScrap.after} (+${shippedScrap.delta}) | cash ${cash.before} -> ${cash.after} (+${cash.delta})`,
  );
  console.log(`screenshot: ${SHOT}`);
  console.log(
    `errors: page=${pageErrors.length} console=${consoleErrors.length} failedRequests=${failedRequests.length} badResponses=${badResponses.length}`,
  );
  console.log(JSON.stringify(summary, null, 2));

  assert.deepEqual(pageErrors, [], "no page errors");
  assert.deepEqual(consoleErrors, [], "no console errors");
  assert.deepEqual(failedRequests, [], "no failed requests");
  assert.deepEqual(badResponses, [], "no HTTP errors");
  assert.ok(
    raw.rafCallbacks >= 100,
    "rAF loop should keep running during the window",
  );
  assert.ok(raw.rafIntervals.length >= 100, "rAF intervals recorded");
  assert.ok(
    drawFrames >= 50,
    "drawImage should actually render frames during the window",
  );
  assert.ok(draw.n >= 50, "draw intervals recorded");
  if (process.env.SAVER === "1")
    assert.ok(
      drawFrames <= 85,
      "saver should limit idle rendering to about 15 fps",
    );
  assert.ok(raw.drawImagesTotal > 0, "drawImage calls recorded");
  assert.ok(
    raw.strayDrawImages === 0,
    "no drawImage calls outside rAF callbacks",
  );
  assert.ok(
    ticks.delta >= 40 && ticks.delta <= 60,
    `factory should tick ~50 times in 5s, got ${ticks.delta}`,
  );
  assert.ok(
    shippedScrap.delta > 0,
    "factory should ship scrap during measurement",
  );
  assert.ok(cash.delta > 0, "cash should rise during measurement");
} finally {
  await browser.close();
}
