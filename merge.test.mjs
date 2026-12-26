// Ordinary belt merge fairness with the real Blood simulation.
// Run with: node --test merge.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";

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
  readFileSync(new URL("./content.json", import.meta.url), "utf8"),
);
const wasm = readFileSync(new URL("./sim.wasm", import.meta.url));
const BELT_TICKS = content.machines[BELT][5];

async function boot() {
  return create(structuredClone(content), wasm);
}

/** Base index of the 16-u32 cell record at playable coordinates (x, y). */
function offset(x, y) {
  return GRID_BASE + ((64 + y) * WIDTH + (64 + x)) * CELL_STRIDE;
}

/** Place a clean cell with only its layout fields populated. */
function place(a, x, y, kind, direction = EAST) {
  const o = offset(x, y);
  a.fill(0, o, o + CELL_STRIDE);
  a[o] = kind;
  a[o + 1] = direction;
  return o;
}

/** Keep an incoming belt loaded and ready to hand off whenever it is empty. */
function keepReady(a, cell, item) {
  if (a[cell + CARGO] === 0) {
    a[cell + CARGO] = item;
    a[cell + PROGRESS] = BELT_TICKS;
  }
}

const shipped = (a, item) => a[SHIPPED_BASE + item];

test("ordinary belt merge gives two always-ready inputs near equal service", async () => {
  const { a, step } = await boot();

  // Two inbound plain belts point into one outbound belt feeding a depot:
  //   (-1,0) EAST --\
  //                  +--> (0,0) EAST --> (1,0) DEPOT EAST
  //   (0,-1) SOUTH -/
  place(a, 1, 0, DEPOT, EAST);
  place(a, 0, 0, BELT, EAST);
  const straight = place(a, -1, 0, BELT, EAST);
  const side = place(a, 0, -1, BELT, SOUTH);

  const TICKS = 600;
  for (let t = 0; t < TICKS; t++) {
    keepReady(a, straight, SCRAP);
    keepReady(a, side, METAL);
    step();
  }

  const scrap = shipped(a, SCRAP);
  const metal = shipped(a, METAL);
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
    const { a, step } = await boot();
    place(a, 1, 0, DEPOT, EAST);
    place(a, 0, 0, BELT, EAST);
    const input = place(a, x, y, BELT, direction);

    const TICKS = 600;
    for (let t = 0; t < TICKS; t++) {
      keepReady(a, input, SCRAP);
      step();
    }

    assert.ok(
      shipped(a, SCRAP) >= 90,
      `${label} should keep flowing on its own, shipped ${shipped(a, SCRAP)} in ${TICKS} ticks`,
    );
  }
});
