import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";

const content = JSON.parse(
    readFileSync(new URL("../../web/content.json", import.meta.url), "utf8"),
  ),
  wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));
const cellOffset = (x, y) => 1024 + ((64 + y) * 128 + (64 + x)) * 16;
const boot = (data = content, options) => create(data, wasm, options);
const emptyCell = (yardState, x, y) => {
  const offset = cellOffset(x, y);
  yardState.fill(0, offset, offset + 16);
  return offset;
};

test("engine adapter combines routing, world and construction surfaces", async () => {
  const sim = await boot(content, { seed: 317 }),
    packageSymbols = readFileSync(
      new URL("../../package.blood", import.meta.url),
      "utf8",
    );
  assert.equal(sim.world.seed, 317);
  for (const method of ["connect", "detour"])
    assert.equal(typeof sim[method], "function");
  for (const method of [
    "needsConstructionKit",
    "commission",
    "machineCost",
    "creditShortfall",
    "placementStatus",
    "placeMachine",
    "removeMachine",
    "blueprintCost",
    "blueprintQuote",
    "buildBlueprint",
    "beginEdit",
    "finishEdit",
    "applyUndoBill",
    "terrainBlocked",
    "setTerrainBlocked",
    "loadTerrain",
    "loadDeposits",
    "depositType",
  ])
    assert.equal(typeof sim[method], "function", method);
  for (const symbol of [
    "tick",
    "research",
    "refresh_grid",
    "needs_kit",
    "commission",
    "connect",
    "detour",
    "generate_world",
    "industrial_terrain",
    "obstacle",
    "machine_cost",
    "credit_shortfall",
    "placement_status",
    "place_machine",
    "remove_machine",
    "begin_edit",
    "finish_edit",
    "apply_undo_bill",
    "set_terrain_blocked",
    "blueprint_cost",
    "blueprint_quote",
    "blueprint_build",
  ])
    assert.match(packageSymbols, new RegExp(`"${symbol}"`), symbol);
});

test("machine prices come from content and single placement charges or refuses legally", async () => {
  const {
    a: yardState,
    machineCost,
    creditShortfall,
    placementStatus,
    placeMachine,
    setTerrainBlocked,
  } = await boot();
  const salvagerCost = content.machines[2][6];
  assert.equal(machineCost(2), salvagerCost);
  assert.equal(machineCost(5), content.machines[5][6]);
  assert.equal(machineCost(19), content.machines[19][6]);

  yardState[1] = 100;
  assert.equal(creditShortfall(2), 0);
  yardState[1] = 10;
  assert.equal(creditShortfall(2), salvagerCost - 10);

  const first = emptyCell(yardState, 10, 10);
  yardState[1] = 100;
  assert.equal(placementStatus(first, 2), 0);
  assert.equal(placeMachine(first, 2, 1, 0), true);
  assert.equal(yardState[1], 100 - salvagerCost);
  assert.equal(yardState[first], 2);
  assert.equal(yardState[first + 1], 1);

  const second = emptyCell(yardState, 11, 10);
  yardState[1] = salvagerCost - 1;
  assert.equal(placeMachine(second, 2, 0, 0), false);
  assert.equal(yardState[1], salvagerCost - 1);
  assert.equal(yardState[second], 0);

  assert.equal(placementStatus(first, 3) & 16, 16);
  yardState[1] = 100;
  assert.equal(placeMachine(first, 3, 0, 0), false);
  assert.equal(yardState[first], 2);
  assert.equal(yardState[1], 100);

  const belt = emptyCell(yardState, 12, 10);
  yardState[belt] = 1;
  yardState[belt + 1] = 2;
  yardState[belt + 4] = 7;
  yardState[1] = 100;
  assert.equal(placeMachine(belt, 3, 1, 0), true);
  assert.equal(yardState[belt], 3);
  assert.equal(yardState[belt + 1], 1);
  assert.equal(yardState[belt + 4], 0);
  assert.equal(yardState[1], 100 - content.machines[3][6]);

  const flooded = emptyCell(yardState, 13, 10);
  assert.equal(setTerrainBlocked(flooded, true), true);
  assert.equal(placementStatus(flooded, 2) & 1, 1);
  yardState[1] = 100;
  assert.equal(placeMachine(flooded, 2, 0, 0), false);
  assert.equal(yardState[1], 100);
  assert.equal(setTerrainBlocked(flooded, false), true);
  assert.equal(placementStatus(flooded, 2), 0);

  const industrial = await boot();
  industrial.a[399] = 2;
  const depot = emptyCell(industrial.a, 5, 5);
  assert.equal(industrial.placementStatus(depot, 4) & 2, 2);
  industrial.a[1] = 100;
  assert.equal(industrial.placeMachine(depot, 4, 0, 0), false);
  assert.equal(industrial.machineCost(19), 25);
});

