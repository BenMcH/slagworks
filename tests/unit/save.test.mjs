import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
import { encode, validate, decode } from "../../web/storage/save.js";
const data = JSON.parse(
    readFileSync(new URL("../../web/content.json", import.meta.url)),
  ),
  wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));
test("mid-flight save resumes with byte-identical cargo, timing and shipments", async () => {
  const one = await create(data, wasm),
    two = await create(data, wasm);
  let cellOffset = 1024 + 2048 * 30 + 16 * 30;
  for (let [cellIndex, machineType] of [
    [0, 2],
    [1, 1],
    [2, 20],
    [14, 21],
    [15, 4],
  ])
    one.a[cellOffset + cellIndex * 16] = machineType;
  for (let word = 0; word < 60; word++) one.step();
  assert.equal(one.a[801], 1);
  let state = JSON.parse(JSON.stringify(encode(one.a, 1, 1, 39)));
  decode(two.a, validate(state, data));
  for (let word = 0; word < 600; word++) {
    one.step();
    two.step();
  }
  assert.deepEqual(one.a, two.a);
  assert.ok(two.a[33] > 20);
});
test("rejects damaged and cross-yard snapshots before writing memory", async () => {
  let { a: yardState } = await create(data, wasm);
  let savedYard = encode(yardState, 0, 0, 50);
  assert.throws(() => validate(savedYard, data, 3));
  savedYard.cells.push([0, 22, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.throws(() => validate(savedYard, data));
  savedYard.cells = [];
  savedYard.cars[1] = 1;
  assert.throws(() => validate(savedYard, data));
});
