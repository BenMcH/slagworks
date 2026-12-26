// Power mechanics for seeded yards.
// Run with: node --test tests/unit/power.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
import { generate } from "../../web/simulation/world.js";

const WIDTH = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;

// Cell kinds.
const DEPOT = 4;
const PRESS = 5;
const WIND_TURBINE = 22;
const PLASTIC_GENERATOR = 23;

// Directions and items.
const EAST = 0;
const METAL = 2;
const PLATE = 4;

// Cell record slots.
const OUTPUT = 2;
const PROGRESS = 4;
const INPUT_A = 5;
const CYCLES = 8;

const SHIPPED_BASE = 32;

const contentText = readFileSync(
  new URL("../../web/content.json", import.meta.url),
  "utf8",
);
const wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));

const shipped = (yardState, item) => yardState[SHIPPED_BASE + item];

/** Base index of the cell record at world coordinates (x, y). */
function offset(x, y) {
  assert.ok(
    Number.isInteger(x) &&
      Number.isInteger(y) &&
      Math.abs(x) <= 62 &&
      Math.abs(y) <= 62,
    `cell out of playable bounds: (${x}, ${y})`,
  );
  return GRID_BASE + ((64 + y) * WIDTH + (64 + x)) * CELL_STRIDE;
}

/** Write a cell record, clearing any previous runtime state. */
function place(yardState, x, y, kind, direction = EAST) {
  const cellOffset = offset(x, y);
  yardState[cellOffset] = kind;
  yardState[cellOffset + 1] = direction;
  for (let fieldIndex = 2; fieldIndex < 16; fieldIndex++)
    yardState[cellOffset + fieldIndex] = 0;
  return cellOffset;
}

function run(step, ticks) {
  for (let tickIndex = 0; tickIndex < ticks; tickIndex++) step();
}

/** Keep a press supplied with metal while testing a power source. */
function runWithMetal(step, yardState, press, ticks) {
  for (let tickIndex = 0; tickIndex < ticks; tickIndex++) {
    if (yardState[press + INPUT_A] < 3) yardState[press + INPUT_A] = 3;
    step();
  }
}

async function seededBoot(seed = 317) {
  const data = JSON.parse(contentText);
  const world = generate(data, seed);
  const yard = { ...data, ...world };
  const engine = await create(yard, wasm);
  return { ...engine, world };
}

async function unseededBoot() {
  return create(JSON.parse(contentText), wasm);
}

function assertClear(world, cells) {
  for (const [x, y] of cells) {
    assert.ok(
      !world.blocked.has(offset(x, y)),
      `test setup uses flooded tile (${x}, ${y})`,
    );
  }
}

/** Place an east-facing press at (x, y) with a depot directly after it. */
function placePressLine(yardState, world, x, y) {
  assertClear(world, [
    [x, y],
    [x + 1, y],
  ]);
  const press = place(yardState, x, y, PRESS, EAST);
  place(yardState, x + 1, y, DEPOT, EAST);
  return press;
}

test("seeded remote press with metal input cannot progress without power", async () => {
  const { a: yardState, step, world } = await seededBoot();
  const press = placePressLine(yardState, world, 12, 20);
  yardState[press + INPUT_A] = 1; // one metal

  run(step, 120);

  assert.equal(
    yardState[press + PROGRESS],
    0,
    "press progress should stay at 0 without power",
  );
  assert.equal(
    yardState[press + CYCLES],
    0,
    "press should not complete any cycles without power",
  );
  assert.equal(
    yardState[press + INPUT_A],
    1,
    "metal input should remain unconsumed without power",
  );
  assert.equal(
    yardState[press + OUTPUT],
    0,
    "press should not produce a plate without power",
  );
  assert.equal(
    shipped(yardState, PLATE),
    0,
    "no plates should ship without power",
  );
});

