// Acceptance tests for the Slagworks simulation.
// Run with: node --test sim.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { create } from './engine.js';

const WIDTH = 128;
const HEIGHT = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;
const GRID_END = GRID_BASE + WIDTH * HEIGHT * CELL_STRIDE;

// Cell kinds.
const BELT = 1;
const SOURCE = 2;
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

const contentText = readFileSync('content.json', 'utf8');
const wasm = readFileSync('sim.wasm');

/** Total shipped counter for an item: a[32 + itemId]. */
const shipped = (a, item) => a[SHIPPED_BASE + item];

/** Base index of the 16-u32 cell record at (x, y). */
function cellOffset(x, y) {
  assert.ok(
    Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT,
    `cell out of bounds: (${x}, ${y})`,
  );
  return GRID_BASE + (y * WIDTH + x) * CELL_STRIDE;
}

/**
 * Write a cell record:
 * [kind, direction, outputItem, secondaryItem, progress, inputCountA, inputCountB].
 */
function writeCell(a, x, y, kind, direction = EAST, outputItem = 0, secondaryItem = 0) {
  const o = cellOffset(x, y);
  a[o] = kind;
  a[o + 1] = direction;
  a[o + 2] = outputItem;
  a[o + 3] = secondaryItem;
  a[o + 4] = 0;
  a[o + 5] = 0;
  a[o + 6] = 0;
}

async function boot() {
  const { a, step } = await create(JSON.parse(contentText), wasm);
  assert.ok(a instanceof Uint32Array, 'create() should expose `a` as a Uint32Array');
  assert.equal(typeof step, 'function', 'create() should expose a step() function');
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
 *                                     v (secondary, south)
 *                              depot(x+2,y+1)
 *
 * The source emits scrap. The sorter sends metal
 * east to the plate press and plastic south to its own depot.
 */
function placeLine(a, { x = 2, y = 24, mainDepot = true, secondaryDepot = true } = {}) {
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

test('create(): cells and shipped counters start zeroed, recipes excepted', async () => {
  const { a } = await boot();

  assert.ok(
    a.length >= GRID_END,
    `a should be large enough for the 128x128 cell grid (need >= ${GRID_END}, got ${a.length})`,
  );

  for (const item of [SCRAP, METAL, PLASTIC, PLATE]) {
    assert.equal(shipped(a, item), 0, `shipped counter for item ${item} should start at 0`);
  }

  const grid = a.subarray(GRID_BASE, GRID_END);
  const dirty = grid.findIndex((value) => value !== 0);
  assert.equal(
    dirty,
    -1,
    dirty === -1 ? '' : `cell memory should start zeroed, found ${grid[dirty]} at a[${GRID_BASE + dirty}]`,
  );
});

test('line: source -> belt -> sorter -> press -> depot ships plates and sorts plastic south', async () => {
  const { a, step } = await boot();
  placeLine(a, { mainDepot: true, secondaryDepot: true });

  run(step, 1000);

  assert.ok(shipped(a, PLATE) > 0, 'press should ship plates into the main depot');
  assert.ok(shipped(a, PLASTIC) > 0, 'sorter should ship plastic south into the secondary depot');
  assert.equal(shipped(a, SCRAP), 0, 'raw scrap should be consumed by the press, not shipped');
  assert.equal(shipped(a, METAL), 0, 'no metal should be shipped by this line');
});

test('jam/unjam over 1000 steps: missing secondary depot backs up the line, adding it resumes shipping', async () => {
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
    'with the sorter secondary (plastic, south) output blocked, plate shipping should stop',
  );

  // Give the plastic somewhere to go; the backed-up line should clear and run again.
  writeCell(a, cells.secondaryDepot.x, cells.secondaryDepot.y, DEPOT, SOUTH);
  run(step, 1000);

  assert.ok(
    shipped(a, PLATE) > stalledAt,
    'adding the missing secondary depot south of the sorter should unjam the line',
  );
  assert.ok(shipped(a, PLASTIC) > 0, 'plastic should now reach its south depot and count as shipped');
});

test('jam/unjam over 1000 steps: missing main depot ships nothing, adding it starts shipping', async () => {
  const { a, step } = await boot();
  const cells = placeLine(a, { mainDepot: false, secondaryDepot: true });

  run(step, 1000);
  assert.equal(shipped(a, PLATE), 0, 'without a depot after the press, no plates can ship');

  writeCell(a, cells.mainDepot.x, cells.mainDepot.y, DEPOT, EAST);
  run(step, 1000);

  assert.ok(shipped(a, PLATE) > 0, 'adding the missing main depot east of the press should resume shipping');
});

test('determinism: a fresh restart reproduces the exact same state', async () => {
  async function runAndSnapshot(ticks) {
    const { a, step } = await boot();
    placeLine(a);
    run(step, ticks);
    return a.slice(); // copy out of backing memory
  }

  const first = await runAndSnapshot(500);
  const second = await runAndSnapshot(500);

  assert.ok(first[SHIPPED_BASE + PLATE] > 0, 'line should be producing plates by the snapshot');
  assert.deepEqual(second, first, 'two fresh runs with the same world must end in identical memory');
});

test('wrong input: a plate press blocks plastic instead of producing or shipping a plate', async () => {
  const { a, step } = await boot();
  const x = 2;
  const y = 24;

  // Route the actual plastic outlet south into a press.
  writeCell(a, x, y, SOURCE);
  writeCell(a, x+1, y, SORTER);
  writeCell(a, x+2, y, DEPOT);
  writeCell(a, x+1, y+1, PRESS, SOUTH);
  writeCell(a, x+1, y+2, DEPOT);
  run(step, 1000);
  assert.equal(shipped(a, METAL),1);
  assert.equal(a[cellOffset(x+1,y)+3],PLASTIC);
  assert.equal(shipped(a, PLATE), 0, 'press must not turn a wrong input (plastic) into a plate');
  assert.equal(shipped(a, PLASTIC), 0, 'wrong input must be blocked at the press, not passed through to the depot');
});

test('benchmark: 10,000 belts remain fast to tick', { timeout: 30_000 }, async (t) => {
  const { a, step } = await boot();

  // 100 independent east-bound rows, each with a source and 100 belts => 10,000 belts.
  const ROWS = 100;
  const BELTS_PER_ROW = 100;
  for (let y = 2; y < ROWS+2; y++) {
    writeCell(a, 2, y, SOURCE, EAST);
    for (let x = 0; x < BELTS_PER_ROW; x++) {
      writeCell(a, 3 + x, y, BELT, EAST);
    }
  }

  // Warm up so items are actually riding on the belts before timing.
  for(let y=2;y<102;y++)writeCell(a,103,y,DEPOT);
  run(step, 600);
  assert.ok(shipped(a,SCRAP)>=900);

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
});
