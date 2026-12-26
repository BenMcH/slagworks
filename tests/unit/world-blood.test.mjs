import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { create } from "../../web/simulation/engine.js";
import {
  generate,
  industrialTerrain,
  obstacle,
} from "../../web/simulation/world.js";
import {
  ROUTING_MASK_BASE,
  ROUTING_WORD_COUNT,
} from "../../web/simulation/routing.js";
import {
  WORLD_BASE,
  WORLD_BRIDGE_NEG_ZERO,
  WORLD_BRIDGE_X,
  WORLD_BRIDGE_Y,
  WORLD_PIT_COUNT,
  WORLD_PROJECTS,
  WORLD_PROJECT_COUNT,
  WORLD_SEED,
  WORLD_SIDE,
  WORLD_WORDS,
  readGeneratedWorld,
  readTerrain,
  writeWorldState,
} from "../../web/simulation/world-layout.js";

const data = JSON.parse(
  readFileSync(new URL("../../web/content.json", import.meta.url)),
);
const wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));

const canonical = (world) =>
  JSON.stringify(
    {
      seed: world.seed,
      side: world.side,
      projects: world.projects,
      wrecks: world.wrecks,
      pits: world.pits,
      blocked: [...world.blocked].sort((first, second) => first - second),
      ...(world.bridge ? { bridge: world.bridge } : {}),
    },
    (key, value) => (Object.is(value, -0) ? "-0" : value),
  );
const digest = (world) =>
  createHash("sha256").update(canonical(world)).digest("hex");
const cellOffsetAt = (x, y) => 1024 + ((64 + y) * 128 + 64 + x) * 16;

test("world layout follows the routing regions without overlap", () => {
  assert.equal(ROUTING_MASK_BASE, 377856);
  assert.equal(ROUTING_WORD_COUNT, 5 * 16384);
  assert.equal(WORLD_BASE, 459776);
  assert.equal(WORLD_BASE, ROUTING_MASK_BASE + ROUTING_WORD_COUNT);
  assert.equal(WORLD_BASE + WORLD_WORDS, 501504);
});

const worldKernel = await (async () => {
  const {
    instance: { exports },
  } = await WebAssembly.instantiate(wasm);
  exports.__wasm_call_ctors?.();
  const pointer = exports.blood_alloc(WORLD_WORDS * 4, 16);
  return {
    exports,
    pointer,
    view: () =>
      new Uint32Array(exports.memory.buffer, pointer, WORLD_WORDS),
  };
})();

test("Blood Wasm exports own generation, terrain and obstacle rules", () => {
  const packageSymbols = readFileSync(
    new URL("../../package.blood", import.meta.url),
    "utf8",
  );
  for (const symbol of [
    "generate_world",
    "industrial_terrain",
    "obstacle",
  ]) {
    assert.match(packageSymbols, new RegExp(`"${symbol}"`));
    assert.equal(typeof worldKernel.exports[symbol], "function");
  }

  const view = worldKernel.view();
  view.fill(0);
  worldKernel.exports.generate_world(
    worldKernel.pointer,
    WORLD_WORDS,
    317,
    data.projects.length,
  );
  assert.equal(view[WORLD_SEED], 317);
  assert.equal(view[WORLD_SIDE], 1);
  assert.equal(view[WORLD_PROJECT_COUNT], data.projects.length);
  assert.equal(view[WORLD_PROJECTS], 11 + 64);
  assert.equal(view[WORLD_PROJECTS + 1], 7 + 64);
  const generated = readGeneratedWorld(view, data, 317);
  assert.deepEqual(generated, generate(data, 317));
  assert.equal(
    digest(generated),
    "c66b45c3a802c2c457662c73d3d234576eed12e06af4651c2aa0c1cfa3f84bab",
  );

  const terrain = generate(data, 317);
  industrialTerrain(terrain, 3, new Set());
  writeWorldState(view, generate(data, 317), new Set());
  worldKernel.exports.industrial_terrain(
    worldKernel.pointer,
    WORLD_WORDS,
    3,
  );
  const fromBlood = generate(data, 317);
  readTerrain(view, fromBlood);
  assert.deepEqual(fromBlood, terrain);
  assert.equal(view[WORLD_BRIDGE_X], 12 + 64);
  assert.equal(view[WORLD_BRIDGE_Y], 64);
  assert.equal(view[WORLD_BRIDGE_NEG_ZERO], 1);
  assert.ok(Object.is(fromBlood.bridge[1], -0));
  assert.equal(
    digest(terrain),
    "97faaa98cad1d6870dd99789341603bbd36aecb6781d106d20b99d66dfff7fa3",
  );

  const cleared = new Set(
    terrain.pits
      .slice(0, 5)
      .map(([x, y]) => cellOffsetAt(x, y)),
  );
  const withCleared = generate(data, 317);
  industrialTerrain(withCleared, 3, cleared);
  assert.ok(!withCleared.blocked.has([...cleared][0]));
  assert.equal(
    digest(withCleared),
    "82d1806bcdb12ff19f6b27c3a9035f8cb6887fa7eb4f519a3ebee6cfa4f7e84c",
  );
  assert.equal(view[WORLD_PIT_COUNT], terrain.pits.length);
});

test("Blood obstacle export matches the adapter and keeps rail lines open", () => {
  for (const seed of [0, 1, 317, 2147483648, 4294967295])
    for (const [x, y] of [
      [0, 0],
      [-62, -62],
      [62, 62],
      [12, -40],
      [-12, 33],
      [11, 0],
      [25, -17],
    ]) {
      const cellOffset = cellOffsetAt(x, y);
      const fromBlood = worldKernel.exports.obstacle(seed, cellOffset) >>> 0;
      assert.equal(fromBlood, obstacle(seed, cellOffset));
      if (Math.abs(x) === 12) assert.equal(fromBlood, 0);
      else
        assert.equal(
          fromBlood,
          (Math.floor((x + 64) / 10) +
            3 * Math.floor((y + 64) / 10) +
            seed) %
            5,
        );
    }
});

test("engine.create generates the world in Blood before loading initial state", async () => {
  const raw = JSON.parse(JSON.stringify(data));
  const rawWrecks = JSON.stringify(raw.wrecks);
  const rawProjects = JSON.stringify(raw.projects);
  const seeded = await create(raw, wasm, { seed: 317 });
  assert.equal(raw.seed, undefined);
  assert.equal(JSON.stringify(raw.wrecks), rawWrecks);
  assert.equal(JSON.stringify(raw.projects), rawProjects);
  assert.deepEqual(seeded.world, generate(raw, 317));
  assert.equal(seeded.a[90], 1);
  seeded.world.wrecks.forEach(([x, y], depositIndex) => {
    assert.equal(
      seeded.a[940 + depositIndex],
      depositIndex === 0
        ? 180
        : 360 + ((317 + depositIndex * 107) % 480),
    );
  });
  seeded.world.projects.forEach(([, x, y], projectIndex) => {
    assert.equal(seeded.a[1012 + projectIndex], cellOffsetAt(x, y));
  });

  const prefilled = await create(
    { ...raw, ...generate(raw, 317) },
    wasm,
  );
  assert.deepEqual(seeded.a, prefilled.a);
});
