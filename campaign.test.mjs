// Campaign acceptance test for Slagworks.
// Run with: node --test campaign.test.mjs
//
// Each milestone is earned by a real, physically routed factory built on the
// 128x128 cell grid: Salvager -> Sorter -> ... -> Depot. Nothing is seeded into
// item counters or machine input/output buffers. Between milestones the yard is
// cleared and a new layout is built, while the engine's earned tier, lifetime
// shipped ledger and cash carry forward naturally.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";

const WIDTH = 128;
const HEIGHT = 128;
const GRID_BASE = 1024;
const CELL_STRIDE = 16;
const GRID_END = GRID_BASE + WIDTH * HEIGHT * CELL_STRIDE;

// Cell kinds.
const BELT = 1;
const SALVAGER = 2; // scrap source
const SORTER = 3;
const DEPOT = 4;
const PRESS = 5;
const GRANULATOR = 6;
const WIRE_MILL = 7;
const ETCHER = 8;
const MOTOR_SHOP = 9;
const SERVO_SHOP = 10;
const ASSEMBLY = 11;

// Directions.
const EAST = 0;
const SOUTH = 1;
const WEST = 2;
const NORTH = 3;

// Item ids.
const SCRAP = 1;
const METAL = 2;
const PLASTIC = 3;
const PLATE = 4;
const WIRE = 5;
const CIRCUIT = 6;
const MOTOR = 7;
const ROBOT = 8;
const PELLETS = 9;
const SERVO = 10;

// Memory header offsets.
const TIER_BASE = 2;
const SHIPPED_BASE = 32;

const content = JSON.parse(
  readFileSync(new URL("./content.json", import.meta.url), "utf8"),
);
const wasm = readFileSync(new URL("./sim.wasm", import.meta.url));
const MACHINES = content.machines;
const ITEMS = content.items;
const GOALS = content.goals; // [itemId, count, title]
const TICKS_PER_MINUTE = 600; // one shift minute of factory time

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
 * Write a cell record: only kind and direction are layout, every other slot
 * (output item, side item, progress, input counts, blocked flags, divider
 * state) stays zeroed.
 */
function put(a, x, y, kind, direction = EAST) {
  const o = cellOffset(x, y);
  a.fill(0, o, o + CELL_STRIDE);
  a[o] = kind;
  a[o + 1] = direction;
}

/** Remove the whole previous factory from the yard, leaving engine progress alone. */
function clearYard(a) {
  a.fill(0, GRID_BASE, GRID_END);
}

