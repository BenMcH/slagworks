import { createRouting, ROUTING_WORD_COUNT } from "./routing.js";
import {
  WORLD_BASE,
  WORLD_BLOCKED,
  WORLD_WORDS,
  readGeneratedWorld,
} from "./world-layout.js";

const GRID_BASE = 1024,
  GRID_TILES = 128 * 128,
  POWER_BASE = 263168,
  RESERVE_REFERENCE_BASE = 279552,
  RECEIPTS_BASE = 295936,
  WORLD_BLOCKED_BASE = WORLD_BASE + WORLD_BLOCKED,
  DEPOSIT_TYPE_BASE = WORLD_BASE + WORLD_WORDS,
  BLUEPRINT_BASE = DEPOSIT_TYPE_BASE + GRID_TILES,
  MAX_BLUEPRINT_TILES = 15625,
  BLUEPRINT_STRIDE = 5,
  WORD_COUNT = BLUEPRINT_BASE + MAX_BLUEPRINT_TILES * BLUEPRINT_STRIDE;

// Construction header and result slots inside the first 1024 static words.
const SEEDED_YARD = 432,
  MACHINE_TABLE_LENGTH = 433,
  EDIT_BILL_BASE = 438,
  BLUEPRINT_RESULT_BASE = 442;

const tileIndexAt = (cellOffset) => (cellOffset - GRID_BASE) / 16;
const validTileIndex = (tileIndex) =>
  Number.isInteger(tileIndex) && tileIndex >= 0 && tileIndex < GRID_TILES;