test("seeded remote press runs with a wind turbine within square radius 3", async () => {
  const { a: yardState, step, world } = await seededBoot();
  const press = placePressLine(yardState, world, 12, 20);
  // Corner of the square radius 3 around the press: |dx| = 3, |dy| = 3.
  assertClear(world, [[15, 23]]);
  place(yardState, 15, 23, WIND_TURBINE);
  yardState[press + INPUT_A] = 1;

  run(step, 100);

  assert.equal(
    yardState[press + CYCLES],
    1,
    "powered press should complete one cycle",
  );
  assert.equal(
    yardState[press + INPUT_A],
    0,
    "powered press should consume its metal input",
  );
  assert.equal(
    yardState[press + OUTPUT],
    0,
    "plate should leave the press for the depot",
  );
  assert.equal(
    shipped(yardState, PLATE),
    1,
    "powered press should ship one plate",
  );
});

test("wind turbine outside square radius 3 does not power a seeded remote press", async () => {
  const { a: yardState, step, world } = await seededBoot();
  const press = placePressLine(yardState, world, 12, 20);
  assertClear(world, [[16, 20]]);
  place(yardState, 16, 20, WIND_TURBINE); // dx = 4, outside radius 3
  yardState[press + INPUT_A] = 1;

  run(step, 100);

  assert.equal(
    yardState[press + PROGRESS],
    0,
    "press outside turbine radius 3 should not progress",
  );
  assert.equal(
    yardState[press + CYCLES],
    0,
    "press outside turbine radius 3 should not cycle",
  );
  assert.equal(
    yardState[press + INPUT_A],
    1,
    "press outside turbine radius 3 should keep its metal input",
  );
  assert.equal(
    shipped(yardState, PLATE),
    0,
    "press outside turbine radius 3 should ship no plates",
  );
});

test("seeded remote press stops after its wind turbine is removed", async () => {
  const { a: yardState, step, world } = await seededBoot();
  const press = placePressLine(yardState, world, 12, 20);
  assertClear(world, [[14, 20]]);
  place(yardState, 14, 20, WIND_TURBINE); // dx = 2, within radius 3
  yardState[press + INPUT_A] = 1;

  run(step, 40);
  assert.equal(
    shipped(yardState, PLATE),
    1,
    "press should ship a plate while the turbine is present",
  );
  const cyclesBefore = yardState[press + CYCLES];

  // Remove the turbine and offer more metal.
  place(yardState, 14, 20, 0);
  yardState[press + INPUT_A] = 1;

  run(step, 120);

  assert.equal(
    shipped(yardState, PLATE),
    1,
    "press should stop shipping plates after turbine removal",
  );
  assert.equal(
    yardState[press + CYCLES],
    cyclesBefore,
    "press should not complete more cycles after turbine removal",
  );
  assert.equal(
    yardState[press + PROGRESS],
    0,
    "press should not progress after turbine removal",
  );
  assert.equal(
    yardState[press + INPUT_A],
    1,
    "press should leave the new metal input unconsumed after turbine removal",
  );
});

test("plastic generator consumes one plastic and powers a remote press for 100 ticks", async () => {
  const { a: yardState, step, world } = await seededBoot();
  const press = placePressLine(yardState, world, 14, 20);
  assertClear(world, [[20, 20]]);
  const generator = place(yardState, 20, 20, PLASTIC_GENERATOR); // dx = 6 from press
  yardState[generator + INPUT_A] = 1; // one plastic

  step();
  assert.equal(
    yardState[generator + INPUT_A],
    0,
    "generator should consume one plastic from slot +5",
  );

  runWithMetal(step, yardState, press, 99); // 100 ticks total since activation
  assert.equal(
    shipped(yardState, PLATE),
    4,
    "press should complete four 22-tick cycles during 100 powered ticks",
  );
  assert.equal(
    yardState[press + CYCLES],
    4,
    "press should have four cycles after 100 ticks",
  );

  runWithMetal(step, yardState, press, 30); // ticks 101-130: power has expired
  assert.equal(
    shipped(yardState, PLATE),
    4,
    "press should stop after the 100-tick power window expires",
  );
  assert.equal(
    yardState[press + CYCLES],
    4,
    "press should not complete a fifth cycle without power",
  );

  // Refilling the generator should consume the next plastic and resume power.
  yardState[generator + INPUT_A] = 1;
  runWithMetal(step, yardState, press, 30);
  assert.equal(
    yardState[generator + INPUT_A],
    0,
    "generator should consume the refilled plastic",
  );
  assert.ok(
    shipped(yardState, PLATE) >= 5,
    "press should resume shipping plates after refilling the generator",
  );
});

