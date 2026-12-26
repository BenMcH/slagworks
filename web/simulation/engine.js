import { createRouting, ROUTING_WORD_COUNT } from "./routing.js";
import {
  WORLD_BASE,
  WORLD_WORDS,
  readGeneratedWorld,
} from "./world-layout.js";

export async function create(data, bytes, options = {}) {
  const {
    instance: { exports: wasmExports },
  } = await WebAssembly.instantiate(bytes);
  wasmExports.__wasm_call_ctors?.();
  const wordCount = 295936 + 5 * 16384 + ROUTING_WORD_COUNT + WORLD_WORDS,
    memoryPointer = wasmExports.blood_alloc(wordCount * 4, 16);
  if (!memoryPointer) throw Error("Allocation failed");
  const memory = new Uint32Array(
      wasmExports.memory.buffer,
      memoryPointer,
      wordCount,
    ),
    yardState = memory.subarray(0, 263168);
  memory.fill(0);
  const seed = options.seed !== undefined ? options.seed : data.seed;
  let world = null;
  if (seed) {
    const worldState = memory.subarray(
      WORLD_BASE,
      WORLD_BASE + WORLD_WORDS,
    );
    wasmExports.generate_world(
      memoryPointer + WORLD_BASE * 4,
      WORLD_WORDS,
      seed >>> 0,
      data.projects.length,
    );
    world = readGeneratedWorld(worldState, data, seed);
    yardState[90] = 1;
    world.wrecks.forEach(([x, y], depositIndex) => {
      memory[279552 + (y + 64) * 128 + x + 64] = 940 + depositIndex;
      yardState[940 + depositIndex] =
        depositIndex === 0
          ? 180
          : 360 + ((seed + depositIndex * 107) % 480);
    });
  }
  yardState.set(data.values, 64);
  yardState.set(data.districts.flat(), 740);
  data.machines.forEach((machineDefinition, machineIndex) => {
    if (machineDefinition)
      yardState.set(machineDefinition.slice(1, 6), 128 + machineIndex * 10);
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
  const routing = createRouting({
    wasmExports,
    memory,
    memoryPointer,
    wordCount,
  });
  return {
    a: yardState,
    connect: routing.connect,
    detour: routing.detour,
    receipts: memory.subarray(295936, 361472),
    power: memory.subarray(263168, 279552),
    needsConstructionKit: (machineType) =>
      Boolean(wasmExports.needs_kit(yardState[399], machineType)),
    commission: (cellOffset, prepaidBuilds) =>
      wasmExports.commission(
        memoryPointer,
        wordCount,
        cellOffset,
        Number(prepaidBuilds !== undefined),
        prepaidBuilds ?? 0,
      ),
    refreshGrid: () => wasmExports.refresh_grid(memoryPointer, wordCount),
    research: (technologyIndex) =>
      wasmExports.research(memoryPointer, wordCount, technologyIndex),
    step: () => wasmExports.tick(memoryPointer, wordCount),
    world,
  };
}