test("seeded deposits restrict salvagers and diggers through Blood", async () => {
  const {
      a: yardState,
      placementStatus,
      placeMachine,
      depositType,
      loadTerrain,
      loadDeposits,
      blueprintQuote,
      world: data,
    } = await boot(content, { seed: 317 }),
    deposit = data.wrecks.find(([, , machineType]) => machineType === 2),
    copper = data.wrecks.find(([, , machineType]) => machineType === 14),
    server = data.wrecks.find(([, , machineType]) => machineType === 15),
    depositOffset = cellOffset(deposit[0], deposit[1]),
    copperOffset = cellOffset(copper[0], copper[1]),
    serverOffset = cellOffset(server[0], server[1]),
    blockedTile = [...data.blocked].find(
      (cell) => !data.wrecks.some(([x, y]) => cell === cellOffset(x, y)),
    );
  assert.equal(depositType(depositOffset), 2);
  assert.equal(depositType(copperOffset), 14);
  assert.equal(depositType(serverOffset), 15);
  assert.equal(placementStatus(blockedTile, 1) & 1, 1);

  loadTerrain(new Set());
  assert.equal(placementStatus(blockedTile, 1) & 1, 0);
  yardState[1] = 1000;
  const open = emptyCell(yardState, 20, 20);
  assert.equal(placementStatus(open, 2) & 4, 4);
  assert.equal(placeMachine(open, 2, 0, 0), false);
  assert.equal(placementStatus(depositOffset, 2), 0);
  assert.equal(placeMachine(depositOffset, 2, 0, 0), true);

  const diggerAtCopper = emptyCell(yardState, copper[0], copper[1]);
  assert.equal(placementStatus(diggerAtCopper, 14), 0);
  assert.equal(placementStatus(diggerAtCopper, 15) & 8, 8);
  assert.equal(placeMachine(diggerAtCopper, 15, 0, 0), false);
  assert.equal(placeMachine(diggerAtCopper, 14, 0, 0), true);

  const diggerOpen = emptyCell(yardState, 21, 20);
  assert.equal(placementStatus(diggerOpen, 15) & 8, 8);
  assert.equal(placeMachine(diggerOpen, 15, 0, 0), false);

  loadDeposits(new Map());
  const cleared = emptyCell(yardState, 22, 20);
  assert.equal(placementStatus(cleared, 2) & 4, 4);
  const mismatchAnchor = cellOffset(23, 20),
    mismatch = blueprintQuote(mismatchAnchor, [[0, 0, 2, 0, 0]]);
  assert.equal(mismatch.conflictCount, 1);
  assert.equal(mismatch.canBuild, false);
});

test("remove refunds price and boosted motors while preserving eligibility", async () => {
  const { a: yardState, machineCost, removeMachine } = await boot();
  const press = emptyCell(yardState, 4, 4);
  const price = machineCost(5);
  yardState[press] = 5;
  yardState[press + 1] = 2;
  yardState[press + 14] = 1;
  yardState[1] = 40;
  yardState[7] = 5;
  assert.equal(removeMachine(press), true);
  assert.equal(yardState[1], 40 + price);
  assert.equal(yardState[7], 2);
  assert.equal(yardState[press], 0);
  for (let slot = 0; slot < 16; slot++)
    assert.equal(yardState[press + slot], 0);
  assert.equal(removeMachine(press), false);

  const site = emptyCell(yardState, 5, 4);
  yardState[site] = 16;
  yardState[1] = 10;
  assert.equal(removeMachine(site), false);
  assert.equal(yardState[site], 16);
  assert.equal(yardState[1], 10);

  const industrial = await boot();
  industrial.a[399] = 2;
  const depot = emptyCell(industrial.a, 5, 5);
  industrial.a[depot] = 4;
  industrial.a[1] = 10;
  assert.equal(industrial.removeMachine(depot), false);
  assert.equal(industrial.a[depot], 4);
  assert.equal(industrial.a[1], 10);
});

