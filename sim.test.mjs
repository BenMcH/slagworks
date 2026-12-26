// Acceptance tests for the Slagworks simulation.
// Run with: node --test sim.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { create } from "./engine.js";

const WIDTH = 128;
const HEIGHT = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;
const GRID_END = GRID_BASE + WIDTH * HEIGHT * CELL_STRIDE;

// Cell kinds.
const BELT = 1;
const SOURCE = 2; // scrap source
const SORTER = 3;
const DEPOT = 4;
const PRESS = 5;

// Directions.
const EAST = 0;
const SOUTH = 1;

// Item ids.
const SCRAP = 1;
const METAL = 2;
const PLASTIC = 3;
const PLATE = 4;

const SHIPPED_BASE = 32;

const contentText = readFileSync("content.json", "utf8");
const wasm = readFileSync("sim.wasm");

/** Total shipped counter for an item: a[32 + itemId]. */
const shipped = (a, item) => a[SHIPPED_BASE + item];

/** Base index of the 16-u32 cell record at (x, y). */
function cellOffset(x, y) {
  assert.ok(
    Number.isInteger(x) &&
      Number.isInteger(y) &&
      x >= 0 &&
      x < WIDTH &&
      y >= 0 &&
      y < HEIGHT,
    `cell out of bounds: (${x}, ${y})`,
  );
  return GRID_BASE + (y * WIDTH + x) * CELL_STRIDE;
}

/**
 * Write a cell record:
 * [kind, direction, outputItem, secondaryItem, progress, inputCountA, inputCountB].
 * Machines are laid out with only kind + direction; outputItem/secondaryItem are
 * runtime slots filled by the simulation.
 */
function writeCell(a, x, y, kind, direction = EAST) {
  const o = cellOffset(x, y);
  a[o] = kind;
  a[o + 1] = direction;
  a[o + 2] = 0;
  a[o + 3] = 0;
  a[o + 4] = 0;
  a[o + 5] = 0;
  a[o + 6] = 0;
}

async function boot() {
  const { a, step } = await create(JSON.parse(contentText), wasm);
  assert.ok(
    a instanceof Uint32Array,
    "create() should expose `a` as a Uint32Array",
  );
  assert.equal(
    typeof step,
    "function",
    "create() should expose a step() function",
  );
  return { a, step };
}

function run(step, ticks) {
  for (let i = 0; i < ticks; i++) step();
}

/**
 * Build the reference production line, all facing east:
 *
 *   source(x,y) -> belt(x+1,y) -> sorter(x+2,y) -> press(x+3,y) -> depot(x+4,y)
 *                                     |
 *                                     v (secondary is right of travel: south)
 *                              depot(x+2,y+1)
 *
 * The scrap source emits scrap; the sorter turns scrap into metal (primary,
 * east) plus plastic (secondary, south); the press turns metal into plates.
 * Both sorter outlets must drain, so the south depot is required too.
 */
function placeLine(
  a,
  { x = 2, y = 24, mainDepot = true, secondaryDepot = true } = {},
) {
  writeCell(a, x, y, SOURCE, EAST);
  writeCell(a, x + 1, y, BELT, EAST);
  writeCell(a, x + 2, y, SORTER, EAST);
  writeCell(a, x + 3, y, PRESS, EAST);
  if (mainDepot) writeCell(a, x + 4, y, DEPOT, EAST);
  if (secondaryDepot) writeCell(a, x + 2, y + 1, DEPOT, SOUTH);
  return {
    mainDepot: { x: x + 4, y },
    secondaryDepot: { x: x + 2, y: y + 1 },
  };
}

test("create(): cells and shipped counters start zeroed, recipes excepted", async () => {
  const { a } = await boot();

  assert.ok(
    a.length >= GRID_END,
    `a should be large enough for the 128x128 cell grid (need >= ${GRID_END}, got ${a.length})`,
  );

  for (const item of [SCRAP, METAL, PLASTIC, PLATE]) {
    assert.equal(
      shipped(a, item),
      0,
      `shipped counter for item ${item} should start at 0`,
    );
  }

  const grid = a.subarray(GRID_BASE, GRID_END);
  const dirty = grid.findIndex((value) => value !== 0);
  assert.equal(
    dirty,
    -1,
    dirty === -1
      ? ""
      : `cell memory should start zeroed, found ${grid[dirty]} at a[${GRID_BASE + dirty}]`,
  );
});

