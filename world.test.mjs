import test from "node:test";
import assert from "node:assert/strict";
import { generate, industrialTerrain } from "./world.js";
import { readFileSync } from "node:fs";
import { connect } from "./routing.js";
const data = JSON.parse(readFileSync("content.json"));
test("seed reproducibility and safe landing zones", () => {
  assert.deepEqual(generate(data, 317), generate(data, 317));
  let layouts = new Set();
  for (let seed = 1; seed <= 500; seed++) {
    let w = generate(data, seed);
    layouts.add(JSON.stringify(w.wrecks));
    for (let [x, y] of [...w.wrecks, ...w.projects.map((p) => p.slice(1))]) {
      let i = 1024 + (64 + y) * 2048 + (64 + x) * 16;
      for (let d of [0, 16, -16, 2048, -2048]) assert(!w.blocked.has(i + d));
    }
  }
  assert.equal(layouts.size, 500);
});
test("port routing respects terrain", () => {
  let i = 1024 + 2048 * 64 + 16 * 64;
  let path = connect(
    new Uint32Array(263168),
    i,
    0,
    i + 64,
    (j) => j !== i + 32,
  );
  assert.equal(path.length, 7);
  assert(!path.includes(i + 32));
});
test("Survival rail cuts preserve four ways out of every resource and restoration site", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const w = generate(data, seed);
    industrialTerrain(w, 3, new Set());
    const [bx, by] = w.bridge;
    const rail = 1024 + (64 + by) * 2048 + (64 + bx) * 16;
    assert.ok(w.blocked.has(rail));
    for (const [x, y] of [...w.wrecks, ...w.projects.map((p) => p.slice(1))]) {
      const i = 1024 + (64 + y) * 2048 + (64 + x) * 16;
      for (const d of [0, 16, -16, 2048, -2048]) assert(!w.blocked.has(i + d));
    }
    const copy = generate(data, seed);
    industrialTerrain(copy, 3, new Set([rail]));
    assert.deepEqual(copy.bridge, w.bridge);
    assert.ok(!copy.blocked.has(rail));
  }
});
