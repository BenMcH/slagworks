// District reward tests for the Slagworks simulation.
// Run with: node --test tests/unit/rewards.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";

const WIDTH = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;
const UNFINISHED = 3;
const RESTORED = 4;

const readContent = () =>
  JSON.parse(
    readFileSync(new URL("../../web/content.json", import.meta.url), "utf8"),
  );
const wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));

/** Tile address for world coordinates centered on (0, 0), matching game.js. */
const tileAt = (x, y) => GRID_BASE + ((64 + y) * WIDTH + 64 + x) * CELL_STRIDE;

/** Place the real works-site tile for a district at its content coordinates. */
function placeProject(yardState, data, id, stage) {
  const [, x, y] = data.projects[id];
  const cellOffset = tileAt(x, y);
  yardState[cellOffset] = 16; // works site
  yardState[cellOffset + 1] = id; // direction stores the project/district id
  yardState[cellOffset + 8] = stage; // completed stage
}

async function boot(district, stage) {
  const data = readContent();
  const { a: yardState, step } = await create(data, wasm);
  placeProject(yardState, data, district, stage);
  return { a: yardState, step };
}

function run(step, ticks) {
  for (let tickIndex = 0; tickIndex < ticks; tickIndex++) step();
}

function stepUntil(step, predicate, label, max = 200) {
  for (let ticks = 1; ticks <= max; ticks++) {
    step();
    if (predicate()) return ticks;
  }
  assert.fail(`timed out after ${max} ticks waiting for ${label}`);
}

async function measureViaduct(stage) {
  const { a: yardState, step } = await boot(0, stage);

  // Channel A car, one item aboard, starts in loading mode.
  yardState[800] = 1;
  yardState[801] = 0;
  yardState[802] = 0;
  yardState[803] = 0;
  yardState[804] = 2;

  stepUntil(step, () => yardState[801] === 1, "freight departure");
  const outbound = stepUntil(
    step,
    () => yardState[801] === 2,
    "freight arrival",
  );

  // A matching terminal empties the single-item car and sends it back.
  const terminal = tileAt(48, 48);
  yardState[terminal] = 21;
  yardState[terminal + 15] = 0;
  stepUntil(step, () => yardState[801] === 3, "freight unloading");
  const returning = stepUntil(
    step,
    () => yardState[801] === 0,
    "freight return",
  );
  assert.equal(
    yardState[terminal + 2],
    2,
    "terminal should unload channel A cargo",
  );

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
  const { a: yardState, step } = await boot(1, stage);
  const press = tileAt(20, 20);
  const mill = tileAt(24, 20);

  yardState[press] = 5;
  yardState[press + 1] = 0;
  yardState[press + 5] = 1; // one metal waiting
  yardState[mill] = 7;
  yardState[mill + 1] = 0;
  yardState[mill + 5] = 1; // one metal waiting

  let pressTicks = null;
  let millTicks = null;
  for (let tickIndex = 1; tickIndex <= 100; tickIndex++) {
    step();
    if (pressTicks === null && yardState[press + 8] > 0) pressTicks = tickIndex;
    if (millTicks === null && yardState[mill + 8] > 0) millTicks = tickIndex;
    if (pressTicks !== null && millTicks !== null) break;
  }

  assert.equal(yardState[press + 2], 4, "press should output a plate");
  assert.equal(yardState[mill + 2], 5, "wire mill should output wire");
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
  const { a: yardState, step } = await boot(2, stage);
  const cellOffset = tileAt(20, 20);
  yardState[cellOffset] = 19; // reclaimer
  yardState[cellOffset + 1] = 0;
  yardState[cellOffset + 5] = plastic;

  run(step, 24);
  return {
    cycles: yardState[cellOffset + 8],
    output: yardState[cellOffset + 2],
    leftover: yardState[cellOffset + 5],
  };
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
  const { a: yardState, step } = await boot(3, stage);
  const machine = tileAt(20, 20);
  const belt = tileAt(19, 20);

  yardState[machine] = 9; // motor shop: wire primary, plate secondary
  yardState[machine + 1] = 0;
  yardState[belt] = 1; // east-facing belt feeding the machine
  yardState[belt + 1] = 0;
  const buffer = machine + (slot === 0 ? 5 : 6);

  const accepted = [];
  let firstBlocked;
  for (let attempt = 1; attempt <= 9; attempt++) {
    yardState[belt + 2] = item;
    yardState[belt + 4] = 0;
    run(step, 5);
    accepted.push(yardState[buffer]);
    if (firstBlocked === undefined && yardState[belt + 2] === item)
      firstBlocked = attempt;
  }

  assert.equal(yardState[machine + 8], 0, "incomplete recipe must not run");
  assert.equal(yardState[machine + 2], 0, "incomplete recipe must not produce");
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