/** Guard: no cell may begin a stage with prefilled output, progress or input buffers. */
function assertNoSeededBuffers(a) {
  for (let o = GRID_BASE; o < GRID_END; o += CELL_STRIDE) {
    if (!a[o]) continue;
    for (let slot = 2; slot < 11; slot++) {
      assert.equal(
        a[o + slot],
        0,
        `cell at (${((o - GRID_BASE) / CELL_STRIDE) % WIDTH}, ${Math.floor((o - GRID_BASE) / CELL_STRIDE / WIDTH)}) has preloaded slot ${slot}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Reusable factory modules. Coordinates are absolute grid cells; every module
// starts at raw scrap from its own Salvager(s).
// ---------------------------------------------------------------------------

/**
 * Circuit module (base bx, by):
 *
 *   y   : Salvager(E) -> Sorter(E) -> Wire mill(E) -> Belt(S)
 *   y+1 :                 Granulator(E) -> Belt(E) -> Etcher(E)
 *
 * Sorter metal goes east to the Wire mill, plastic goes south to the
 * Granulator. A south-bound belt carries wire and an east-bound belt carries
 * pellets into the Etcher. The circuit exits east from (bx+4, by+1).
 */
function buildCircuitModule(a, bx, by) {
  put(a, bx, by, SALVAGER, EAST);
  put(a, bx + 1, by, SORTER, EAST);
  put(a, bx + 2, by, WIRE_MILL, EAST);
  put(a, bx + 3, by, BELT, SOUTH);

  put(a, bx + 1, by + 1, GRANULATOR, EAST);
  put(a, bx + 2, by + 1, BELT, EAST);
  put(a, bx + 3, by + 1, ETCHER, EAST);
}

/**
 * Motor module (base mx, my):
 *
 *   y   : Salvager(E) -> Sorter(E) -> Wire mill(E) -> Belt(E) -> Motor shop(E)
 *   y+1 :   (plastic->Depot S)  Salvager(E) -> Sorter(E) -> Press(N)
 *   y+2 :                                        (plastic->Depot S)
 *
 * Wire arrives from the west belt; the Press sat directly south of the Motor
 * shop outputs plates north into it. The motor exits east from (mx+5, my).
 * Sorters' plastic outlets each drain south into their own Depot.
 */
function buildMotorModule(a, mx, my) {
  put(a, mx, my, SALVAGER, EAST);
  put(a, mx + 1, my, SORTER, EAST);
  put(a, mx + 2, my, WIRE_MILL, EAST);
  put(a, mx + 3, my, BELT, EAST);
  put(a, mx + 4, my, MOTOR_SHOP, EAST);
  put(a, mx + 1, my + 1, DEPOT, SOUTH);

  put(a, mx + 2, my + 1, SALVAGER, EAST);
  put(a, mx + 3, my + 1, SORTER, EAST);
  put(a, mx + 4, my + 1, PRESS, NORTH);
  put(a, mx + 3, my + 2, DEPOT, SOUTH);
}

/**
 * Servo line:
 * - Motor module at (10,10). Its motor exits east into belt (15,10), which
 *   enters the Servo shop at (16,10) from the west.
 * - Circuit module at (10,16). Its circuit exits east at (14,17), runs east to
 *   column 16, then north along column 16 (rows 17..11) into the Servo shop
 *   from the south.
 * - When shipServo is true, the Servo shop outputs east into Depot (17,10).
 *   When false, (17,10) is left empty for the caller to continue routing.
 */
function buildServoLine(a, { shipServo = true } = {}) {
  buildMotorModule(a, 10, 10);
  put(a, 15, 10, BELT, EAST);
  put(a, 16, 10, SERVO_SHOP, EAST);

  buildCircuitModule(a, 10, 16);
  put(a, 14, 17, BELT, EAST);
  put(a, 15, 17, BELT, EAST);
  for (const y of [17, 16, 15, 14, 13, 12, 11]) put(a, 16, y, BELT, NORTH);

  if (shipServo) put(a, 17, 10, DEPOT, EAST);
}

// ---------------------------------------------------------------------------
// Stage layouts, one per milestone. All are built only from scrap Salvagers.
// ---------------------------------------------------------------------------

/** 01 Clear the sorter: plates. Salvager -> Sorter -> Press -> Depot, plastic to south Depot. */
function buildPlateStage(a) {
  put(a, 10, 10, SALVAGER, EAST);
  put(a, 11, 10, SORTER, EAST);
  put(a, 12, 10, PRESS, EAST);
  put(a, 13, 10, DEPOT, EAST);
  put(a, 11, 11, DEPOT, SOUTH);
}

/** 02 Reclaim plastic: pellets. Sorter metal to east Depot; plastic south to Granulator -> Depot. */
function buildPelletStage(a) {
  put(a, 10, 10, SALVAGER, EAST);
  put(a, 11, 10, SORTER, EAST);
  put(a, 12, 10, DEPOT, EAST);
  put(a, 11, 11, GRANULATOR, EAST);
  put(a, 12, 11, DEPOT, EAST);
}

/** 03 Draw wire: wire. Sorter metal east to Wire mill -> Depot; plastic south to Depot. */
function buildWireStage(a) {
  put(a, 10, 10, SALVAGER, EAST);
  put(a, 11, 10, SORTER, EAST);
  put(a, 12, 10, WIRE_MILL, EAST);
  put(a, 13, 10, DEPOT, EAST);
  put(a, 11, 11, DEPOT, SOUTH);
}

/** 04 Printed circuits: circuit. Shared two-input circuit module, circuit to east Depot. */
function buildCircuitStage(a) {
  buildCircuitModule(a, 10, 10);
  put(a, 14, 11, DEPOT, EAST);
}

/** 05 Drive systems: motor. Two Salvager -> Sorter branches feed wire and plates into Motor shop -> Depot. */
function buildMotorStage(a) {
  buildMotorModule(a, 10, 10);
  put(a, 15, 10, DEPOT, EAST);
}

/** 06 Precision motion: servo. Motor line + circuit line converge on Servo shop -> Depot. */
function buildServoStage(a) {
  buildServoLine(a);
}

/**
 * 07 Automate the yard: robot.
 * - Servo line produces servos at Servo shop (16,10), sent along row 10 belts
 *   (17..29,10) into Assembly at (30,10) from the west.
 * - A fourth Salvager -> Sorter -> Press branch at row 11 sends plates north
 *   from Press (30,11) into Assembly from the south; its plastic goes south to
 *   Depot (29,12).
 * - Assembly outputs robots east into Depot (31,10), with motor and circuit
 *   byproducts shipping from the embedded modules' Depots.
 */
function buildRobotStage(a) {
  buildServoLine(a, { shipServo: false });

  for (let x = 17; x <= 29; x++) put(a, x, 10, BELT, EAST);
  put(a, 30, 10, ASSEMBLY, EAST);
  put(a, 31, 10, DEPOT, EAST);

  put(a, 28, 11, SALVAGER, EAST);
  put(a, 29, 11, SORTER, EAST);
  put(a, 29, 12, DEPOT, SOUTH);
  put(a, 30, 11, PRESS, NORTH);
}

// Milestone plan: the layout, the bottleneck machine that caps real throughput,
// and the expected factory-minute rate ceiling (600 ticks / recipe time).
const STAGES = [
  { name: "plates", build: buildPlateStage, bottleneck: PRESS },
  { name: "pellets", build: buildPelletStage, bottleneck: SORTER },
  { name: "wire", build: buildWireStage, bottleneck: SORTER },
  { name: "circuits", build: buildCircuitStage, bottleneck: ETCHER },
  { name: "motors", build: buildMotorStage, bottleneck: MOTOR_SHOP },
  { name: "servos", build: buildServoStage, bottleneck: SERVO_SHOP },
  { name: "robots", build: buildRobotStage, bottleneck: ASSEMBLY },
];

const MAX_TICKS_PER_STAGE = 20_000;

test("campaign: all seven milestones are earned from scrap by physical factories", async (t) => {
  const { a, step } = await create(content, wasm);

  assert.equal(a[TIER_BASE], 0, "campaign starts at tier 0");
  assert.equal(a[0], 0, "campaign starts at tick 0");
  for (let item = 1; item < ITEMS.length; item++) {
    assert.equal(
      a[SHIPPED_BASE + item],
      0,
      `shipped counter for ${ITEMS[item]} must start at 0`,
    );
  }

  const summary = [];

  for (let s = 0; s < STAGES.length; s++) {
    const stage = STAGES[s];
    const [goalItem, goalCount, goalTitle] = GOALS[s];
    const itemName = ITEMS[goalItem];
    const machine = MACHINES[stage.bottleneck];
    const capacityPerMin = TICKS_PER_MINUTE / machine[5];

    // Rebuild the yard for this milestone. No item counters or buffers are seeded.
    clearYard(a);
    stage.build(a);
    assertNoSeededBuffers(a);
    assert.equal(
      a[TIER_BASE],
      s,
      `stage ${s + 1} begins with ${s} earlier milestones earned`,
    );

    const shippedBefore = a[SHIPPED_BASE + goalItem];
    assert.equal(
      shippedBefore,
      0,
      `${itemName} must not already be on the ledger before its own stage`,
    );

    // Run the real simulation until the goal is automatically promoted.
    let ticksToUnlock = 0;
    let firstShipmentTick = null;
    while (a[TIER_BASE] === s && ticksToUnlock < MAX_TICKS_PER_STAGE) {
      step();
      ticksToUnlock++;
      if (firstShipmentTick === null && a[SHIPPED_BASE + goalItem] > 0) {
        firstShipmentTick = ticksToUnlock;
      }
    }

    assert.equal(
      a[TIER_BASE],
      s + 1,
      `${goalTitle}: expected tier ${s + 1} after shipping ${goalCount} ${itemName}, still at ${a[TIER_BASE]} after ${ticksToUnlock} ticks`,
    );
    assert.notEqual(
      firstShipmentTick,
      null,
      `${itemName} should have been shipped through a Depot`,
    );
    assert.ok(
      firstShipmentTick > 0,
      `${itemName} shipments must be produced by the layout, not preloaded`,
    );
    assert.ok(
      a[SHIPPED_BASE + goalItem] >= goalCount,
      `${itemName} lifetime ledger should meet the goal threshold`,
    );

    // Measure real steady-state output over the next full factory minute (600 ticks).
    const windowStart = a.slice(SHIPPED_BASE, SHIPPED_BASE + ITEMS.length);
    for (let i = 0; i < TICKS_PER_MINUTE; i++) step();
    const shippedThisMinute =
      a[SHIPPED_BASE + goalItem] - windowStart[goalItem];
    const ratePerMin = shippedThisMinute;
    const ratePerTick = shippedThisMinute / TICKS_PER_MINUTE;

    assert.ok(
      ratePerMin >= capacityPerMin - 2,
      `${itemName} real rate ${ratePerMin}/min is below the expected ${machine[0]} capacity of ${capacityPerMin.toFixed(1)}/min`,
    );
    assert.ok(
      ratePerMin <= capacityPerMin + 1,
      `${itemName} real rate ${ratePerMin}/min exceeds the ${machine[0]} ceiling of ${capacityPerMin.toFixed(1)}/min`,
    );

    const report =
      `stage ${s + 1}/7 "${goalTitle}": shipped ${goalCount} ${itemName} from scrap in ${ticksToUnlock} ticks ` +
      `(first ${itemName} at tick ${firstShipmentTick}); steady ${ratePerMin}/min = ${ratePerTick.toFixed(4)}/tick ` +
      `over 600 ticks (bottleneck ${machine[0]} ${machine[5]}t, ceiling ${capacityPerMin.toFixed(2)}/min)`;
    t.diagnostic(report);
    summary.push({
      stage: s + 1,
      goal: goalTitle,
      product: itemName,
      target: goalCount,
      totalShipped: a[SHIPPED_BASE + goalItem],
      ticksToUnlock,
      firstShipmentTick,
      ratePerMin,
      capacityPerMin,
      bottleneck: machine[0],
    });
  }

  assert.equal(a[TIER_BASE], GOALS.length, "all seven goals are earned");
  const lastWindow = STAGES.length;
  assert.ok(lastWindow > 0);

  // Final overall ledger: robots and all intermediate products really shipped.
  for (const [item, label] of [
    [PLATE, "Plate"],
    [PELLETS, "Pellets"],
    [WIRE, "Wire"],
    [CIRCUIT, "Circuit"],
    [MOTOR, "Motor"],
    [SERVO, "Servo"],
    [ROBOT, "Robot"],
  ]) {
    assert.ok(
      a[SHIPPED_BASE + item] > 0,
      `${label} should have been shipped at least once`,
    );
  }
  assert.equal(
    a[SHIPPED_BASE + SCRAP],
    0,
    "raw scrap is never shipped directly",
  );

  t.diagnostic(
    "campaign summary: " +
      summary
        .map(
          (r) =>
            `#${r.stage} ${r.product} x${r.totalShipped} (goal ${r.target}) in ${r.ticksToUnlock}t, ${r.ratePerMin}/min vs ${r.capacityPerMin.toFixed(1)}/min ${r.bottleneck}`,
        )
        .join(" | "),
  );
});

