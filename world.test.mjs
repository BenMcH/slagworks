import test from "node:test";
import assert from "node:assert/strict";
import { generate } from "./world.js";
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
