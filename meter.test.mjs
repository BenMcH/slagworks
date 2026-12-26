// Precision metering (research 4) and strict divider ratio tests.
// Run with: node --test meter.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";
import { encode, decode, validate } from "./save.js";

const WIDTH = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;

const BELT = 1;
const DEPOT = 4;
const DIVIDER = 12;

const EAST = 0;
const SOUTH = 1;

const METAL = 2;
const SERVO = 10;

// Cell record slots.
const CARGO = 2;
const PROGRESS = 4;
const BLOCKED = 7;
const PREFERENCE = 10;
const CONFIG = 15;

// Header slots.
const SHIPPED_BASE = 32;
const SHIPPED_SERVO = SHIPPED_BASE + SERVO; // a[42]
const RESEARCH_4 = 59;

const content = JSON.parse(
  readFileSync(new URL("./content.json", import.meta.url), "utf8"),
);
const wasm = readFileSync(new URL("./sim.wasm", import.meta.url));
const DIVIDER_DURATION = content.machines[DIVIDER][5];

async function boot() {
  return create(structuredClone(content), wasm);
}

/** Base index of the 16-u32 cell record at world coordinates (x, y). */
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

/** Place a clean cell and return its record offset. */
function place(a, x, y, kind, direction = EAST) {
  const o = offset(x, y);
  a[o] = kind;
  a[o + 1] = direction;
  for (let slot = 2; slot < 16; slot++) a[o + slot] = 0;
  return o;
}

/** Put one cargo item on a fresh divider cell. */
function feed(a, divider, item = METAL) {
  assert.equal(a[divider + CARGO], 0, "divider must be empty before feeding");
  a[divider + CARGO] = item;
  a[divider + PROGRESS] = DIVIDER_DURATION;
}

/** Place a divider at (0, 0) with its primary east and side south. */
function dividerSetup(a, config, { primary = true, side = true } = {}) {
  const divider = place(a, 0, 0, DIVIDER, EAST);
  a[divider + CONFIG] = config;
  const primaryDepot = primary ? place(a, 1, 0, DEPOT, EAST) : 0;
  const sideDepot = side ? place(a, 0, 1, DEPOT, SOUTH) : 0;
  return { divider, primaryDepot, sideDepot };
}

test("research(4) needs 6 shipped servos and records its cost at a[59]", async () => {
  const { a, research } = await boot();
  assert.equal(a[SHIPPED_SERVO], 0, "servo shipments start at zero");
  assert.equal(a[RESEARCH_4], 0, "research 4 starts locked");

  assert.equal(research(4), 0, "research 4 fails with no shipped servos");
  assert.equal(a[RESEARCH_4], 0, "locked research 4 leaves a[59] at zero");

  a[SHIPPED_SERVO] = 5;
  assert.equal(research(4), 0, "research 4 fails with only 5 servos");
  assert.equal(a[RESEARCH_4], 0, "insufficient servos leave a[59] at zero");

  a[SHIPPED_SERVO] = 6;
  assert.equal(research(4), 1, "research 4 succeeds at 6 shipped servos");
  assert.equal(a[RESEARCH_4], 6, "research 4 stores its cost 6 in a[59]");
  assert.equal(research(4), 0, "research 4 cannot be bought twice");
  assert.equal(a[RESEARCH_4], 6, "repeat research leaves a[59] at 6");
});

const RATIO_CASES = [
  [1, 6, 6, "strict 1:1"],
  [2, 8, 4, "strict 2:1"],
  [3, 9, 3, "strict 3:1"],
  [4, 4, 8, "strict 1:2"],
  [5, 3, 9, "strict 1:3"],
  [0, 6, 6, "existing flexible"],
];

for (const [config, primaryCount, sideCount, label] of RATIO_CASES) {
  test(`divider config ${config}: ${label} primary:side counts via depot +8`, async () => {
    const { a, step, research } = await boot();
    if (config > 0) {
      a[SHIPPED_SERVO] = 6;
      assert.equal(research(4), 1, "metering research unlocks strict modes");
    } else {
      assert.equal(
        a[RESEARCH_4],
        0,
        "flexible mode needs no metering research",
      );
    }

    const { divider, primaryDepot, sideDepot } = dividerSetup(a, config);
    assert.notEqual(primaryDepot, sideDepot, "two distinct depot cells");

    for (let i = 0; i < 12; i++) {
      feed(a, divider);
      step();
      assert.equal(
        a[divider + CARGO],
        0,
        `cargo ${i + 1} should leave divider`,
      );
    }

    assert.equal(
      a[primaryDepot + 8],
      primaryCount,
      `config ${config} primary depot count`,
    );
    assert.equal(
      a[sideDepot + 8],
      sideCount,
      `config ${config} side depot count`,
    );
    assert.equal(
      a[primaryDepot + 8] + a[sideDepot + 8],
      12,
      "all 12 cargo units reach a depot",
    );
    assert.equal(
      a[SHIPPED_BASE + METAL],
      12,
      "all cargo is recorded as shipped",
    );
  });
}