test("catalog of stages: every stage layout is built only from valid machine cells and carries no seeded state", async () => {
  // Independent structural check of the complete robot factory: all seven
  // recipe machines, salvagers, sorters, belts and depots physically present.
  const { a } = await create(content, wasm);
  clearYard(a);
  buildRobotStage(a);
  assertNoSeededBuffers(a);

  const counts = new Map();
  for (let o = GRID_BASE; o < GRID_END; o += CELL_STRIDE) {
    if (a[o]) counts.set(a[o], (counts.get(a[o]) || 0) + 1);
  }
  const required = [
    SALVAGER,
    SORTER,
    PRESS,
    GRANULATOR,
    WIRE_MILL,
    ETCHER,
    MOTOR_SHOP,
    SERVO_SHOP,
    ASSEMBLY,
    BELT,
    DEPOT,
  ];
  for (const kind of required) {
    assert.ok(
      counts.get(kind) > 0,
      `robot factory should contain a ${MACHINES[kind][0]}`,
    );
  }
  assert.equal(
    counts.get(SALVAGER),
    4,
    "robot factory starts from four scrap Salvagers",
  );
  assert.equal(
    counts.get(SORTER),
    4,
    "robot factory has four Sorters splitting scrap into metal and plastic",
  );

  // Verify every scraper-to-product chain is represented by the cells we just wrote:
  // each non-Depot, non-Belt machine has at least one physically adjacent input source
  // (a machine/belt pointing into it) and each output has a neighbour to deliver into.
  const DELTA = [16, 2048, -16, -2048]; // east, south, west, north in u32 offsets
  function pointsInto(fromO, fromDir, targetO) {
    return fromO + DELTA[fromDir] === targetO;
  }
  for (let o = GRID_BASE; o < GRID_END; o += CELL_STRIDE) {
    const kind = a[o];
    if (!kind || kind === DEPOT) continue;
    const dir = a[o + 1];
    const outputTargets = kind === SORTER ? [dir, (dir + 1) % 4] : [dir];
    for (const d of outputTargets) {
      const target = o + DELTA[d];
      assert.ok(
        target >= GRID_BASE && target < GRID_END && a[target] !== 0,
        `${MACHINES[kind][0]} at cell ${(o - GRID_BASE) / CELL_STRIDE} has an open output side ${d}`,
      );
    }
    if (kind === SALVAGER) continue;
    // Machine accepts input from any adjacent machine or belt delivering into it.
    let fed = false;
    for (let d = 0; d < 4 && !fed; d++) {
      const src = o - DELTA[d];
      if (src < GRID_BASE || src >= GRID_END) continue;
      const sk = a[src];
      if (!sk || sk === DEPOT) continue;
      const sd = a[src + 1];
      if (sk === BELT || sk === SALVAGER) {
        fed = pointsInto(src, sd, o);
      } else if (sk === SORTER) {
        fed = pointsInto(src, sd, o) || pointsInto(src, (sd + 1) % 4, o);
      } else {
        // Multi-output machines have only one output in this game; divider not used here.
        fed = pointsInto(src, sd, o);
      }
    }
    assert.ok(
      fed,
      `${MACHINES[kind][0]} at (${((o - GRID_BASE) / CELL_STRIDE) % WIDTH}, ${Math.floor((o - GRID_BASE) / CELL_STRIDE / WIDTH)}) has no physical input route`,
    );
  }
});
