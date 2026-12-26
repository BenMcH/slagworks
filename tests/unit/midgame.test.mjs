// Seeded midgame acceptance test for Slagworks.
// Run with: node --test tests/unit/midgame.test.mjs
//
// Starts from the real seed 317 starting state (world.js + engine.js): the
// starter Salvager on the first scrap heap facing the seed's side, and the
// game's initial $100 wallet. Every later machine is placed on unblocked,
// powered terrain and paid for from earned credits at its unlocked tier.
// Nothing is written into tier, tick, shipped counters, deposit reserves,
// machine progress, or input/output buffers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
import { generate } from "../../web/simulation/world.js";

const WIDTH = 128;
const HEIGHT = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;
const GRID_END = GRID_BASE + WIDTH * HEIGHT * CELL_STRIDE;

// Cell kinds.
const BELT = 1;
const SALVAGER = 2;
const SORTER = 3;
const DEPOT = 4;
const PRESS = 5;
const GRANULATOR = 6;
const WIRE_MILL = 7;
const ETCHER = 8;
const MOTOR_SHOP = 9;
const DIVIDER = 12;

// Directions.
const EAST = 0;
const SOUTH = 1;
const NORTH = 3;

// Item ids.
const SCRAP = 1;
const METAL = 2;
const PLATE = 4;
const WIRE = 5;
const CIRCUIT = 6;
const MOTOR = 7;
const PELLETS = 9;

// Memory header offsets.
const SHIPPED_BASE = 32;
const TIER_BASE = 2;
const RESERVE_BASE = 940;
const STARTER_RESERVE = 180;
const TICKS_PER_MINUTE = 600;
const MAX_TICKS_PER_STAGE = 5_000;

const content = JSON.parse(
  readFileSync(new URL("../../web/content.json", import.meta.url), "utf8"),
);
const wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));
const MACHINES = content.machines;
const ITEMS = content.items;
const GOALS = content.goals;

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

/** Write a cell with only layout fields populated; runtime slots stay zero. */
function writeCell(yardState, x, y, kind, direction = EAST) {
  const cellOffset = offset(x, y);
  yardState.fill(0, cellOffset, cellOffset + CELL_STRIDE);
  yardState[cellOffset] = kind;
  yardState[cellOffset + 1] = direction;
  return cellOffset;
}

/** Remove a cell from the yard. */
function clearCell(yardState, x, y) {
  const old = yardState[offset(x, y)];
  if (old) yardState[1] += MACHINES[old][6];
  writeCell(yardState, x, y, 0, EAST);
}

/**
 * Physically build a machine: check terrain, playable bounds, technology tier
 * and wallet; pay its content.json cost; then place a clean cell record.
 */
function build(yardState, world, x, y, kind, direction = EAST) {
  const cellOffset = offset(x, y);
  const machine = MACHINES[kind];
  if (yardState[cellOffset]) clearCell(yardState, x, y);
  assert.ok(machine, `unknown machine kind ${kind}`);
  assert.ok(
    !world.blocked.has(cellOffset),
    `cannot build ${machine[0]} on flooded tile (${x}, ${y})`,
  );
  assert.ok(
    yardState[TIER_BASE] >= machine[7],
    `${machine[0]} at (${x}, ${y}) requires tier ${machine[7]}, current tier is ${yardState[TIER_BASE]}`,
  );
  assert.ok(
    yardState[1] >= machine[6],
    `${machine[0]} at (${x}, ${y}) costs ${machine[6]}, wallet has ${yardState[1]}`,
  );
  yardState[1] -= machine[6];
  writeCell(yardState, x, y, kind, direction);
  for (let slot = 2; slot < 16; slot++) {
    assert.equal(
      yardState[cellOffset + slot],
      0,
      `fresh ${machine[0]} at (${x}, ${y}) must start with empty runtime slot ${slot}`,
    );
  }
  return cellOffset;
}

/** Every occupied cell must stand on dry, playable terrain. */
function assertGrounded(yardState, world) {
  for (
    let cellOffset = GRID_BASE;
    cellOffset < GRID_END;
    cellOffset += CELL_STRIDE
  ) {
    if (!yardState[cellOffset]) continue;
    const tile = (cellOffset - GRID_BASE) / CELL_STRIDE;
    const x = (tile % WIDTH) - 64;
    const y = Math.floor(tile / WIDTH) - 64;
    assert.ok(
      !world.blocked.has(cellOffset),
      `${MACHINES[yardState[cellOffset]][0]} at (${x}, ${y}) is on flooded terrain`,
    );
    assert.ok(
      Math.abs(x) <= 62 && Math.abs(y) <= 62,
      `${MACHINES[yardState[cellOffset]][0]} at (${x}, ${y}) is outside the playable yard`,
    );
  }
}

