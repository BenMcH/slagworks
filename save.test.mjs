import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";
import { encode, validate, decode } from "./save.js";
const data = JSON.parse(readFileSync("content.json")),
  wasm = readFileSync("sim.wasm");
test("mid-flight save resumes with byte-identical cargo, timing and shipments", async () => {
  const one = await create(data, wasm),
    two = await create(data, wasm);
  let i = 1024 + 2048 * 30 + 16 * 30;
  for (let [j, k] of [
    [0, 2],
    [1, 1],
    [2, 20],
    [14, 21],
    [15, 4],
  ])
    one.a[i + j * 16] = k;
  for (let n = 0; n < 60; n++) one.step();
  assert.equal(one.a[801], 1);
  let state = JSON.parse(JSON.stringify(encode(one.a, 1, 1, 39)));
  decode(two.a, validate(state, data));
  for (let n = 0; n < 600; n++) {
    one.step();
    two.step();
  }
  assert.deepEqual(one.a, two.a);
  assert.ok(two.a[33] > 20);
});
test("rejects damaged and cross-yard snapshots before writing memory", async () => {
  let { a } = await create(data, wasm);
  let s = encode(a, 0, 0, 50);
  assert.throws(() => validate(s, data, 3));
  s.cells.push([0, 22, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.throws(() => validate(s, data));
  s.cells = [];
  s.cars[1] = 1;
  assert.throws(() => validate(s, data));
});