test("flexible divider falls back to the open side when primary is blocked", async () => {
  const { a, step } = await boot();
  const { divider, sideDepot } = dividerSetup(a, 0, {
    primary: false,
    side: true,
  });

  for (let i = 0; i < 8; i++) {
    feed(a, divider);
    step();
    assert.equal(a[divider + CARGO], 0, `flexible cargo ${i + 1} should move`);
  }

  assert.equal(a[sideDepot + 8], 8, "all flexible cargo uses the open side");
  assert.equal(
    a[SHIPPED_BASE + METAL],
    8,
    "flexible fallback ships every item",
  );
});

test("strict divider holds its scheduled primary share when primary is blocked", async () => {
  const { a, step, research } = await boot();
  a[SHIPPED_SERVO] = 6;
  assert.equal(research(4), 1);
  const { divider, sideDepot } = dividerSetup(a, 1, {
    primary: false,
    side: true,
  });

  feed(a, divider);
  for (let i = 0; i < 10; i++) step();

  assert.equal(a[divider + CARGO], METAL, "blocked primary cargo stays put");
  assert.equal(a[divider + BLOCKED], 1, "blocked primary outlet is reported");
  assert.equal(a[sideDepot + 8], 0, "strict mode must not leak into the side");
  assert.equal(a[SHIPPED_BASE + METAL], 0, "no blocked cargo is shipped");

  // Opening the scheduled outlet drains the retained cargo and advances the pattern.
  const primaryDepot = place(a, 1, 0, DEPOT, EAST);
  step();
  assert.equal(a[divider + CARGO], 0, "retained cargo leaves once unblocked");
  assert.equal(a[primaryDepot + 8], 1, "retained cargo ships to primary");
});

test("strict divider holds its scheduled side share when side is blocked", async () => {
  const { a, step, research } = await boot();
  a[SHIPPED_SERVO] = 6;
  assert.equal(research(4), 1);
  const { divider, primaryDepot } = dividerSetup(a, 1, {
    primary: true,
    side: false,
  });

  // First pattern slot is primary, second is side.
  feed(a, divider);
  step();
  assert.equal(a[primaryDepot + 8], 1, "first 1:1 cargo goes primary");

  feed(a, divider);
  for (let i = 0; i < 10; i++) step();

  assert.equal(a[divider + CARGO], METAL, "blocked side cargo stays put");
  assert.equal(a[divider + BLOCKED], 1, "blocked side outlet is reported");
  assert.equal(
    a[primaryDepot + 8],
    1,
    "strict mode must not leak into primary",
  );
  assert.equal(a[SHIPPED_BASE + METAL], 1, "only the primary share shipped");
});

test("strict divider modes are gated until research(4) is complete", async () => {
  const { a, step, research } = await boot();
  const { divider, primaryDepot, sideDepot } = dividerSetup(a, 2);

  // Config 2 would be 2:1 once metered, but before research it remains flexible.
  for (let i = 0; i < 12; i++) {
    feed(a, divider);
    step();
  }
  assert.equal(a[RESEARCH_4], 0, "metering research is still locked");
  assert.equal(
    a[primaryDepot + 8],
    6,
    "locked config 2 behaves flexibly primary",
  );
  assert.equal(a[sideDepot + 8], 6, "locked config 2 behaves flexibly side");

  a[SHIPPED_SERVO] = 6;
  assert.equal(research(4), 1, "metering research completes");
  assert.equal(a[RESEARCH_4], 6, "research 4 flag is stored");

  // Reset the divider runtime and both depot counters, then feed 12 more.
  for (let slot = 2; slot < 16; slot++) a[divider + slot] = 0;
  a[divider + CONFIG] = 2;
  a[primaryDepot + 8] = 0;
  a[sideDepot + 8] = 0;

  for (let i = 0; i < 12; i++) {
    feed(a, divider);
    step();
  }
  assert.equal(
    a[primaryDepot + 8],
    8,
    "unlocked config 2 primary share is 2:1",
  );
  assert.equal(a[sideDepot + 8], 4, "unlocked config 2 side share is 1:2");
});

test("reload preserves a reserved blue delivery and rejects invalid phases", async () => {
  const { a, step, research } = await boot();
  a[42] = 6;
  research(4);
  const { divider, sideDepot } = dividerSetup(a, 3);
  for (let n = 0; n < 3; n++) {
    feed(a, divider);
    step();
  }
  assert.equal(a[divider + 10], 3);
  const snapshot = encode(a, 0, 0, 48);
  const restored = await boot();
  decode(restored.a, validate(snapshot, content));
  feed(restored.a, divider);
  restored.step();
  assert.equal(restored.a[sideDepot + 8], 1);
  snapshot.cells.find((r) => r[0] === divider)[11] = 4;
  assert.throws(() => validate(snapshot, content));
});