test("line: source -> belt -> sorter -> press -> depot ships plates and plastic to the south", async () => {
  const { a, step } = await boot();
  placeLine(a, { mainDepot: true, secondaryDepot: true });

  run(step, 1000);

  assert.ok(
    shipped(a, PLATE) > 0,
    "press should ship plates into the main depot",
  );
  assert.ok(
    shipped(a, PLASTIC) > 0,
    "sorter secondary (south) should drain plastic into its depot",
  );
  assert.equal(
    shipped(a, SCRAP),
    0,
    "raw scrap should be converted, not shipped",
  );
  assert.equal(
    shipped(a, METAL),
    0,
    "metal should be pressed into plates, not shipped",
  );
});

test("jam/unjam over 1000 steps: missing secondary depot backs up the sorter, adding it resumes plates", async () => {
  const { a, step } = await boot();
  const cells = placeLine(a, { mainDepot: true, secondaryDepot: false });

  // Let the un-sinked plastic side jam the sorter.
  run(step, 1000);
  const stalledAt = shipped(a, PLATE);

  // Still jammed after another 1000 steps: no more plates can get through.
  run(step, 1000);
  assert.equal(
    shipped(a, PLATE),
    stalledAt,
    "with the sorter secondary (plastic, south) output blocked, plate shipping should stop",
  );

  // Give the plastic somewhere to go; the backed-up line should clear and run again.
  writeCell(a, cells.secondaryDepot.x, cells.secondaryDepot.y, DEPOT, SOUTH);
  run(step, 1000);

  assert.ok(
    shipped(a, PLATE) > stalledAt,
    "adding the missing secondary depot south of the sorter should unjam the line",
  );
  assert.ok(
    shipped(a, PLASTIC) > 0,
    "plastic should now reach its south depot and count as shipped",
  );
});

test("jam/unjam over 1000 steps: missing main depot ships nothing, adding it starts shipping", async () => {
  const { a, step } = await boot();
  const cells = placeLine(a, { mainDepot: false, secondaryDepot: true });

  run(step, 1000);
  assert.equal(
    shipped(a, PLATE),
    0,
    "without a depot after the press, no plates can ship",
  );

  writeCell(a, cells.mainDepot.x, cells.mainDepot.y, DEPOT, EAST);
  run(step, 1000);

  assert.ok(
    shipped(a, PLATE) > 0,
    "adding the missing main depot east of the press should resume shipping",
  );
});

test("determinism: a fresh restart reproduces the exact same state", async () => {
  async function runAndSnapshot(ticks) {
    const { a, step } = await boot();
    placeLine(a);
    run(step, ticks);
    return a.slice(); // copy out of backing memory
  }

  const first = await runAndSnapshot(500);
  const second = await runAndSnapshot(500);

  assert.ok(
    first[SHIPPED_BASE + PLATE] > 0,
    "line should be producing plates by the snapshot",
  );
  assert.deepEqual(
    second,
    first,
    "two fresh runs with the same world must end in identical memory",
  );
});

test("wrong input: a press expecting metal blocks plastic instead of producing or shipping a plate", async () => {
  const { a, step } = await boot();
  const x = 2;
  const y = 20;

  // Sorter primary (metal) goes east to a depot. Sorter secondary (plastic,
  // south) goes straight into the press, which only accepts metal.
  writeCell(a, x, y, SOURCE, EAST);
  writeCell(a, x + 1, y, BELT, EAST);
  writeCell(a, x + 2, y, SORTER, EAST);
  writeCell(a, x + 3, y, DEPOT, EAST); // drains the primary metal outlet
  writeCell(a, x + 2, y + 1, PRESS, EAST); // fed only the wrong input (plastic)
  writeCell(a, x + 3, y + 1, DEPOT, EAST); // press output depot

  run(step, 1000);

  assert.ok(
    shipped(a, METAL) > 0,
    "source and sorter should be running (metal reaches its exit depot)",
  );
  assert.equal(
    shipped(a, PLATE),
    0,
    "press must not turn a wrong input (plastic) into a plate",
  );
  assert.equal(
    shipped(a, PLASTIC),
    0,
    "wrong input must be blocked at the press, not passed through",
  );
  assert.equal(shipped(a, SCRAP), 0, "raw scrap must not reach a depot");
});

