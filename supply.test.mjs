import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";
const data = JSON.parse(readFileSync("content.json")),
  wasm = readFileSync("sim.wasm");
const at = (x, y) => 1024 + (64 + x) * 16 + (64 + y) * 2048;

test("finish all sites from incoming belts and commission the city over four freight lines", async () => {
  const { a, step } = await create(data, wasm);
  a[2] = 7;
  const sources = data.projects.map(([, x, y, stages], n) => {
    const site = at(x, y),
      terminal = site - 16,
      dock = at(-4, n),
      source = dock - 16;
    // One robot remains on each construction order. No city quota is prefilled.
    a[site] = 16;
    a[site + 1] = n;
    a[site + 8] = 3;
    a[site + 5] = stages[3][1] - 1;
    a.set([1, 1, 8, 0, 5], site - 2048);
    a[terminal] = 21;
    a[terminal + 15] = n;
    a[dock] = 20;
    a[dock + 15] = n;
    a[source] = 1;
    return source;
  });
  step();
  assert.equal(a[8], 4);
  assert.equal(a[1], 1000);
  assert.equal(a[54], 1);
  const supply = data.districts.map(([, qty]) => qty);
  for (let t = 1; t < 600; t++) {
    sources.forEach((i, n) => {
      if (supply[n] && !a[i + 2]) {
        a[i + 2] = data.districts[n][0];
        supply[n]--;
      }
    });
    step();
  }
  assert.equal(a[52], 1);
  assert.deepEqual(
    Array.from(a.slice(55, 59)),
    data.districts.map(([, qty]) => qty),
  );
  assert.equal(a[1], 6000);
});
test("pier can restart a spent yard with a single scrap and a return loop", async () => {
  const { a, step } = await create(data, wasm);
  const [, x, y] = data.projects[2],
    site = at(x, y),
    sorter = at(0, 0);
  a[site] = 16;
  a[site + 1] = 2;
  a[site + 8] = 4;
  a[sorter] = 3;
  a[sorter + 5] = 1;
  a[sorter + 16] = 4;
  a.set([19, 3], sorter + 2048);
  for (let t = 0; t < 600; t++) step();
  assert.equal(a[34], 23);
  assert.equal(a[sorter + 2048 + 8], 23);
});