test("plastic generator outside square radius 6 does not power a remote press", async () => {
  const { a: yardState, step, world } = await seededBoot();
  const press = placePressLine(yardState, world, 13, 20);
  assertClear(world, [[20, 20]]);
  const generator = place(yardState, 20, 20, PLASTIC_GENERATOR); // dx = 7 from press
  yardState[press + INPUT_A] = 1;
  yardState[generator + INPUT_A] = 1;

  run(step, 120);

  assert.equal(
    yardState[generator + INPUT_A],
    0,
    "generator should still consume its plastic",
  );
  assert.equal(
    yardState[press + PROGRESS],
    0,
    "press outside generator radius 6 should not progress",
  );
  assert.equal(
    yardState[press + CYCLES],
    0,
    "press outside generator radius 6 should not cycle",
  );
  assert.equal(
    yardState[press + INPUT_A],
    1,
    "press outside generator radius 6 should keep its metal input",
  );
  assert.equal(
    shipped(yardState, PLATE),
    0,
    "press outside generator radius 6 should ship no plates",
  );
});

test("unseeded remote press needs no power", async () => {
  const { a: yardState, step } = await unseededBoot();
  const press = place(yardState, 12, 20, PRESS, EAST);
  place(yardState, 13, 20, DEPOT, EAST);
  yardState[press + INPUT_A] = 1; // one metal

  run(step, 100);

  assert.equal(
    yardState[press + CYCLES],
    1,
    "unseeded press should complete a cycle without power",
  );
  assert.equal(
    yardState[press + INPUT_A],
    0,
    "unseeded press should consume its metal input",
  );
  assert.equal(
    shipped(yardState, PLATE),
    1,
    "unseeded remote press should ship a plate without power",
  );
});
test("starter microgrid ends four tiles from origin", async () => {
  const { a: yardState, step } = await seededBoot();
  for (const x of [4, 5]) {
    const powerGrid = 1024 + (64 * 128 + 64 + x) * 16;
    yardState[powerGrid] = 5;
    yardState[powerGrid + INPUT_A] = 1;
  }
  step();
  assert.equal(yardState[1024 + (64 * 128 + 68) * 16 + 4], 1);
  assert.equal(yardState[1024 + (64 * 128 + 69) * 16 + 4], 0);
});

test("paused construction updates coverage without advancing fuel or time", async () => {
  const data = JSON.parse(contentText);
  Object.assign(data, generate(data, 317));
  const {
    a: yardState,
    power,
    refreshGrid,
  } = await create(
    data,
    readFileSync(new URL("../../web/sim.wasm", import.meta.url)),
  );
  const tile = 64 * 128 + 74,
    cellOffset = 1024 + tile * 16;
  yardState[cellOffset] = 22;
  refreshGrid();
  assert.equal(power[tile + 3], 1);
  assert.equal(power[tile + 4], 0);
  yardState[cellOffset] = 23;
  yardState[cellOffset + 4] = 50;
  yardState[cellOffset + 5] = 2;
  refreshGrid();
  assert.equal(power[tile + 6], 1);
  assert.deepEqual(
    [yardState[0], yardState[cellOffset + 4], yardState[cellOffset + 5]],
    [0, 50, 2],
  );
  yardState[cellOffset] = 0;
  refreshGrid();
  assert.equal(power[tile], 0);
});