test(
  "benchmark: 10,000 belts remain fast to tick",
  { timeout: 30_000 },
  async (t) => {
    const { a, step } = await boot();

    // 100 independent east-bound rows, each with a source and 100 belts => 10,000 belts.
    // Keep everything inside the playable interior (raw coordinates 1..126).
    const ROWS = 100;
    const BELTS_PER_ROW = 100;
    for (let row = 0; row < ROWS; row++) {
      const y = 1 + row;
      writeCell(a, 1, y, SOURCE, EAST);
      for (let col = 0; col < BELTS_PER_ROW; col++) {
        writeCell(a, 2 + col, y, BELT, EAST);
      }
    }

    // Warm up so thousands of items are actually riding on the belts before timing.
    for (let y = 1; y <= 100; y++) writeCell(a, 102, y, DEPOT);
    run(step, 600);
    assert.ok(shipped(a, SCRAP) >= 900);

    const MEASURED_TICKS = 50;
    const start = performance.now();
    run(step, MEASURED_TICKS);
    const elapsedMs = performance.now() - start;

    t.diagnostic(
      `${MEASURED_TICKS} ticks over 10,000 belts: ${elapsedMs.toFixed(1)} ms total, ` +
        `${(elapsedMs / MEASURED_TICKS).toFixed(2)} ms/tick`,
    );
    assert.ok(
      elapsedMs < 3000,
      `${MEASURED_TICKS} ticks over 10,000 belts took ${elapsedMs.toFixed(1)} ms; expected under 3000 ms`,
    );
  },
);
test("divider balances lanes and bypasses a blocked outlet", async () => {
  const { a, step } = await boot();
  writeCell(a, 10, 10, SOURCE, EAST);
  writeCell(a, 11, 10, 12, EAST);
  writeCell(a, 12, 10, DEPOT, EAST);
  writeCell(a, 11, 11, DEPOT, EAST);
  run(step, 205);
  assert.equal(a[cellOffset(12, 10) + 8], 10);
  assert.equal(a[cellOffset(11, 11) + 8], 10);
  writeCell(a, 11, 11, 0, EAST);
  run(step, 100);
  assert.equal(a[cellOffset(12, 10) + 8], 20);
});
test("each two-input recipe consumes exactly one matched pair", async () => {
  const { a, step } = await boot();
  for (let k = 8; k <= 11; k++) {
    let o = cellOffset(10, k * 3);
    writeCell(a, 10, k * 3, k, EAST);
    writeCell(a, 11, k * 3, DEPOT, EAST);
    a[o + 5] = 2;
    run(step, 50);
    assert.equal(a[o + 8], 0);
    a[o + 6] = 1;
    run(step, 80);
    assert.equal(a[o + 8], 1);
    assert.equal(a[o + 5], 1);
    assert.equal(a[o + 6], 0);
    assert.equal(shipped(a, a[128 + k * 10 + 2]), 1);
  }
});
test("shift contracts require both products in the same minute", async () => {
  const { a, step } = await boot();
  a[2] = 7;
  a[16 + 8] = 10;
  run(step, 600);
  assert.equal(a[6], 0);
  a[16 + 6] = 15;
  run(step, 600);
  assert.equal(a[6], 0);
  a[16 + 8] = 10;
  a[16 + 6] = 15;
  run(step, 600);
  assert.equal(a[6], 1);
  assert.equal(a[1], 500);
});
test("overpass preserves cargo and isolates backpressure on both axes", async () => {
  const { a, step } = await boot();
  writeCell(a, 9, 10, SOURCE, EAST);
  writeCell(a, 10, 9, 14, SOUTH);
  writeCell(a, 10, 10, 13);
  writeCell(a, 11, 10, DEPOT);
  run(step, 205);
  assert.equal(shipped(a, SCRAP), 20);
  assert.equal(shipped(a, 5), 0);
  assert.equal(a[cellOffset(10, 10) + 11], 5);
  writeCell(a, 10, 11, DEPOT);
  run(step, 200);
  assert.equal(shipped(a, SCRAP), 40);
  assert.ok(shipped(a, 5) >= 24);
});
test("landmark accepts only active stage cargo, stops after completion and rewards once", async () => {
  let { a, step } = await boot();
  let site = cellOffset(12, 12);
  writeCell(a, 12, 12, 16);
  writeCell(a, 11, 12, 1);
  a[site - 16 + 2] = 1;
  run(step, 8);
  assert.equal(a[site + 5], 0);
  for (let [item, count] of JSON.parse(contentText).projects[0][3]) {
    for (let n = 0; n < count; n++) {
      a[site - 16 + 2] = item;
      run(step, 5);
    }
  }
  assert.equal(a[site + 8], 4);
  assert.equal(a[8], 1);
  assert.equal(a[1], 1000);
  a[site - 16 + 2] = 8;
  run(step, 8);
  assert.equal(a[8], 1);
  assert.equal(a[site - 16 + 2], 8);
});
test("a motor retrofit doubles a salvager throughput", async () => {
  const { a, step } = await boot();
  writeCell(a, 10, 10, SOURCE);
  writeCell(a, 11, 10, DEPOT);
  a[cellOffset(10, 10) + 14] = 1;
  run(step, 100);
  assert.equal(shipped(a, SCRAP), 20);
});
test("freight car keeps mixed cargo in order through terminal backpressure", async () => {
  const { a, step } = await boot();
  writeCell(a, 10, 10, 1);
  writeCell(a, 11, 10, 20);
  writeCell(a, 40, 50, 21);
  let belt = cellOffset(10, 10),
    terminal = cellOffset(40, 50);
  for (let id of [2, 3, 6, 7, 10, 8, 9, 5]) {
    a[belt + 2] = id;
    run(step, 5);
  }
  run(step, 100);
  assert.equal(a[terminal + 2], 2);
  assert.equal(a[803], 1);
  writeCell(a, 41, 50, DEPOT);
  for (let id of [2, 3, 6, 7, 10, 8, 9, 5]) {
    step();
    assert.equal(shipped(a, id), 1);
  }
  run(step, 20);
  assert.equal(a[801], 0);
});
test("research respects parts already committed to blueprints", async () => {
  const { a, research } = await create(JSON.parse(contentText), wasm);
  a[36] = 10;
  a[3] = 3;
  assert.equal(research(0), 0);
  a[36] = 11;
  assert.equal(research(0), 1);
  assert.equal(a[3], 11);
  assert.equal(research(0), 0);
});
test("filter separates plastic, overflow protects primary and reclaimer consumes pairs", async () => {
  const { a, step } = await boot();
  let i = cellOffset(10, 10);
  writeCell(a, 10, 10, 18);
  a[i + 15] = 3;
  writeCell(a, 11, 10, DEPOT);
  writeCell(a, 10, 11, 19);
  writeCell(a, 11, 11, DEPOT);
  for (let id of [2, 3, 3, 3]) {
    a[i + 2] = id;
    run(step, 5);
  }
  run(step, 25);
  assert.equal(shipped(a, 2), 1);
  assert.equal(shipped(a, 1), 1);
  assert.equal(a[i + 2048 + 5], 1);
  a[i] = 17;
  a[i + 2] = 3;
  run(step, 5);
  assert.equal(shipped(a, 3), 1);
  a[i + 16] = 0;
  a[i + 2] = 3;
  run(step, 30);
  assert.equal(shipped(a, 1), 2);
});
test("challenge yard records matched pairs without minting construction funds", async () => {
  const { a, step } = await boot();
  a[13] = 1;
  a[2] = 7;
  a[1] = 145;
  writeCell(a, 10, 10, 1);
  writeCell(a, 11, 10, DEPOT);
  for (let id of [4, 9, 4, 9, 9]) {
    a[cellOffset(10, 10) + 2] = id;
    run(step, 5);
  }
  run(step, 575);
  assert.equal(a[14], 2);
  assert.equal(a[1], 145);
  run(step, 600);
  assert.equal(a[6], 0);
  assert.equal(a[14], 2);
});
