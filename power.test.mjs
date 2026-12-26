// Power mechanics for seeded yards.
// Run with: node --test power.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";
import { generate } from "./world.js";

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
  new URL("./content.json", import.meta.url),
  "utf8",
);
const wasm = readFileSync(new URL("./sim.wasm", import.meta.url));

const shipped = (a, item) => a[SHIPPED_BASE + item];

/** Base index of the cell record at world coordinates (x, y). */
function offset(x, y) {
  assert.ok(
    Number.isInteger(x) && Number.isInteger(y) && Math.abs(x) <= 62 && Math.abs(y) <= 62,
    `cell out of playable bounds: (${x}, ${y})`,
  );
  return GRID_BASE + ((64 + y) * WIDTH + (64 + x)) * CELL_STRIDE;
}

/** Write a cell record, clearing any previous runtime state. */
function place(a, x, y, kind, direction = EAST) {
  const o = offset(x, y);
  a[o] = kind;
  a[o + 1] = direction;
  for (let i = 2; i < 16; i++) a[o + i] = 0;
  return o;
}

function run(step, ticks) {
  for (let i = 0; i < ticks; i++) step();
}

/** Keep a press supplied with metal while testing a power source. */
function runWithMetal(step, a, press, ticks) {
  for (let i = 0; i < ticks; i++) {
    if (a[press + INPUT_A] < 3) a[press + INPUT_A] = 3;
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
function placePressLine(a, world, x, y) {
  assertClear(world, [
    [x, y],
    [x + 1, y],
  ]);
  const press = place(a, x, y, PRESS, EAST);
  place(a, x + 1, y, DEPOT, EAST);
  return press;
}

test("seeded remote press with metal input cannot progress without power", async () => {
  const { a, step, world } = await seededBoot();
  const press = placePressLine(a, world, 12, 20);
  a[press + INPUT_A] = 1; // one metal

  run(step, 120);

  assert.equal(a[press + PROGRESS], 0, "press progress should stay at 0 without power");
  assert.equal(a[press + CYCLES], 0, "press should not complete any cycles without power");
  assert.equal(a[press + INPUT_A], 1, "metal input should remain unconsumed without power");
  assert.equal(a[press + OUTPUT], 0, "press should not produce a plate without power");
  assert.equal(shipped(a, PLATE), 0, "no plates should ship without power");
});

test("seeded remote press runs with a wind turbine within square radius 3", async () => {
  const { a, step, world } = await seededBoot();
  const press = placePressLine(a, world, 12, 20);
  // Corner of the square radius 3 around the press: |dx| = 3, |dy| = 3.
  assertClear(world, [[15, 23]]);
  place(a, 15, 23, WIND_TURBINE);
  a[press + INPUT_A] = 1;

  run(step, 100);

  assert.equal(a[press + CYCLES], 1, "powered press should complete one cycle");
  assert.equal(a[press + INPUT_A], 0, "powered press should consume its metal input");
  assert.equal(a[press + OUTPUT], 0, "plate should leave the press for the depot");
  assert.equal(shipped(a, PLATE), 1, "powered press should ship one plate");
});

test("wind turbine outside square radius 3 does not power a seeded remote press", async () => {
  const { a, step, world } = await seededBoot();
  const press = placePressLine(a, world, 12, 20);
  assertClear(world, [[16, 20]]);
  place(a, 16, 20, WIND_TURBINE); // dx = 4, outside radius 3
  a[press + INPUT_A] = 1;

  run(step, 100);

  assert.equal(a[press + PROGRESS], 0, "press outside turbine radius 3 should not progress");
  assert.equal(a[press + CYCLES], 0, "press outside turbine radius 3 should not cycle");
  assert.equal(a[press + INPUT_A], 1, "press outside turbine radius 3 should keep its metal input");
  assert.equal(shipped(a, PLATE), 0, "press outside turbine radius 3 should ship no plates");
});

test("seeded remote press stops after its wind turbine is removed", async () => {
  const { a, step, world } = await seededBoot();
  const press = placePressLine(a, world, 12, 20);
  assertClear(world, [[14, 20]]);
  place(a, 14, 20, WIND_TURBINE); // dx = 2, within radius 3
  a[press + INPUT_A] = 1;

  run(step, 40);
  assert.equal(shipped(a, PLATE), 1, "press should ship a plate while the turbine is present");
  const cyclesBefore = a[press + CYCLES];

  // Remove the turbine and offer more metal.
  place(a, 14, 20, 0);
  a[press + INPUT_A] = 1;

  run(step, 120);

  assert.equal(shipped(a, PLATE), 1, "press should stop shipping plates after turbine removal");
  assert.equal(a[press + CYCLES], cyclesBefore, "press should not complete more cycles after turbine removal");
  assert.equal(a[press + PROGRESS], 0, "press should not progress after turbine removal");
  assert.equal(a[press + INPUT_A], 1, "press should leave the new metal input unconsumed after turbine removal");
});

test("plastic generator consumes one plastic and powers a remote press for 100 ticks", async () => {
  const { a, step, world } = await seededBoot();
  const press = placePressLine(a, world, 14, 20);
  assertClear(world, [[20, 20]]);
  const generator = place(a, 20, 20, PLASTIC_GENERATOR); // dx = 6 from press
  a[generator + INPUT_A] = 1; // one plastic

  step();
  assert.equal(a[generator + INPUT_A], 0, "generator should consume one plastic from slot +5");

  runWithMetal(step, a, press, 99); // 100 ticks total since activation
  assert.equal(shipped(a, PLATE), 4, "press should complete four 22-tick cycles during 100 powered ticks");
  assert.equal(a[press + CYCLES], 4, "press should have four cycles after 100 ticks");

  runWithMetal(step, a, press, 30); // ticks 101-130: power has expired
  assert.equal(shipped(a, PLATE), 4, "press should stop after the 100-tick power window expires");
  assert.equal(a[press + CYCLES], 4, "press should not complete a fifth cycle without power");

  // Refilling the generator should consume the next plastic and resume power.
  a[generator + INPUT_A] = 1;
  runWithMetal(step, a, press, 30);
  assert.equal(a[generator + INPUT_A], 0, "generator should consume the refilled plastic");
  assert.ok(shipped(a, PLATE) >= 5, "press should resume shipping plates after refilling the generator");
});

test("plastic generator outside square radius 6 does not power a remote press", async () => {
  const { a, step, world } = await seededBoot();
  const press = placePressLine(a, world, 13, 20);
  assertClear(world, [[20, 20]]);
  const generator = place(a, 20, 20, PLASTIC_GENERATOR); // dx = 7 from press
  a[press + INPUT_A] = 1;
  a[generator + INPUT_A] = 1;

  run(step, 120);

  assert.equal(a[generator + INPUT_A], 0, "generator should still consume its plastic");
  assert.equal(a[press + PROGRESS], 0, "press outside generator radius 6 should not progress");
  assert.equal(a[press + CYCLES], 0, "press outside generator radius 6 should not cycle");
  assert.equal(a[press + INPUT_A], 1, "press outside generator radius 6 should keep its metal input");
  assert.equal(shipped(a, PLATE), 0, "press outside generator radius 6 should ship no plates");
});

test("unseeded remote press needs no power", async () => {
  const { a, step } = await unseededBoot();
  const press = place(a, 12, 20, PRESS, EAST);
  place(a, 13, 20, DEPOT, EAST);
  a[press + INPUT_A] = 1; // one metal

  run(step, 100);

  assert.equal(a[press + CYCLES], 1, "unseeded press should complete a cycle without power");
  assert.equal(a[press + INPUT_A], 0, "unseeded press should consume its metal input");
  assert.equal(shipped(a, PLATE), 1, "unseeded remote press should ship a plate without power");
});
test('starter microgrid ends four tiles from origin',async()=>{
 const {a,step}=await seededBoot()
 for(const x of [4,5]){
 const p=1024+(64*128+64+x)*16
 a[p]=5;a[p+INPUT_A]=1
 }
 step()
 assert.equal(a[1024+(64*128+68)*16+4],1)
 assert.equal(a[1024+(64*128+69)*16+4],0)
})

test("paused construction updates coverage without advancing fuel or time", async () => {
  const data = JSON.parse(contentText);
  Object.assign(data, generate(data, 317));
  const { a, power, refreshGrid } = await create(
    data,
    readFileSync("sim.wasm"),
  );
  const tile = 64 * 128 + 74,
    i = 1024 + tile * 16;
  a[i] = 22;
  refreshGrid();
  assert.equal(power[tile + 3], 1);
  assert.equal(power[tile + 4], 0);
  a[i] = 23;
  a[i + 4] = 50;
  a[i + 5] = 2;
  refreshGrid();
  assert.equal(power[tile + 6], 1);
  assert.deepEqual([a[0], a[i + 4], a[i + 5]], [0, 50, 2]);
  a[i] = 0;
  refreshGrid();
  assert.equal(power[tile], 0);
});
