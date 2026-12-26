// Ordinary belt merge fairness with the real Blood simulation.
// Run with: node --test tests/unit/merge.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";

const WIDTH = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;

const BELT = 1;
const DEPOT = 4;

const EAST = 0;
const SOUTH = 1;
const NORTH = 3;

const CARGO = 2;
const PROGRESS = 4;

const SCRAP = 1;
const METAL = 2;
const SHIPPED_BASE = 32;

const content = JSON.parse(
  readFileSync(new URL("../../web/content.json", import.meta.url), "utf8"),
);
const wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));
const BELT_TICKS = content.machines[BELT][5];

async function boot() {
  return create(structuredClone(content), wasm);
}

/** Base index of the 16-u32 cell record at playable coordinates (x, y). */
function offset(x, y) {
  return GRID_BASE + ((64 + y) * WIDTH + (64 + x)) * CELL_STRIDE;
}

/** Place a clean cell with only its layout fields populated. */
function place(yardState, x, y, kind, direction = EAST) {
  const cellOffset = offset(x, y);
  yardState.fill(0, cellOffset, cellOffset + CELL_STRIDE);
  yardState[cellOffset] = kind;
  yardState[cellOffset + 1] = direction;
  return cellOffset;
}

/** Keep an incoming belt loaded and ready to hand off whenever it is empty. */
function keepReady(yardState, cell, item) {
  if (yardState[cell + CARGO] === 0) {
    yardState[cell + CARGO] = item;
    yardState[cell + PROGRESS] = BELT_TICKS;
  }
}

const shipped = (yardState, item) => yardState[SHIPPED_BASE + item];

test("ordinary belt merge gives two always-ready inputs near equal service", async () => {
  const { a: yardState, step } = await boot();

  // Two inbound plain belts point into one outbound belt feeding a depot:
  //   (-1,0) EAST --\
  //                  +--> (0,0) EAST --> (1,0) DEPOT EAST
  //   (0,-1) SOUTH -/
  place(yardState, 1, 0, DEPOT, EAST);
  place(yardState, 0, 0, BELT, EAST);
  const straight = place(yardState, -1, 0, BELT, EAST);
  const side = place(yardState, 0, -1, BELT, SOUTH);

  const TICKS = 600;
  for (let tickIndex = 0; tickIndex < TICKS; tickIndex++) {
    keepReady(yardState, straight, SCRAP);
    keepReady(yardState, side, METAL);
    step();
  }

  const scrap = shipped(yardState, SCRAP);
  const metal = shipped(yardState, METAL);
  const total = scrap + metal;

  assert.ok(
    total >= 90,
    `merged output should stay busy, only shipped ${total} items in ${TICKS} ticks`,
  );
  assert.ok(scrap > 0, "straight incoming belt should receive service");
  assert.ok(metal > 0, "side incoming belt should receive service");
  assert.ok(
    Math.abs(scrap - metal) <= 2,
    `both incoming belts should receive near equal service, got ${scrap} scrap vs ${metal} metal`,
  );
  for (const [label, count] of [
    ["straight", scrap],
    ["side", metal],
  ]) {
    const share = count / total;
    assert.ok(
      share >= 0.45 && share <= 0.55,
      `${label} input should get roughly half the output slots, got ${(share * 100).toFixed(1)}%`,
    );
  }
});

test("a single always-ready incoming belt still flows into the depot", async () => {
  for (const [label, x, y, direction] of [
    ["straight west input", -1, 0, EAST],
    ["side north input", 0, -1, SOUTH],
    ["side south input", 0, 1, NORTH],
  ]) {
    const { a: yardState, step } = await boot();
    place(yardState, 1, 0, DEPOT, EAST);
    place(yardState, 0, 0, BELT, EAST);
    const input = place(yardState, x, y, BELT, direction);

    const TICKS = 600;
    for (let tickIndex = 0; tickIndex < TICKS; tickIndex++) {
      keepReady(yardState, input, SCRAP);
      step();
    }

    assert.ok(
      shipped(yardState, SCRAP) >= 90,
      `${label} should keep flowing on its own, shipped ${shipped(yardState, SCRAP)} in ${TICKS} ticks`,
    );
  }
});
