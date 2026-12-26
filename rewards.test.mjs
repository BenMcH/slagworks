// District reward tests for the Slagworks simulation.
// Run with: node --test rewards.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";

const WIDTH = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;
const UNFINISHED = 3;
const RESTORED = 4;

const readContent = () =>
  JSON.parse(readFileSync(new URL("./content.json", import.meta.url), "utf8"));
const wasm = readFileSync(new URL("./sim.wasm", import.meta.url));

/** Tile address for world coordinates centered on (0, 0), matching game.js. */
const tileAt = (x, y) => GRID_BASE + ((64 + y) * WIDTH + 64 + x) * CELL_STRIDE;

/** Place the real works-site tile for a district at its content coordinates. */
function placeProject(a, data, id, stage) {
  const [, x, y] = data.projects[id];
  const o = tileAt(x, y);
  a[o] = 16; // works site
  a[o + 1] = id; // direction stores the project/district id
  a[o + 8] = stage; // completed stage
}

async function boot(district, stage) {
  const data = readContent();
  const { a, step } = await create(data, wasm);
  placeProject(a, data, district, stage);
  return { a, step };
}

function run(step, ticks) {
  for (let t = 0; t < ticks; t++) step();
}

function stepUntil(step, predicate, label, max = 200) {
  for (let ticks = 1; ticks <= max; ticks++) {
    step();
    if (predicate()) return ticks;
  }
  assert.fail(`timed out after ${max} ticks waiting for ${label}`);
}

async function measureViaduct(stage) {
  const { a, step } = await boot(0, stage);

  // Channel A car, one item aboard, starts in loading mode.
  a[800] = 1;
  a[801] = 0;
  a[802] = 0;
  a[803] = 0;
  a[804] = 2;

  stepUntil(step, () => a[801] === 1, "freight departure");
  const outbound = stepUntil(step, () => a[801] === 2, "freight arrival");

  // A matching terminal empties the single-item car and sends it back.
  const terminal = tileAt(48, 48);
  a[terminal] = 21;
  a[terminal + 15] = 0;
  stepUntil(step, () => a[801] === 3, "freight unloading");
  const returning = stepUntil(step, () => a[801] === 0, "freight return");
  assert.equal(a[terminal + 2], 2, "terminal should unload channel A cargo");

  return { outbound, returning };
}

test("Viaduct reward shortens freight outbound 30 to 15 and return 15 to 8 ticks", async () => {
  assert.deepEqual(
    await measureViaduct(UNFINISHED),
    { outbound: 30, returning: 15 },
    "unfinished Viaduct should leave base freight timings",
  );
  assert.deepEqual(
    await measureViaduct(RESTORED),
    { outbound: 15, returning: 8 },
    "restored Viaduct should speed both freight legs",
  );
});

async function measureFoundry(stage) {
  const { a, step } = await boot(1, stage);
  const press = tileAt(20, 20);
  const mill = tileAt(24, 20);

  a[press] = 5;
  a[press + 1] = 0;
  a[press + 5] = 1; // one metal waiting
  a[mill] = 7;
  a[mill + 1] = 0;
  a[mill + 5] = 1; // one metal waiting

  let pressTicks = null;
  let millTicks = null;
  for (let t = 1; t <= 100; t++) {
    step();
    if (pressTicks === null && a[press + 8] > 0) pressTicks = t;
    if (millTicks === null && a[mill + 8] > 0) millTicks = t;
    if (pressTicks !== null && millTicks !== null) break;
  }

  assert.equal(a[press + 2], 4, "press should output a plate");
  assert.equal(a[mill + 2], 5, "wire mill should output wire");
  return { pressTicks, millTicks };
}

test("Foundry reward halves press and wire mill durations", async () => {
  assert.deepEqual(
    await measureFoundry(UNFINISHED),
    { pressTicks: 22, millTicks: 12 },
    "unfinished Foundry should leave base machine durations",
  );
  assert.deepEqual(
    await measureFoundry(RESTORED),
    { pressTicks: 11, millTicks: 6 },
    "restored Foundry should halve press and wire mill durations",
  );
});

async function measureReclaimer(stage, plastic) {
  const { a, step } = await boot(2, stage);
  const o = tileAt(20, 20);
  a[o] = 19; // reclaimer
  a[o + 1] = 0;
  a[o + 5] = plastic;

  run(step, 24);
  return { cycles: a[o + 8], output: a[o + 2], leftover: a[o + 5] };
}

test("Pier reward makes the reclaimer consume 1 plastic instead of 2", async () => {
  assert.deepEqual(
    await measureReclaimer(UNFINISHED, 1),
    { cycles: 0, output: 0, leftover: 1 },
    "unfinished Pier should refuse a single plastic",
  );
  assert.deepEqual(
    await measureReclaimer(UNFINISHED, 2),
    { cycles: 1, output: 1, leftover: 0 },
    "unfinished Pier should consume both plastic pieces",
  );
  assert.deepEqual(
    await measureReclaimer(RESTORED, 1),
    { cycles: 1, output: 1, leftover: 0 },
    "restored Pier should recycle a single plastic",
  );
  assert.deepEqual(
    await measureReclaimer(RESTORED, 2),
    { cycles: 1, output: 1, leftover: 1 },
    "restored Pier should consume only one of two plastic pieces",
  );
});

async function feedInput(stage, item, slot) {
  const { a, step } = await boot(3, stage);
  const machine = tileAt(20, 20);
  const belt = tileAt(19, 20);

  a[machine] = 9; // motor shop: wire primary, plate secondary
  a[machine + 1] = 0;
  a[belt] = 1; // east-facing belt feeding the machine
  a[belt + 1] = 0;
  const buffer = machine + (slot === 0 ? 5 : 6);

  const accepted = [];
  let firstBlocked;
  for (let attempt = 1; attempt <= 9; attempt++) {
    a[belt + 2] = item;
    a[belt + 4] = 0;
    run(step, 5);
    accepted.push(a[buffer]);
    if (firstBlocked === undefined && a[belt + 2] === item)
      firstBlocked = attempt;
  }

  assert.equal(a[machine + 8], 0, "incomplete recipe must not run");
  assert.equal(a[machine + 2], 0, "incomplete recipe must not produce");
  return { accepted, firstBlocked };
}

test("Arcology reward raises processing input capacity from 3 to 8", async () => {
  const baseCounts = [1, 2, 3, 3, 3, 3, 3, 3, 3];
  const restoredCounts = [1, 2, 3, 4, 5, 6, 7, 8, 8];

  for (const [item, slot] of [
    [5, 0], // wire into the primary input
    [4, 1], // plate into the secondary input
  ]) {
    const unfinished = await feedInput(UNFINISHED, item, slot);
    assert.deepEqual(
      unfinished.accepted,
      baseCounts,
      "unfinished Arcology should cap each input at 3",
    );
    assert.equal(unfinished.firstBlocked, 4);

    const restored = await feedInput(RESTORED, item, slot);
    assert.deepEqual(
      restored.accepted,
      restoredCounts,
      "restored Arcology should allow 8 units per input",
    );
    assert.equal(restored.firstBlocked, 9);
  }
});
