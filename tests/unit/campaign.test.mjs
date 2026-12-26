// Campaign acceptance test for Slagworks.
// Run with: node --test tests/unit/campaign.test.mjs
//
// Each milestone is earned by a real, physically routed factory built on the
// 128x128 cell grid: Salvager -> Sorter -> ... -> Depot. Nothing is seeded into
// item counters or machine input/output buffers. Between milestones the yard is
// cleared and a new layout is built, while the engine's earned tier, lifetime
// shipped ledger and cash carry forward naturally.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";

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
  readFileSync(new URL("../../web/content.json", import.meta.url), "utf8"),
);
const wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));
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
function put(yardState, x, y, kind, direction = EAST) {
  const recordOffset = cellOffset(x, y);
  yardState.fill(0, recordOffset, recordOffset + CELL_STRIDE);
  yardState[recordOffset] = kind;
  yardState[recordOffset + 1] = direction;
}

/** Remove the whole previous factory from the yard, leaving engine progress alone. */
function clearYard(yardState) {
  yardState.fill(0, GRID_BASE, GRID_END);
}

/** Guard: no cell may begin a stage with prefilled output, progress or input buffers. */
function assertNoSeededBuffers(yardState) {
  for (
    let recordOffset = GRID_BASE;
    recordOffset < GRID_END;
    recordOffset += CELL_STRIDE
  ) {
    if (!yardState[recordOffset]) continue;
    for (let slot = 2; slot < 11; slot++) {
      assert.equal(
        yardState[recordOffset + slot],
        0,
        `cell at (${((recordOffset - GRID_BASE) / CELL_STRIDE) % WIDTH}, ${Math.floor((recordOffset - GRID_BASE) / CELL_STRIDE / WIDTH)}) has preloaded slot ${slot}`,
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
function buildCircuitModule(yardState, baseX, baseY) {
  put(yardState, baseX, baseY, SALVAGER, EAST);
  put(yardState, baseX + 1, baseY, SORTER, EAST);
  put(yardState, baseX + 2, baseY, WIRE_MILL, EAST);
  put(yardState, baseX + 3, baseY, BELT, SOUTH);

  put(yardState, baseX + 1, baseY + 1, GRANULATOR, EAST);
  put(yardState, baseX + 2, baseY + 1, BELT, EAST);
  put(yardState, baseX + 3, baseY + 1, ETCHER, EAST);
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
function buildMotorModule(yardState, motorX, motorY) {
  put(yardState, motorX, motorY, SALVAGER, EAST);
  put(yardState, motorX + 1, motorY, SORTER, EAST);
  put(yardState, motorX + 2, motorY, WIRE_MILL, EAST);
  put(yardState, motorX + 3, motorY, BELT, EAST);
  put(yardState, motorX + 4, motorY, MOTOR_SHOP, EAST);
  put(yardState, motorX + 1, motorY + 1, DEPOT, SOUTH);

  put(yardState, motorX + 2, motorY + 1, SALVAGER, EAST);
  put(yardState, motorX + 3, motorY + 1, SORTER, EAST);
  put(yardState, motorX + 4, motorY + 1, PRESS, NORTH);
  put(yardState, motorX + 3, motorY + 2, DEPOT, SOUTH);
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
function buildServoLine(yardState, { shipServo = true } = {}) {
  buildMotorModule(yardState, 10, 10);
  put(yardState, 15, 10, BELT, EAST);
  put(yardState, 16, 10, SERVO_SHOP, EAST);

  buildCircuitModule(yardState, 10, 16);
  put(yardState, 14, 17, BELT, EAST);
  put(yardState, 15, 17, BELT, EAST);
  for (const y of [17, 16, 15, 14, 13, 12, 11])
    put(yardState, 16, y, BELT, NORTH);

  if (shipServo) put(yardState, 17, 10, DEPOT, EAST);
}

// ---------------------------------------------------------------------------
// Stage layouts, one per milestone. All are built only from scrap Salvagers.
// ---------------------------------------------------------------------------

/** 01 Clear the sorter: plates. Salvager -> Sorter -> Press -> Depot, plastic to south Depot. */
function buildPlateStage(yardState) {
  put(yardState, 10, 10, SALVAGER, EAST);
  put(yardState, 11, 10, SORTER, EAST);
  put(yardState, 12, 10, PRESS, EAST);
  put(yardState, 13, 10, DEPOT, EAST);
  put(yardState, 11, 11, DEPOT, SOUTH);
}

/** 02 Reclaim plastic: pellets. Sorter metal to east Depot; plastic south to Granulator -> Depot. */
function buildPelletStage(yardState) {
  put(yardState, 10, 10, SALVAGER, EAST);
  put(yardState, 11, 10, SORTER, EAST);
  put(yardState, 12, 10, DEPOT, EAST);
  put(yardState, 11, 11, GRANULATOR, EAST);
  put(yardState, 12, 11, DEPOT, EAST);
}

/** 03 Draw wire: wire. Sorter metal east to Wire mill -> Depot; plastic south to Depot. */
function buildWireStage(yardState) {
  put(yardState, 10, 10, SALVAGER, EAST);
  put(yardState, 11, 10, SORTER, EAST);
  put(yardState, 12, 10, WIRE_MILL, EAST);
  put(yardState, 13, 10, DEPOT, EAST);
  put(yardState, 11, 11, DEPOT, SOUTH);
}

/** 04 Printed circuits: circuit. Shared two-input circuit module, circuit to east Depot. */
function buildCircuitStage(yardState) {
  buildCircuitModule(yardState, 10, 10);
  put(yardState, 14, 11, DEPOT, EAST);
}

/** 05 Drive systems: motor. Two Salvager -> Sorter branches feed wire and plates into Motor shop -> Depot. */
function buildMotorStage(yardState) {
  buildMotorModule(yardState, 10, 10);
  put(yardState, 15, 10, DEPOT, EAST);
}

/** 06 Precision motion: servo. Motor line + circuit line converge on Servo shop -> Depot. */
function buildServoStage(yardState) {
  buildServoLine(yardState);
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
function buildRobotStage(yardState) {
  buildServoLine(yardState, { shipServo: false });

  for (let x = 17; x <= 29; x++) put(yardState, x, 10, BELT, EAST);
  put(yardState, 30, 10, ASSEMBLY, EAST);
  put(yardState, 31, 10, DEPOT, EAST);

  put(yardState, 28, 11, SALVAGER, EAST);
  put(yardState, 29, 11, SORTER, EAST);
  put(yardState, 29, 12, DEPOT, SOUTH);
  put(yardState, 30, 11, PRESS, NORTH);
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

test("campaign: all seven milestones are earned from scrap by physical factories", async (testContext) => {
  const { a: yardState, step } = await create(content, wasm);

  assert.equal(yardState[TIER_BASE], 0, "campaign starts at tier 0");
  assert.equal(yardState[0], 0, "campaign starts at tick 0");
  for (let item = 1; item < ITEMS.length; item++) {
    assert.equal(
      yardState[SHIPPED_BASE + item],
      0,
      `shipped counter for ${ITEMS[item]} must start at 0`,
    );
  }

  const summary = [];

  for (let stageIndex = 0; stageIndex < STAGES.length; stageIndex++) {
    const stage = STAGES[stageIndex];
    const [goalItem, goalCount, goalTitle] = GOALS[stageIndex];
    const itemName = ITEMS[goalItem];
    const machine = MACHINES[stage.bottleneck];
    const capacityPerMin = TICKS_PER_MINUTE / machine[5];

    // Rebuild the yard for this milestone. No item counters or buffers are seeded.
    clearYard(yardState);
    stage.build(yardState);
    assertNoSeededBuffers(yardState);
    assert.equal(
      yardState[TIER_BASE],
      stageIndex,
      `stage ${stageIndex + 1} begins with ${stageIndex} earlier milestones earned`,
    );

    const shippedBefore = yardState[SHIPPED_BASE + goalItem];
    assert.equal(
      shippedBefore,
      0,
      `${itemName} must not already be on the ledger before its own stage`,
    );

    // Run the real simulation until the goal is automatically promoted.
    let ticksToUnlock = 0;
    let firstShipmentTick = null;
    while (
      yardState[TIER_BASE] === stageIndex &&
      ticksToUnlock < MAX_TICKS_PER_STAGE
    ) {
      step();
      ticksToUnlock++;
      if (
        firstShipmentTick === null &&
        yardState[SHIPPED_BASE + goalItem] > 0
      ) {
        firstShipmentTick = ticksToUnlock;
      }
    }

    assert.equal(
      yardState[TIER_BASE],
      stageIndex + 1,
      `${goalTitle}: expected tier ${stageIndex + 1} after shipping ${goalCount} ${itemName}, still at ${yardState[TIER_BASE]} after ${ticksToUnlock} ticks`,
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
      yardState[SHIPPED_BASE + goalItem] >= goalCount,
      `${itemName} lifetime ledger should meet the goal threshold`,
    );

    // Measure real steady-state output over the next full factory minute (600 ticks).
    const windowStart = yardState.slice(
      SHIPPED_BASE,
      SHIPPED_BASE + ITEMS.length,
    );
    for (let tickIndex = 0; tickIndex < TICKS_PER_MINUTE; tickIndex++) step();
    const shippedThisMinute =
      yardState[SHIPPED_BASE + goalItem] - windowStart[goalItem];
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
      `stage ${stageIndex + 1}/7 "${goalTitle}": shipped ${goalCount} ${itemName} from scrap in ${ticksToUnlock} ticks ` +
      `(first ${itemName} at tick ${firstShipmentTick}); steady ${ratePerMin}/min = ${ratePerTick.toFixed(4)}/tick ` +
      `over 600 ticks (bottleneck ${machine[0]} ${machine[5]}t, ceiling ${capacityPerMin.toFixed(2)}/min)`;
    testContext.diagnostic(report);
    summary.push({
      stage: stageIndex + 1,
      goal: goalTitle,
      product: itemName,
      target: goalCount,
      totalShipped: yardState[SHIPPED_BASE + goalItem],
      ticksToUnlock,
      firstShipmentTick,
      ratePerMin,
      capacityPerMin,
      bottleneck: machine[0],
    });
  }

  assert.equal(
    yardState[TIER_BASE],
    GOALS.length,
    "all seven goals are earned",
  );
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
      yardState[SHIPPED_BASE + item] > 0,
      `${label} should have been shipped at least once`,
    );
  }
  assert.equal(
    yardState[SHIPPED_BASE + SCRAP],
    0,
    "raw scrap is never shipped directly",
  );

  testContext.diagnostic(
    "campaign summary: " +
      summary
        .map(
          (radius) =>
            `#${radius.stage} ${radius.product} x${radius.totalShipped} (goal ${radius.target}) in ${radius.ticksToUnlock}t, ${radius.ratePerMin}/min vs ${radius.capacityPerMin.toFixed(1)}/min ${radius.bottleneck}`,
        )
        .join(" | "),
  );
});

test("catalog of stages: every stage layout is built only from valid machine cells and carries no seeded state", async () => {
  // Independent structural check of the complete robot factory: all seven
  // recipe machines, salvagers, sorters, belts and depots physically present.
  const { a: yardState } = await create(content, wasm);
  clearYard(yardState);
  buildRobotStage(yardState);
  assertNoSeededBuffers(yardState);

  const counts = new Map();
  for (
    let recordOffset = GRID_BASE;
    recordOffset < GRID_END;
    recordOffset += CELL_STRIDE
  ) {
    if (yardState[recordOffset])
      counts.set(
        yardState[recordOffset],
        (counts.get(yardState[recordOffset]) || 0) + 1,
      );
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
  for (
    let recordOffset = GRID_BASE;
    recordOffset < GRID_END;
    recordOffset += CELL_STRIDE
  ) {
    const kind = yardState[recordOffset];
    if (!kind || kind === DEPOT) continue;
    const buildDirection = yardState[recordOffset + 1];
    const outputTargets =
      kind === SORTER
        ? [buildDirection, (buildDirection + 1) % 4]
        : [buildDirection];
    for (const direction of outputTargets) {
      const target = recordOffset + DELTA[direction];
      assert.ok(
        target >= GRID_BASE && target < GRID_END && yardState[target] !== 0,
        `${MACHINES[kind][0]} at cell ${(recordOffset - GRID_BASE) / CELL_STRIDE} has an open output side ${direction}`,
      );
    }
    if (kind === SALVAGER) continue;
    // Machine accepts input from any adjacent machine or belt delivering into it.
    let fed = false;
    for (let direction = 0; direction < 4 && !fed; direction++) {
      const sourceOffset = recordOffset - DELTA[direction];
      if (sourceOffset < GRID_BASE || sourceOffset >= GRID_END) continue;
      const sourceType = yardState[sourceOffset];
      if (!sourceType || sourceType === DEPOT) continue;
      const sourceDirection = yardState[sourceOffset + 1];
      if (sourceType === BELT || sourceType === SALVAGER) {
        fed = pointsInto(sourceOffset, sourceDirection, recordOffset);
      } else if (sourceType === SORTER) {
        fed =
          pointsInto(sourceOffset, sourceDirection, recordOffset) ||
          pointsInto(sourceOffset, (sourceDirection + 1) % 4, recordOffset);
      } else {
        // Multi-output machines have only one output in this game; divider not used here.
        fed = pointsInto(sourceOffset, sourceDirection, recordOffset);
      }
    }
    assert.ok(
      fed,
      `${MACHINES[kind][0]} at (${((recordOffset - GRID_BASE) / CELL_STRIDE) % WIDTH}, ${Math.floor((recordOffset - GRID_BASE) / CELL_STRIDE / WIDTH)}) has no physical input route`,
    );
  }
});