test("undo bills snapshot resources, refund, and enforce affordability", async () => {
  const {
    a: yardState,
    machineCost,
    placeMachine,
    removeMachine,
    beginEdit,
    finishEdit,
    applyUndoBill,
  } = await boot();
  const machine = emptyCell(yardState, 6, 6),
    price = machineCost(2);
  yardState[1] = 100;
  yardState[3] = 2;
  yardState[4] = 1;
  yardState[7] = 4;
  beginEdit();
  assert.equal(placeMachine(machine, 2, 0, 0), true);
  const placementBill = finishEdit();
  assert.deepEqual(placementBill, [price, 0, 0, 0]);
  assert.equal(applyUndoBill(placementBill), true);
  assert.equal(yardState[1], 100);
  assert.equal(yardState[3], 2);
  assert.equal(yardState[4], 1);
  assert.equal(yardState[7], 4);

  const boosted = emptyCell(yardState, 7, 6);
  yardState[boosted] = 5;
  yardState[boosted + 14] = 1;
  yardState[1] = 0;
  yardState[7] = 5;
  beginEdit();
  assert.equal(removeMachine(boosted), true);
  const refundBill = finishEdit();
  assert.deepEqual(refundBill, [-machineCost(5), 0, 0, 3]);
  yardState[1] = 10;
  assert.equal(applyUndoBill(refundBill), false);
  assert.equal(yardState[1], 10);
  assert.equal(yardState[7], 2);
  yardState[1] = 100;
  assert.equal(applyUndoBill(refundBill), true);
  assert.equal(yardState[1], 100 - machineCost(5));
  assert.equal(yardState[7], 5);

  beginEdit();
  yardState[7] += 3;
  const boostBill = finishEdit();
  assert.deepEqual(boostBill, [0, 0, 0, -3]);
  assert.equal(applyUndoBill(boostBill), true);
  assert.equal(yardState[7], 5);
});

test("blueprint quote computes bill, conflicts, and rejects unaffordable builds", async () => {
  const {
    a: yardState,
    blueprintCost,
    blueprintQuote,
    buildBlueprint,
    setTerrainBlocked,
    loadTerrain,
  } = await boot();
  loadTerrain(new Set());
  const anchor = cellOffset(10, 10),
    tiles = [
      [0, 0, 8, 0, 2],
      [1, 0, 1, 1, 0],
      [0, 1, 4, 0, 0],
      [1, 1, 10, 3, 1],
    ],
    expectedCost =
      content.machines[8][6] +
      content.machines[1][6] +
      content.machines[4][6] +
      content.machines[10][6];
  assert.equal(blueprintCost(tiles), expectedCost);
  yardState[1] = 200;
  yardState[36] = 10;
  yardState[3] = 0;
  yardState[40] = 3;
  yardState[4] = 0;
  let quote = blueprintQuote(anchor, tiles);
  assert.equal(quote.cost, expectedCost);
  assert.equal(quote.plates, 2);
  assert.equal(quote.robotsSpent, 1);
  assert.equal(quote.plateCost, 0);
  assert.equal(quote.robotsAvailable, 3);
  assert.equal(quote.platesAvailable, 10);
  assert.equal(quote.creditShortfall, 0);
  assert.equal(quote.plateShortfall, 0);
  assert.equal(quote.conflictCount, 0);
  assert.equal(quote.blocked, false);
  assert.equal(quote.canBuild, true);

  yardState[1] = 100;
  quote = blueprintQuote(anchor, tiles);
  assert.equal(quote.creditShortfall, expectedCost - 100);
  assert.equal(quote.canBuild, false);
  assert.equal(buildBlueprint(anchor, tiles), false);
  assert.equal(yardState[1], 100);

  const plates = Array.from({ length: 6 }, (_, index) => [index, 0, 8, 0, 0]);
  yardState[1] = 1000;
  yardState[36] = 4;
  yardState[3] = 0;
  yardState[40] = 0;
  yardState[4] = 0;
  quote = blueprintQuote(anchor, plates);
  assert.equal(quote.plates, 6);
  assert.equal(quote.robotsSpent, 0);
  assert.equal(quote.plateCost, 6);
  assert.equal(quote.platesAvailable, 4);
  assert.equal(quote.plateShortfall, 2);
  assert.equal(quote.canBuild, false);
  assert.equal(buildBlueprint(anchor, plates), false);
  yardState[40] = 1;
  quote = blueprintQuote(anchor, plates);
  assert.equal(quote.robotsSpent, 1);
  assert.equal(quote.plateCost, 1);
  assert.equal(quote.plateShortfall, 0);
  assert.equal(quote.canBuild, true);

  const occupied = anchor + 16;
  yardState[occupied] = 1;
  const blocked = anchor + 32;
  setTerrainBlocked(blocked, true);
  const edgeAnchor = cellOffset(62, 0);
  const conflictTiles = [
    [0, 0, 8, 0, 0],
    [1, 0, 8, 0, 0],
    [2, 0, 8, 0, 0],
    [0, 1, 14, 0, 0],
  ];
  const edgeTiles = [
    [0, 0, 8, 0, 0],
    [1, 0, 8, 0, 0],
  ];
  quote = blueprintQuote(anchor, conflictTiles);
  assert.deepEqual([...quote.conflicts].sort(), [1, 2, 3]);
  assert.equal(quote.conflictCount, 3);
  assert.equal(quote.blocked, true);
  assert.equal(quote.canBuild, false);
  const beforeState = Array.from(yardState.slice(0, 64));
  assert.equal(buildBlueprint(anchor, conflictTiles), false);
  assert.deepEqual(Array.from(yardState.slice(0, 64)), beforeState);
  assert.equal(yardState[anchor], 0);
  const edgeQuote = blueprintQuote(edgeAnchor, edgeTiles);
  assert.deepEqual([...edgeQuote.conflicts], [1]);

  const industrial = await boot();
  industrial.loadTerrain(new Set());
  industrial.loadDeposits(new Map());
  industrial.a[399] = 2;
  const depotQuote = industrial.blueprintQuote(cellOffset(0, 0), [
    [0, 0, 4, 0, 0],
  ]);
  assert.equal(depotQuote.conflictCount, 1);
  assert.equal(depotQuote.canBuild, false);
});

