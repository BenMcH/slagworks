// One simulated hour with a full save/restore halfway through.
import { create } from "./engine.js";
import { encode, validate, decode } from "./save.js";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const data = JSON.parse(readFileSync("content.json")),
  bytes = readFileSync("sim.wasm");
const live = await create(data, bytes);
const cellOffsetAt = (x, y) => 1024 + (64 + y) * 2048 + (64 + x) * 16;
const reservedRows = new Set(
  data.projects.map(([, x, y], id) => {
    live.a.set([16, id], cellOffsetAt(x, y));
    return y;
  }),
);
let productionRows = 0;
for (let y = -52; y <= 51; y++) {
  if (reservedRows.has(y)) continue;
  live.a[cellOffsetAt(-51, y)] = 2;
  for (let x = -50; x < 50; x++) live.a[cellOffsetAt(x, y)] = 1;
  live.a[cellOffsetAt(50, y)] = 4;
  productionRows++;
}
assert.equal(productionRows, 100);
const start = performance.now();
for (let tick = 0; tick < 18000; tick++) live.step();
const snapshot = JSON.stringify(encode(live.a, 0, 0, 22));
const resumed = await create(data, bytes);
decode(resumed.a, validate(JSON.parse(snapshot), data));
for (let tick = 0; tick < 18000; tick++) {
  live.step();
  resumed.step();
}
assert.deepEqual(resumed.a, live.a);
assert.equal(live.a[0], 36000);
assert.equal(live.a[33], 355000);
assert.equal(live.a[1], live.a[33]);
console.log(
  "10,000 belts · 1 simulated hour ·",
  live.a[33],
  "shipped · identical after reload ·",
  snapshot.length,
  "save bytes ·",
  Math.round(performance.now() - start),
  "ms including replay",
);
