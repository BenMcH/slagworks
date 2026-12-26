// Fixed layout shared by Blood world generation, terrain rules and the Wasm
// adapters. Words are relative to the start of the reserved world region.
export const WORLD_BASE = 459776;
export const WORLD_WORDS = 41728;

export const WORLD_HEADER_WORDS = 64;
export const WORLD_SEED = 0;
export const WORLD_SIDE = 1;
export const WORLD_PROJECT_COUNT = 2;
export const WORLD_WRECK_COUNT = 3;
export const WORLD_PIT_COUNT = 4;
export const WORLD_BRIDGE_X = 5;
export const WORLD_BRIDGE_Y = 6;
export const WORLD_BRIDGE_SET = 7;
export const WORLD_BRIDGE_NEG_ZERO = 8;

export const WORLD_WRECKS = 64;
export const WORLD_WRECK_CAPACITY = 64;
export const WORLD_PROJECTS = 256;
export const WORLD_PROJECT_CAPACITY = 256;
export const WORLD_PITS = 768;
export const WORLD_PIT_CAPACITY = 8192;
export const WORLD_PIT_NEG_ZERO = 16384;
export const WORLD_BLOCKED = 8960;
export const WORLD_CLEARED = 25344;
export const WORLD_TILES = 16384;

export function tileForOffset(cellOffset) {
  const relative = cellOffset - 1024;
  if (!Number.isInteger(relative) || relative % 16 !== 0) return -1;
  const tile = relative / 16;
  return tile >= 0 && tile < WORLD_TILES ? tile : -1;
}

export function encodePit(x, y) {
  const tile = (y + 64) * 128 + (x + 64);
  return (Object.is(y, -0) ? WORLD_PIT_NEG_ZERO : 0) + tile;
}

export function decodePit(raw) {
  const negativeZero = raw >= WORLD_PIT_NEG_ZERO;
  const tile = raw % WORLD_PIT_NEG_ZERO;
  const x = (tile % 128) - 64;
  let y = Math.floor(tile / 128) - 64;
  if (negativeZero && y === 0) y = -0;
  return [x, y];
}

// Mirror JS content and generated terrain into the Blood world region before
// calling an industrial_terrain rule.
export function writeWorldState(view, data, cleared = null) {
  view.fill(0);
  view[WORLD_SEED] = (data.seed ?? 0) >>> 0;
  view[WORLD_SIDE] = (data.side ?? 0) >>> 0;
  const projects = data.projects ?? [];
  const wrecks = data.wrecks ?? [];
  const pits = data.pits ?? [];
  view[WORLD_PROJECT_COUNT] = Math.min(
    projects.length,
    WORLD_PROJECT_CAPACITY,
  );
  view[WORLD_WRECK_COUNT] = Math.min(wrecks.length, WORLD_WRECK_CAPACITY);
  view[WORLD_PIT_COUNT] = Math.min(pits.length, WORLD_PIT_CAPACITY);
  for (let index = 0; index < view[WORLD_PROJECT_COUNT]; index++) {
    const project = projects[index];
    view[WORLD_PROJECTS + index * 2] = (project[1] + 64) >>> 0;
    view[WORLD_PROJECTS + index * 2 + 1] = (project[2] + 64) >>> 0;
  }
  for (let index = 0; index < view[WORLD_WRECK_COUNT]; index++) {
    const wreck = wrecks[index];
    view[WORLD_WRECKS + index * 3] = (wreck[0] + 64) >>> 0;
    view[WORLD_WRECKS + index * 3 + 1] = (wreck[1] + 64) >>> 0;
    view[WORLD_WRECKS + index * 3 + 2] = wreck[2] >>> 0;
  }
  for (let index = 0; index < view[WORLD_PIT_COUNT]; index++) {
    const [x, y] = pits[index];
    view[WORLD_PITS + index] = encodePit(x, y);
  }
  for (const cellOffset of data.blocked ?? []) {
    const tile = tileForOffset(cellOffset);
    if (tile >= 0) view[WORLD_BLOCKED + tile] = 1;
  }
  for (const cellOffset of cleared ?? []) {
    const tile = tileForOffset(cellOffset);
    if (tile >= 0) view[WORLD_CLEARED + tile] = 1;
  }
}

export function readGeneratedWorld(view, data, seed) {
  const projects = data.projects.map(
    ([name, , , stages, description], projectIndex) => [
      name,
      view[WORLD_PROJECTS + projectIndex * 2] - 64,
      view[WORLD_PROJECTS + projectIndex * 2 + 1] - 64,
      stages,
      description,
    ],
  );
  const wrecks = [];
  for (let index = 0; index < view[WORLD_WRECK_COUNT]; index++)
    wrecks.push([
      view[WORLD_WRECKS + index * 3] - 64,
      view[WORLD_WRECKS + index * 3 + 1] - 64,
      view[WORLD_WRECKS + index * 3 + 2],
    ]);
  const pits = [];
  for (let index = 0; index < view[WORLD_PIT_COUNT]; index++)
    pits.push(decodePit(view[WORLD_PITS + index]));
  const blocked = new Set();
  for (let tile = 0; tile < WORLD_TILES; tile++)
    if (view[WORLD_BLOCKED + tile]) blocked.add(1024 + tile * 16);
  return { seed, projects, wrecks, pits, blocked, side: view[WORLD_SIDE] };
}

export function readTerrain(view, data) {
  const blocked = data.blocked instanceof Set ? data.blocked : new Set();
  blocked.clear();
  for (let tile = 0; tile < WORLD_TILES; tile++)
    if (view[WORLD_BLOCKED + tile]) blocked.add(1024 + tile * 16);
  data.blocked = blocked;
  const pits = [];
  for (let index = 0; index < view[WORLD_PIT_COUNT]; index++)
    pits.push(decodePit(view[WORLD_PITS + index]));
  data.pits = pits;
  if (view[WORLD_BRIDGE_SET]) {
    const x = view[WORLD_BRIDGE_X] - 64;
    let y = view[WORLD_BRIDGE_Y] - 64;
    if (y === 0 && view[WORLD_BRIDGE_NEG_ZERO]) y = -0;
    data.bridge = [x, y];
  }
}
