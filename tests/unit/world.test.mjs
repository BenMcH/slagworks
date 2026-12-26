import test from "node:test";
import assert from "node:assert/strict";
import { generate, industrialTerrain } from "../../web/simulation/world.js";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
const data = JSON.parse(
    readFileSync(new URL("../../web/content.json", import.meta.url)),
  ),
  wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));
test("seed reproducibility and safe landing zones", () => {
  assert.deepEqual(generate(data, 317), generate(data, 317));
  let layouts = new Set();
  for (let seed = 1; seed <= 500; seed++) {
    let world = generate(data, seed);
    layouts.add(JSON.stringify(world.wrecks));
    for (let [x, y] of [
      ...world.wrecks,
      ...world.projects.map((project) => project.slice(1)),
    ]) {
      let cellOffset = 1024 + (64 + y) * 2048 + (64 + x) * 16;
      for (let neighborDelta of [0, 16, -16, 2048, -2048])
        assert(!world.blocked.has(cellOffset + neighborDelta));
    }
  }
  assert.equal(layouts.size, 500);
});
test("port routing respects terrain", async () => {
  const { connect } = await create(structuredClone(data), wasm);
  let cellOffset = 1024 + 2048 * 64 + 16 * 64;
  let path = connect(
    cellOffset,
    0,
    cellOffset + 64,
    (pathIndex) => pathIndex !== cellOffset + 32,
  );
  assert.equal(path.length, 7);
  assert(!path.includes(cellOffset + 32));
});
test("Survival rail cuts preserve four ways out of every resource and restoration site", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const world = generate(data, seed);
    industrialTerrain(world, 3, new Set());
    const [bridgeX, bridgeY] = world.bridge;
    const rail = 1024 + (64 + bridgeY) * 2048 + (64 + bridgeX) * 16;
    assert.ok(world.blocked.has(rail));
    for (const [x, y] of [
      ...world.wrecks,
      ...world.projects.map((project) => project.slice(1)),
    ]) {
      const cellOffset = 1024 + (64 + y) * 2048 + (64 + x) * 16;
      for (const neighborDelta of [0, 16, -16, 2048, -2048])
        assert(!world.blocked.has(cellOffset + neighborDelta));
    }
    const copy = generate(data, seed);
    industrialTerrain(copy, 3, new Set([rail]));
    assert.deepEqual(copy.bridge, world.bridge);
    assert.ok(!copy.blocked.has(rail));
  }
});