export async function create(data, bytes, options = {}) {
  const {
    instance: { exports: wasmExports },
  } = await WebAssembly.instantiate(bytes);
  wasmExports.__wasm_call_ctors?.();
  const memoryPointer = wasmExports.blood_alloc(WORD_COUNT * 4, 16);
  if (!memoryPointer) throw Error("Allocation failed");
  const memory = new Uint32Array(
      wasmExports.memory.buffer,
      memoryPointer,
      WORD_COUNT,
    ),
    yardState = memory.subarray(0, 263168);
  memory.fill(0);
  const seed = options.seed !== undefined ? options.seed : data.seed;
  let world = null;
  if (seed) {
    const worldState = memory.subarray(WORLD_BASE, WORLD_BASE + WORLD_WORDS);
    wasmExports.generate_world(
      memoryPointer + WORLD_BASE * 4,
      WORLD_WORDS,
      seed >>> 0,
      data.projects.length,
    );
    world = readGeneratedWorld(worldState, data, seed);
    yardState[90] = 1;
    world.wrecks.forEach(([x, y], depositIndex) => {
      memory[RESERVE_REFERENCE_BASE + (y + 64) * 128 + x + 64] =
        940 + depositIndex;
      yardState[940 + depositIndex] =
        depositIndex === 0 ? 180 : 360 + ((seed + depositIndex * 107) % 480);
    });
  }
  yardState[SEEDED_YARD] = seed ? 1 : 0;
  yardState[MACHINE_TABLE_LENGTH] = data.machines.length;
  const wrecks = world ? world.wrecks : data.wrecks;
  wrecks?.forEach(([x, y, machineType]) => {
    const tileIndex = (y + 64) * 128 + x + 64;
    if (Number.isInteger(tileIndex) && tileIndex >= 0 && tileIndex < GRID_TILES)
      memory[DEPOSIT_TYPE_BASE + tileIndex] = machineType;
  });
  for (const cellOffset of (world ? world.blocked : data.blocked) || []) {
    const tileIndex = tileIndexAt(cellOffset);
    if (validTileIndex(tileIndex)) memory[WORLD_BLOCKED_BASE + tileIndex] = 1;
  }
  yardState.set(data.values, 64);
  yardState.set(data.districts.flat(), 740);
  data.machines.forEach((machineDefinition, machineIndex) => {
    if (!machineDefinition) return;
    const machineOffset = 128 + machineIndex * 10;
    yardState.set(machineDefinition.slice(1, 6), machineOffset);
    yardState[machineOffset + 5] = machineDefinition[6];
  });
  data.goals.forEach((goal, goalIndex) =>
    yardState.set(goal.slice(0, 2), 512 + goalIndex * 2),
  );
  data.contracts.forEach((contract, contractIndex) =>
    yardState.set(contract, 600 + contractIndex * 4),
  );
  data.projects.forEach((project, projectIndex) =>
    yardState.set(project[3].flat(), 700 + projectIndex * 8),
  );
  (world ? world.projects : data.projects).forEach(([, x, y], projectIndex) => {
    yardState[1012 + projectIndex] = 1024 + (64 + x) * 16 + (64 + y) * 2048;
  });
  yardState[1016] = data.machines[5][5];
  yardState[1017] = data.machines[7][5];
  data.patterns.forEach((pattern, patternIndex) =>
    yardState.set(
      [
        pattern.length,
        ...Array.from(pattern, (outlet) => Number(outlet === "B")),
      ],
      980 + patternIndex * 5,
    ),
  );
  data.tech.forEach(([, item, cost], technologyIndex) =>
    yardState.set([item, cost], 760 + technologyIndex * 2),
  );
  data.trials.forEach(([, , , firstProduct, secondProduct], challengeIndex) =>
    yardState.set([firstProduct, secondProduct], 780 + challengeIndex * 2),
  );

  function writeBlueprintTiles(anchorCellOffset, tiles) {
    if (!Array.isArray(tiles))
      throw TypeError("Blueprint tiles must be an array");
    if (tiles.length > MAX_BLUEPRINT_TILES)
      throw RangeError("Blueprint has too many tiles");
    for (let tileIndex = 0; tileIndex < tiles.length; tileIndex++) {
      const [x, y, machineType, direction = 0, config = 0] = tiles[tileIndex],
        base = BLUEPRINT_BASE + tileIndex * BLUEPRINT_STRIDE;
      memory[base] =
        anchorCellOffset === null ? 0 : anchorCellOffset + x * 16 + y * 2048;
      memory[base + 1] = machineType;
      memory[base + 2] = direction;
      memory[base + 3] = config;
      memory[base + 4] = 0;
    }
    return tiles.length;
  }

  function blueprintQuote(anchorCellOffset, tiles) {
    const tileCount = writeBlueprintTiles(anchorCellOffset, tiles);
    wasmExports.blueprint_quote(memoryPointer, WORD_COUNT, tileCount);
    const conflictCount = yardState[BLUEPRINT_RESULT_BASE],
      conflicts = new Set();
    for (let tileIndex = 0; tileIndex < tileCount; tileIndex++)
      if (memory[BLUEPRINT_BASE + tileIndex * BLUEPRINT_STRIDE + 4])
        conflicts.add(tileIndex);
    return {
      conflicts,
      conflictCount,
      blocked: conflictCount > 0,
      cost: yardState[BLUEPRINT_RESULT_BASE + 1],
      plates: yardState[BLUEPRINT_RESULT_BASE + 2],
      robotsSpent: yardState[BLUEPRINT_RESULT_BASE + 3],
      plateCost: yardState[BLUEPRINT_RESULT_BASE + 4],
      robotsAvailable: yardState[BLUEPRINT_RESULT_BASE + 5],
      platesAvailable: yardState[BLUEPRINT_RESULT_BASE + 6],
      creditShortfall: yardState[BLUEPRINT_RESULT_BASE + 7],
      plateShortfall: yardState[BLUEPRINT_RESULT_BASE + 8],
      canBuild: Boolean(yardState[BLUEPRINT_RESULT_BASE + 9]),
    };
  }

  const routing = createRouting({
    wasmExports,
    memory,
    memoryPointer,
    wordCount: WORD_COUNT,
  });
  return {
    a: yardState,
    connect: routing.connect,
    detour: routing.detour,
    receipts: memory.subarray(RECEIPTS_BASE, RECEIPTS_BASE + 4 * GRID_TILES),
    power: memory.subarray(POWER_BASE, RESERVE_REFERENCE_BASE),
    needsConstructionKit: (machineType) =>
      Boolean(wasmExports.needs_kit(yardState[399], machineType)),
    commission: (cellOffset, prepaidBuilds) =>
      wasmExports.commission(
        memoryPointer,
        WORD_COUNT,
        cellOffset,
        Number(prepaidBuilds !== undefined),
        prepaidBuilds ?? 0,
      ),
    machineCost: (machineType) =>
      wasmExports.machine_cost(memoryPointer, WORD_COUNT, machineType),
    creditShortfall: (machineType) =>
      wasmExports.credit_shortfall(memoryPointer, WORD_COUNT, machineType),
    placementStatus: (cellOffset, machineType) =>
      wasmExports.placement_status(
        memoryPointer,
        WORD_COUNT,
        cellOffset,
        machineType,
      ),
    placeMachine: (cellOffset, machineType, direction = 0, config = 0) =>
      Boolean(
        wasmExports.place_machine(
          memoryPointer,
          WORD_COUNT,
          cellOffset,
          machineType,
          direction,
          config,
        ),
      ),
    removeMachine: (cellOffset) =>
      Boolean(
        wasmExports.remove_machine(memoryPointer, WORD_COUNT, cellOffset),
      ),
    blueprintCost: (tiles) => {
      const tileCount = writeBlueprintTiles(null, tiles);
      return wasmExports.blueprint_cost(memoryPointer, WORD_COUNT, tileCount);
    },
    blueprintQuote,
    buildBlueprint: (anchorCellOffset, tiles) => {
      const tileCount = writeBlueprintTiles(anchorCellOffset, tiles);
      return Boolean(
        wasmExports.blueprint_build(memoryPointer, WORD_COUNT, tileCount),
      );
    },
    beginEdit: () => wasmExports.begin_edit(memoryPointer, WORD_COUNT),
    finishEdit: () => {
      wasmExports.finish_edit(memoryPointer, WORD_COUNT);
      return Array.from(
        yardState.subarray(EDIT_BILL_BASE, EDIT_BILL_BASE + 4),
        (delta) => delta | 0,
      );
    },
    applyUndoBill: (bill) =>
      Boolean(
        wasmExports.apply_undo_bill(
          memoryPointer,
          WORD_COUNT,
          bill[0] | 0,
          bill[1] | 0,
          bill[2] | 0,
          bill[3] | 0,
        ),
      ),
    terrainBlocked: (cellOffset) => {
      const tileIndex = tileIndexAt(cellOffset);
      return (
        validTileIndex(tileIndex) &&
        memory[WORLD_BLOCKED_BASE + tileIndex] !== 0
      );
    },
    setTerrainBlocked: (cellOffset, blocked) =>
      Boolean(
        wasmExports.set_terrain_blocked(
          memoryPointer,
          WORD_COUNT,
          cellOffset,
          blocked ? 1 : 0,
        ),
      ),
    loadTerrain: (blocked) => {
      memory.fill(0, WORLD_BLOCKED_BASE, WORLD_BLOCKED_BASE + GRID_TILES);
      if (!blocked) return;
      for (const cellOffset of blocked) {
        const tileIndex = tileIndexAt(cellOffset);
        if (validTileIndex(tileIndex))
          memory[WORLD_BLOCKED_BASE + tileIndex] = 1;
      }
    },
    depositType: (cellOffset) => {
      const tileIndex = tileIndexAt(cellOffset);
      return validTileIndex(tileIndex)
        ? memory[DEPOSIT_TYPE_BASE + tileIndex]
        : 0;
    },
    loadDeposits: (entries) => {
      memory.fill(0, DEPOSIT_TYPE_BASE, DEPOSIT_TYPE_BASE + GRID_TILES);
      if (!entries) return;
      for (const [cellOffset, machineType] of entries) {
        const tileIndex = tileIndexAt(cellOffset);
        if (validTileIndex(tileIndex))
          memory[DEPOSIT_TYPE_BASE + tileIndex] = machineType;
      }
    },
    refreshGrid: () => wasmExports.refresh_grid(memoryPointer, WORD_COUNT),
    research: (technologyIndex) =>
      wasmExports.research(memoryPointer, WORD_COUNT, technologyIndex),
    step: () => wasmExports.tick(memoryPointer, WORD_COUNT),
    world,
  };
}
