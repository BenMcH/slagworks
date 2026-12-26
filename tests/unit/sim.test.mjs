// Acceptance tests for the Slagworks simulation.
// Run with: node --test tests/unit/sim.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { create } from "../../web/simulation/engine.js";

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

const contentText = readFileSync(
  new URL("../../web/content.json", import.meta.url),
  "utf8",
);
const wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));

/** Total shipped counter for an item: a[32 + itemId]. */
const shipped = (yardState, item) => yardState[SHIPPED_BASE + item];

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
function writeCell(yardState, x, y, kind, direction = EAST) {
  const recordOffset = cellOffset(x, y);
  yardState[recordOffset] = kind;
  yardState[recordOffset + 1] = direction;
  yardState[recordOffset + 2] = 0;
  yardState[recordOffset + 3] = 0;
  yardState[recordOffset + 4] = 0;
  yardState[recordOffset + 5] = 0;
  yardState[recordOffset + 6] = 0;
}

async function boot() {
  const { a: yardState, step } = await create(JSON.parse(contentText), wasm);
  assert.ok(
    yardState instanceof Uint32Array,
    "create() should expose `a` as a Uint32Array",
  );
  assert.equal(
    typeof step,
    "function",
    "create() should expose a step() function",
  );
  return { a: yardState, step };
}

function run(step, ticks) {
  for (let tickIndex = 0; tickIndex < ticks; tickIndex++) step();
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
  yardState,
  { x = 2, y = 24, mainDepot = true, secondaryDepot = true } = {},
) {
  writeCell(yardState, x, y, SOURCE, EAST);
  writeCell(yardState, x + 1, y, BELT, EAST);
  writeCell(yardState, x + 2, y, SORTER, EAST);
  writeCell(yardState, x + 3, y, PRESS, EAST);
  if (mainDepot) writeCell(yardState, x + 4, y, DEPOT, EAST);
  if (secondaryDepot) writeCell(yardState, x + 2, y + 1, DEPOT, SOUTH);
  return {
    mainDepot: { x: x + 4, y },
    secondaryDepot: { x: x + 2, y: y + 1 },
  };
}

test("create(): cells and shipped counters start zeroed, recipes excepted", async () => {
  const { a: yardState } = await boot();

  assert.ok(
    yardState.length >= GRID_END,
    `a should be large enough for the 128x128 cell grid (need >= ${GRID_END}, got ${yardState.length})`,
  );

  for (const item of [SCRAP, METAL, PLASTIC, PLATE]) {
    assert.equal(
      shipped(yardState, item),
      0,
      `shipped counter for item ${item} should start at 0`,
    );
  }

  const grid = yardState.subarray(GRID_BASE, GRID_END);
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
  const { a: yardState, step } = await boot();
  placeLine(yardState, { mainDepot: true, secondaryDepot: true });

  run(step, 1000);

  assert.ok(
    shipped(yardState, PLATE) > 0,
    "press should ship plates into the main depot",
  );
  assert.ok(
    shipped(yardState, PLASTIC) > 0,
    "sorter secondary (south) should drain plastic into its depot",
  );
  assert.equal(
    shipped(yardState, SCRAP),
    0,
    "raw scrap should be converted, not shipped",
  );
  assert.equal(
    shipped(yardState, METAL),
    0,
    "metal should be pressed into plates, not shipped",
  );
});

test("jam/unjam over 1000 steps: missing secondary depot backs up the sorter, adding it resumes plates", async () => {
  const { a: yardState, step } = await boot();
  const cells = placeLine(yardState, {
    mainDepot: true,
    secondaryDepot: false,
  });

  // Let the un-sinked plastic side jam the sorter.
  run(step, 1000);
  const stalledAt = shipped(yardState, PLATE);

  // Still jammed after another 1000 steps: no more plates can get through.
  run(step, 1000);
  assert.equal(
    shipped(yardState, PLATE),
    stalledAt,
    "with the sorter secondary (plastic, south) output blocked, plate shipping should stop",
  );

  // Give the plastic somewhere to go; the backed-up line should clear and run again.
  writeCell(
    yardState,
    cells.secondaryDepot.x,
    cells.secondaryDepot.y,
    DEPOT,
    SOUTH,
  );
  run(step, 1000);

  assert.ok(
    shipped(yardState, PLATE) > stalledAt,
    "adding the missing secondary depot south of the sorter should unjam the line",
  );
  assert.ok(
    shipped(yardState, PLASTIC) > 0,
    "plastic should now reach its south depot and count as shipped",
  );
});

test("jam/unjam over 1000 steps: missing main depot ships nothing, adding it starts shipping", async () => {
  const { a: yardState, step } = await boot();
  const cells = placeLine(yardState, {
    mainDepot: false,
    secondaryDepot: true,
  });

  run(step, 1000);
  assert.equal(
    shipped(yardState, PLATE),
    0,
    "without a depot after the press, no plates can ship",
  );

  writeCell(yardState, cells.mainDepot.x, cells.mainDepot.y, DEPOT, EAST);
  run(step, 1000);

  assert.ok(
    shipped(yardState, PLATE) > 0,
    "adding the missing main depot east of the press should resume shipping",
  );
});