/** Same power rule as game.js: processing machines need derived coverage. */
const needsPower = (kind) =>
  kind === SORTER || (kind >= PRESS && kind <= 11) || kind === 19;

/** Every powered machine must be lit by the starter 9x9 grid or a generator. */
function assertPowered(yardState, power) {
  for (
    let cellOffset = GRID_BASE;
    cellOffset < GRID_END;
    cellOffset += CELL_STRIDE
  ) {
    const kind = yardState[cellOffset];
    if (!needsPower(kind)) continue;
    const tile = (cellOffset - GRID_BASE) / CELL_STRIDE;
    const x = (tile % WIDTH) - 64;
    const y = Math.floor(tile / WIDTH) - 64;
    assert.equal(
      power[tile],
      1,
      `${MACHINES[kind][0]} at (${x}, ${y}) is unpowered`,
    );
  }
}

async function bootSeed317() {
  const world = generate(content, 317);
  const {
    a: yardState,
    step,
    power,
  } = await create({ ...content, ...world }, wasm);

  // Engine starts with zero progress, shipments, tier and machine state.
  assert.equal(yardState[0], 0, "engine tick starts at 0");
  assert.equal(yardState[TIER_BASE], 0, "engine tier starts at 0");
  assert.equal(yardState[1], 0, "engine wallet starts at 0");
  for (let item = 1; item < ITEMS.length; item++) {
    assert.equal(
      yardState[SHIPPED_BASE + item],
      0,
      `${ITEMS[item]} shipped counter must start at 0`,
    );
  }
  assert.equal(
    yardState[RESERVE_BASE],
    STARTER_RESERVE,
    "seed 317 starter scrap heap starts with 180 rich units",
  );

  // Mirrors game.js start() for a seeded run: initial wallet, and one starter
  // Salvager on the seed's first wreck facing the seed's starting direction.
  yardState[1] = 100;
  const [sourceX, sourceY] = world.wrecks[0];
  assert.equal(world.wrecks[0][2], 2, "seed 317 starts on a scrap heap");
  assert.equal(sourceX, 0);
  assert.equal(sourceY, -2);
  assert.equal(world.side, SOUTH);
  const starter = buildStarter(yardState, world, sourceX, sourceY);
  assert.equal(yardState[starter], SALVAGER);
  assert.equal(yardState[starter + 1], SOUTH);
  for (let slot = 2; slot < 16; slot++) {
    assert.equal(
      yardState[starter + slot],
      0,
      `starter Salvager slot ${slot} starts empty`,
    );
  }
  return { a: yardState, step, power, world, starter };
}

function buildStarter(yardState, world, x, y) {
  const cellOffset = offset(x, y);
  assert.ok(
    !world.blocked.has(cellOffset),
    "starter Salvager stands on dry terrain",
  );
  writeCell(yardState, x, y, SALVAGER, world.side);
  return cellOffset;
}

/** Run real simulation ticks until the next goal is promoted. */
function runToTier(yardState, step, targetTier, limit = MAX_TICKS_PER_STAGE) {
  let ticks = 0;
  while (yardState[TIER_BASE] < targetTier && ticks < limit) {
    step();
    ticks++;
  }
  assert.equal(
    yardState[TIER_BASE],
    targetTier,
    `expected tier ${targetTier}, still at tier ${yardState[TIER_BASE]} after ${ticks} ticks`,
  );
  return ticks;
}