test("blueprint build charges resources, writes tiles, and settles prepaid commissions", async () => {
  const {
    a: yardState,
    machineCost,
    blueprintQuote,
    buildBlueprint,
    beginEdit,
    finishEdit,
    applyUndoBill,
    loadTerrain,
    loadDeposits,
  } = await boot();
  loadTerrain(new Set());
  loadDeposits(new Map());
  yardState[399] = 2;
  const anchor = cellOffset(20, 20),
    tiles = [
      [0, 0, 2, 0, 0],
      [1, 0, 8, 0, 7],
      [2, 0, 8, 1, 0],
      [3, 0, 8, 2, 0],
      [4, 0, 8, 3, 0],
      [5, 0, 8, 0, 0],
      [6, 0, 8, 1, 0],
    ],
    cost = machineCost(2) + 6 * machineCost(8);
  yardState[1] = 1000;
  yardState[36] = 10;
  yardState[3] = 2;
  yardState[40] = 1;
  yardState[4] = 0;
  yardState[7] = 5;
  const quote = blueprintQuote(anchor, tiles);
  assert.equal(quote.cost, cost);
  assert.equal(quote.plates, 7);
  assert.equal(quote.robotsSpent, 1);
  assert.equal(quote.plateCost, 2);
  assert.equal(quote.canBuild, true);

  beginEdit();
  assert.equal(buildBlueprint(anchor, tiles), true);
  const bill = finishEdit();
  assert.deepEqual(bill, [cost, -2, -1, 0]);
  assert.equal(yardState[1], 1000 - cost);
  assert.equal(yardState[3], 4);
  assert.equal(yardState[4], 1);
  assert.equal(yardState[7], 5);

  for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++) {
    const [x, y, machineType, direction, config] = tiles[tileIndex],
      offset = anchor + x * 16 + y * 2048;
    assert.equal(yardState[offset], machineType);
    assert.equal(yardState[offset + 1], direction);
    assert.equal(yardState[offset + 15], config);
  }
  // The non-kit Salvager does not consume a prepaid build. The five robots
  // cover the first five kit shops; the sixth needs a physical kit.
  assert.equal(yardState[anchor + 16 + 10], 0);
  assert.equal(yardState[anchor + 16 * 2 + 10], 0);
  assert.equal(yardState[anchor + 16 * 3 + 10], 0);
  assert.equal(yardState[anchor + 16 * 4 + 10], 0);
  assert.equal(yardState[anchor + 16 * 5 + 10], 0);
  assert.equal(yardState[anchor + 16 * 6 + 10], 1);

  assert.equal(applyUndoBill(bill), true);
  assert.equal(yardState[1], 1000);
  assert.equal(yardState[3], 2);
  assert.equal(yardState[4], 0);
  assert.equal(yardState[7], 5);
});