test("determinism: a fresh restart reproduces the exact same state", async () => {
  async function runAndSnapshot(ticks) {
    const { a: yardState, step } = await boot();
    placeLine(yardState);
    run(step, ticks);
    return yardState.slice(); // copy out of backing memory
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
  const { a: yardState, step } = await boot();
  const x = 2;
  const y = 20;

  // Sorter primary (metal) goes east to a depot. Sorter secondary (plastic,
  // south) goes straight into the press, which only accepts metal.
  writeCell(yardState, x, y, SOURCE, EAST);
  writeCell(yardState, x + 1, y, BELT, EAST);
  writeCell(yardState, x + 2, y, SORTER, EAST);
  writeCell(yardState, x + 3, y, DEPOT, EAST); // drains the primary metal outlet
  writeCell(yardState, x + 2, y + 1, PRESS, EAST); // fed only the wrong input (plastic)
  writeCell(yardState, x + 3, y + 1, DEPOT, EAST); // press output depot

  run(step, 1000);

  assert.ok(
    shipped(yardState, METAL) > 0,
    "source and sorter should be running (metal reaches its exit depot)",
  );
  assert.equal(
    shipped(yardState, PLATE),
    0,
    "press must not turn a wrong input (plastic) into a plate",
  );
  assert.equal(
    shipped(yardState, PLASTIC),
    0,
    "wrong input must be blocked at the press, not passed through",
  );
  assert.equal(
    shipped(yardState, SCRAP),
    0,
    "raw scrap must not reach a depot",
  );
});

test(
  "benchmark: 10,000 belts remain fast to tick",
  { timeout: 30_000 },
  async (tickIndex) => {
    const { a: yardState, step } = await boot();

    // 100 independent east-bound rows, each with a source and 100 belts => 10,000 belts.
    // Keep everything inside the playable interior (raw coordinates 1..126).
    const ROWS = 100;
    const BELTS_PER_ROW = 100;
    for (let row = 0; row < ROWS; row++) {
      const y = 1 + row;
      writeCell(yardState, 1, y, SOURCE, EAST);
      for (let col = 0; col < BELTS_PER_ROW; col++) {
        writeCell(yardState, 2 + col, y, BELT, EAST);
      }
    }

    // Warm up so thousands of items are actually riding on the belts before timing.
    for (let y = 1; y <= 100; y++) writeCell(yardState, 102, y, DEPOT);
    run(step, 600);
    assert.ok(shipped(yardState, SCRAP) >= 900);

    const MEASURED_TICKS = 50;
    const start = performance.now();
    run(step, MEASURED_TICKS);
    const elapsedMs = performance.now() - start;

    tickIndex.diagnostic(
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
  const { a: yardState, step } = await boot();
  writeCell(yardState, 10, 10, SOURCE, EAST);
  writeCell(yardState, 11, 10, 12, EAST);
  writeCell(yardState, 12, 10, DEPOT, EAST);
  writeCell(yardState, 11, 11, DEPOT, EAST);
  run(step, 205);
  assert.equal(yardState[cellOffset(12, 10) + 8], 10);
  assert.equal(yardState[cellOffset(11, 11) + 8], 10);
  writeCell(yardState, 11, 11, 0, EAST);
  run(step, 100);
  assert.equal(yardState[cellOffset(12, 10) + 8], 20);
});
test("each two-input recipe consumes exactly one matched pair", async () => {
  const { a: yardState, step } = await boot();
  for (let machineType = 8; machineType <= 11; machineType++) {
    let recordOffset = cellOffset(10, machineType * 3);
    writeCell(yardState, 10, machineType * 3, machineType, EAST);
    writeCell(yardState, 11, machineType * 3, DEPOT, EAST);
    yardState[recordOffset + 5] = 2;
    run(step, 50);
    assert.equal(yardState[recordOffset + 8], 0);
    yardState[recordOffset + 6] = 1;
    run(step, 80);
    assert.equal(yardState[recordOffset + 8], 1);
    assert.equal(yardState[recordOffset + 5], 1);
    assert.equal(yardState[recordOffset + 6], 0);
    assert.equal(shipped(yardState, yardState[128 + machineType * 10 + 2]), 1);
  }
});
test("shift contracts require both products in the same minute", async () => {
  const { a: yardState, step } = await boot();
  yardState[2] = 7;
  yardState[16 + 8] = 10;
  run(step, 600);
  assert.equal(yardState[6], 0);
  yardState[16 + 6] = 15;
  run(step, 600);
  assert.equal(yardState[6], 0);
  yardState[16 + 8] = 10;
  yardState[16 + 6] = 15;
  run(step, 600);
  assert.equal(yardState[6], 1);
  assert.equal(yardState[1], 500);
});
test("overpass preserves cargo and isolates backpressure on both axes", async () => {
  const { a: yardState, step } = await boot();
  writeCell(yardState, 9, 10, SOURCE, EAST);
  writeCell(yardState, 10, 9, 14, SOUTH);
  writeCell(yardState, 10, 10, 13);
  writeCell(yardState, 11, 10, DEPOT);
  run(step, 205);
  assert.equal(shipped(yardState, SCRAP), 20);
  assert.equal(shipped(yardState, 5), 0);
  assert.equal(yardState[cellOffset(10, 10) + 11], 5);
  writeCell(yardState, 10, 11, DEPOT);
  run(step, 200);
  assert.equal(shipped(yardState, SCRAP), 40);
  assert.ok(shipped(yardState, 5) >= 24);
});
test("landmark accepts only active stage cargo, stops after completion and rewards once", async () => {
  let { a: yardState, step } = await boot();
  let site = cellOffset(12, 12);
  writeCell(yardState, 12, 12, 16);
  writeCell(yardState, 11, 12, 1);
  yardState[site - 16 + 2] = 1;
  run(step, 8);
  assert.equal(yardState[site + 5], 0);
  for (let [item, count] of JSON.parse(contentText).projects[0][3]) {
    for (let index = 0; index < count; index++) {
      yardState[site - 16 + 2] = item;
      run(step, 5);
    }
  }
  assert.equal(yardState[site + 8], 4);
  assert.equal(yardState[8], 1);
  assert.equal(yardState[1], 1000);
  yardState[site - 16 + 2] = 8;
  run(step, 8);
  assert.equal(yardState[8], 1);
  assert.equal(yardState[site - 16 + 2], 8);
});
test("a motor retrofit doubles a salvager throughput", async () => {
  const { a: yardState, step } = await boot();
  writeCell(yardState, 10, 10, SOURCE);
  writeCell(yardState, 11, 10, DEPOT);
  yardState[cellOffset(10, 10) + 14] = 1;
  run(step, 100);
  assert.equal(shipped(yardState, SCRAP), 20);
});
test("freight car keeps mixed cargo in order through terminal backpressure", async () => {
  const { a: yardState, step } = await boot();
  writeCell(yardState, 10, 10, 1);
  writeCell(yardState, 11, 10, 20);
  writeCell(yardState, 40, 50, 21);
  let belt = cellOffset(10, 10),
    terminal = cellOffset(40, 50);
  for (let id of [2, 3, 6, 7, 10, 8, 9, 5]) {
    yardState[belt + 2] = id;
    run(step, 5);
  }
  run(step, 100);
  assert.equal(yardState[terminal + 2], 2);
  assert.equal(yardState[803], 1);
  writeCell(yardState, 41, 50, DEPOT);
  for (let id of [2, 3, 6, 7, 10, 8, 9, 5]) {
    step();
    assert.equal(shipped(yardState, id), 1);
  }
  run(step, 20);
  assert.equal(yardState[801], 0);
});
test("research respects parts already committed to blueprints", async () => {
  const { a: yardState, research } = await create(
    JSON.parse(contentText),
    wasm,
  );
  yardState[36] = 10;
  yardState[3] = 3;
  assert.equal(research(0), 0);
  yardState[36] = 11;
  assert.equal(research(0), 1);
  assert.equal(yardState[3], 11);
  assert.equal(research(0), 0);
});
test("filter separates plastic, overflow protects primary and reclaimer consumes pairs", async () => {
  const { a: yardState, step } = await boot();
  let filterOffset = cellOffset(10, 10);
  writeCell(yardState, 10, 10, 18);
  yardState[filterOffset + 15] = 3;
  writeCell(yardState, 11, 10, DEPOT);
  writeCell(yardState, 10, 11, 19);
  writeCell(yardState, 11, 11, DEPOT);
  for (let id of [2, 3, 3, 3]) {
    yardState[filterOffset + 2] = id;
    run(step, 5);
  }
  run(step, 25);
  assert.equal(shipped(yardState, 2), 1);
  assert.equal(shipped(yardState, 1), 1);
  assert.equal(yardState[filterOffset + 2048 + 5], 1);
  yardState[filterOffset] = 17;
  yardState[filterOffset + 2] = 3;
  run(step, 5);
  assert.equal(shipped(yardState, 3), 1);
  yardState[filterOffset + 16] = 0;
  yardState[filterOffset + 2] = 3;
  run(step, 30);
  assert.equal(shipped(yardState, 1), 2);
});
test("challenge yard records matched pairs without minting construction funds", async () => {
  const { a: yardState, step } = await boot();
  yardState[13] = 1;
  yardState[2] = 7;
  yardState[1] = 145;
  writeCell(yardState, 10, 10, 1);
  writeCell(yardState, 11, 10, DEPOT);
  for (let id of [4, 9, 4, 9, 9]) {
    yardState[cellOffset(10, 10) + 2] = id;
    run(step, 5);
  }
  run(step, 575);
  assert.equal(yardState[14], 2);
  assert.equal(yardState[1], 145);
  run(step, 600);
  assert.equal(yardState[6], 0);
  assert.equal(yardState[14], 2);
});