test("seed 317: physically rebuild from plates through motors with powered, grounded factories", async (tickIndex) => {
  const { a: yardState, step, power, world } = await bootSeed317();
  const untouchedReserves = Array.from(
    yardState.slice(RESERVE_BASE + 1, RESERVE_BASE + 37),
  );

  // Stage 0: starter sorter EAST -> Press EAST -> east Depot; plastic SOUTH -> Depot.
  //   (0,-2) Salvager SOUTH (seed)     (0,-1) Sorter EAST
  //                                    (1,-1) Press EAST -> (2,-1) Depot EAST
  //   (0,0)  Depot SOUTH (plastic)
  build(yardState, world, 0, -1, SORTER, EAST);
  build(yardState, world, 1, -1, PRESS, EAST);
  build(yardState, world, 2, -1, DEPOT, EAST);
  build(yardState, world, 0, 0, DEPOT, SOUTH);
  assertGrounded(yardState, world);

  let ticks = runToTier(yardState, step, 1);
  assertPowered(yardState, power);
  assert.ok(yardState[SHIPPED_BASE + PLATE] >= GOALS[0][1]);
  assert.ok(yardState[SHIPPED_BASE + PLATE] > 0);

  let reserveBefore = STARTER_RESERVE;
  let reserveAfter = yardState[RESERVE_BASE];
  assert.ok(
    reserveAfter < reserveBefore && reserveAfter > 0,
    `starter reserve should fall from ${reserveBefore} during stage 1, got ${reserveAfter}`,
  );
  tickIndex.diagnostic(
    `stage 1 "Clear the sorter": ${ticks} ticks, plates ${yardState[SHIPPED_BASE + PLATE]}/${GOALS[0][1]}, ` +
      `cash ${yardState[1]}, starter reserve ${reserveBefore}->${reserveAfter}`,
  );

  // Stage 1: plastic SOUTH -> Granulator EAST -> east Depot at (1,0).
  // Replaces the temporary plastic Depot; the press line keeps earning.
  build(yardState, world, 0, 0, GRANULATOR, EAST);
  build(yardState, world, 1, 0, DEPOT, EAST);
  assertGrounded(yardState, world);

  reserveBefore = yardState[RESERVE_BASE];
  ticks = runToTier(yardState, step, 2);
  assertPowered(yardState, power);
  assert.ok(yardState[SHIPPED_BASE + PELLETS] >= GOALS[1][1]);
  reserveAfter = yardState[RESERVE_BASE];
  assert.ok(
    reserveAfter < reserveBefore && reserveAfter > 0,
    `starter reserve should fall during pellets stage, ${reserveBefore}->${reserveAfter}`,
  );
  tickIndex.diagnostic(
    `stage 2 "Reclaim plastic": ${ticks} ticks, pellets ${yardState[SHIPPED_BASE + PELLETS]}/${GOALS[1][1]}, ` +
      `cash ${yardState[1]}, starter reserve ${reserveBefore}->${reserveAfter}`,
  );

  // Stage 2: replace Press with Wire mill EAST -> same east Depot at (2,-1).
  build(yardState, world, 1, -1, WIRE_MILL, EAST);
  assertGrounded(yardState, world);

  reserveBefore = yardState[RESERVE_BASE];
  ticks = runToTier(yardState, step, 3);
  assertPowered(yardState, power);
  assert.ok(yardState[SHIPPED_BASE + WIRE] >= GOALS[2][1]);
  reserveAfter = yardState[RESERVE_BASE];
  assert.ok(
    reserveAfter < reserveBefore && reserveAfter > 0,
    `starter reserve should fall during wire stage, ${reserveBefore}->${reserveAfter}`,
  );
  tickIndex.diagnostic(
    `stage 3 "Draw wire": ${ticks} ticks, wire ${yardState[SHIPPED_BASE + WIRE]}/${GOALS[2][1]}, ` +
      `cash ${yardState[1]}, starter reserve ${reserveBefore}->${reserveAfter}`,
  );

  // Stage 3: Etcher takes the old mill Depot cell at (2,-1), fed wire from the
  // Wire mill to its west and pellets returning from the south.
  //   (0,0) Granulator EAST -> (1,0) Belt EAST -> (2,0) Belt NORTH -> Etcher
  //   Etcher (2,-1) EAST -> (3,-1) Depot EAST (circuits)
  build(yardState, world, 2, -1, ETCHER, EAST);
  build(yardState, world, 1, 0, BELT, EAST);
  build(yardState, world, 2, 0, BELT, NORTH);
  build(yardState, world, 3, -1, DEPOT, EAST);
  assertGrounded(yardState, world);

  reserveBefore = yardState[RESERVE_BASE];
  ticks = runToTier(yardState, step, 4);
  assertPowered(yardState, power);
  assert.ok(yardState[SHIPPED_BASE + CIRCUIT] >= GOALS[3][1]);
  reserveAfter = yardState[RESERVE_BASE];
  assert.ok(
    reserveAfter < reserveBefore && reserveAfter > 0,
    `starter reserve should fall during circuit stage, ${reserveBefore}->${reserveAfter}`,
  );
  tickIndex.diagnostic(
    `stage 4 "Printed circuits": ${ticks} ticks, circuits ${yardState[SHIPPED_BASE + CIRCUIT]}/${GOALS[3][1]}, ` +
      `cash ${yardState[1]}, starter reserve ${reserveBefore}->${reserveAfter}`,
  );

  // Stage 4: Divider between Press and Wire mill feeding a Motor shop.
  //   (0,-1) Sorter EAST -> (1,-1) Divider EAST
  //     Divider east  -> (2,-1) Wire mill EAST -> (3,-1) Belt SOUTH -> Motor shop (3,0)
  //     Divider south -> (1,0)  Press SOUTH     -> (1,1) Belt EAST -> (2,1) Belt EAST
  //                                               -> (3,1) Belt NORTH -> Motor shop
  //   (0,0) Depot SOUTH drains plastic; Motor shop EAST -> (4,0) Depot EAST.
  clearCell(yardState, 2, 0);
  build(yardState, world, 1, -1, DIVIDER, EAST);
  build(yardState, world, 2, -1, WIRE_MILL, EAST);
  build(yardState, world, 1, 0, PRESS, SOUTH);
  build(yardState, world, 3, -1, BELT, SOUTH);
  build(yardState, world, 1, 1, BELT, EAST);
  build(yardState, world, 2, 1, BELT, EAST);
  build(yardState, world, 3, 1, BELT, NORTH);
  build(yardState, world, 3, 0, MOTOR_SHOP, EAST);
  build(yardState, world, 4, 0, DEPOT, EAST);
  build(yardState, world, 0, 0, DEPOT, SOUTH);
  assertGrounded(yardState, world);

  reserveBefore = yardState[RESERVE_BASE];
  ticks = runToTier(yardState, step, 5);
  assertPowered(yardState, power);
  assert.ok(yardState[SHIPPED_BASE + MOTOR] >= GOALS[4][1]);
  reserveAfter = yardState[RESERVE_BASE];
  assert.ok(
    reserveAfter < reserveBefore && reserveAfter > 0,
    `starter reserve should fall during motor stage, ${reserveBefore}->${reserveAfter}`,
  );
  tickIndex.diagnostic(
    `stage 5 "Drive systems": ${ticks} ticks, motors ${yardState[SHIPPED_BASE + MOTOR]}/${GOALS[4][1]}, ` +
      `cash ${yardState[1]}, starter reserve ${reserveBefore}->${reserveAfter}`,
  );

  // One more warmed factory minute measures continued motor output and draw
  // on the same deposit; rebuilding never refreshed the reserve.
  const motorsBefore = yardState[SHIPPED_BASE + MOTOR];
  const reserveWindowStart = yardState[RESERVE_BASE];
  const tickWindowStart = yardState[0];
  for (let tickIndex = 0; tickIndex < TICKS_PER_MINUTE; tickIndex++) step();
  const motorsPerMinute = yardState[SHIPPED_BASE + MOTOR] - motorsBefore;
  const reserveWindowEnd = yardState[RESERVE_BASE];
  assertPowered(yardState, power);
  assertGrounded(yardState, world);
  assert.ok(
    motorsPerMinute > 0,
    "motor line should keep shipping after unlocking",
  );
  assert.ok(
    motorsPerMinute <= TICKS_PER_MINUTE / MACHINES[MOTOR_SHOP][5] + 1,
    `motor output ${motorsPerMinute}/min exceeds Motor shop ceiling`,
  );
  assert.ok(
    reserveWindowEnd < reserveWindowStart && reserveWindowEnd > 0,
    `reserve should keep drawing in steady state, ${reserveWindowStart}->${reserveWindowEnd}`,
  );
  assert.equal(yardState[0] - tickWindowStart, TICKS_PER_MINUTE);

  // No other deposit was touched, and no raw scrap bypassed sorting.
  assert.deepEqual(
    Array.from(yardState.slice(RESERVE_BASE + 1, RESERVE_BASE + 37)),
    untouchedReserves,
    "only the starter heap reserve should be drawn",
  );
  assert.equal(
    yardState[SHIPPED_BASE + SCRAP],
    0,
    "raw scrap should not ship directly",
  );
  assert.equal(
    yardState[SHIPPED_BASE + METAL],
    0,
    "metal should not ship directly",
  );

  tickIndex.diagnostic(
    `motors steady: ${motorsPerMinute}/min over ${TICKS_PER_MINUTE} ticks ` +
      `(Motor shop ceiling ${(TICKS_PER_MINUTE / MACHINES[MOTOR_SHOP][5]).toFixed(2)}/min), ` +
      `starter reserve ${reserveWindowStart}->${reserveWindowEnd}, final cash ${yardState[1]}`,
  );
});
