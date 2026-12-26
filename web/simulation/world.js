// Thin Wasm adapter for the deterministic world rules. Blood owns map
// generation, Survival terrain, bridge placement and obstacle classification.
import {
  WORLD_WORDS,
  readGeneratedWorld,
  readTerrain,
  writeWorldState,
} from "./world-layout.js";

async function loadWorldKernel() {
  let bytes;
  if (typeof process !== "undefined" && process.versions?.node) {
    const { readFileSync } = await import("node:fs");
    bytes = readFileSync(new URL("../sim.wasm", import.meta.url));
  } else {
    const response = await fetch(new URL("../sim.wasm", import.meta.url));
    bytes = await response.arrayBuffer();
  }
  const {
    instance: { exports },
  } = await WebAssembly.instantiate(bytes);
  exports.__wasm_call_ctors?.();
  const pointer = exports.blood_alloc(WORLD_WORDS * 4, 16);
  if (!pointer) throw Error("Allocation failed");
  return { exports, pointer };
}

const kernel = await loadWorldKernel();
const view = () =>
  new Uint32Array(kernel.exports.memory.buffer, kernel.pointer, WORLD_WORDS);

// V1 layout is part of the save format. Keep random draws independent of rendering.
export function generate(data, seed) {
  const worldState = view();
  worldState.fill(0);
  kernel.exports.generate_world(
    kernel.pointer,
    WORLD_WORDS,
    seed >>> 0,
    data.projects.length,
  );
  return readGeneratedWorld(worldState, data, seed);
}

// Apply the rules after loading the slot, leaving the Classic generator unchanged.
export function industrialTerrain(data, level, cleared) {
  const worldState = view();
  writeWorldState(worldState, data, cleared);
  kernel.exports.industrial_terrain(
    kernel.pointer,
    WORLD_WORDS,
    level >>> 0,
  );
  readTerrain(worldState, data);
}

export function obstacle(seed, cellOffset) {
  return kernel.exports.obstacle(seed >>> 0, cellOffset >>> 0) >>> 0;
}
