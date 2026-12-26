import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
const data = JSON.parse(
    readFileSync(new URL("../../web/content.json", import.meta.url)),
  ),
  wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));
const cellOffsetAt = (x, y) => 1024 + (64 + x) * 16 + (64 + y) * 2048;

test("finish all sites from incoming belts and commission the city over four freight lines", async () => {
  const { a: yardState, step } = await create(data, wasm);
  yardState[2] = 7;
  const sources = data.projects.map(([, x, y, stages], projectIndex) => {
    const site = cellOffsetAt(x, y),
      terminal = site - 16,
      dock = cellOffsetAt(-4, projectIndex),
      source = dock - 16;
    // One robot remains on each construction order. No city quota is prefilled.
    yardState[site] = 16;
    yardState[site + 1] = projectIndex;
    yardState[site + 8] = 3;
    yardState[site + 5] = stages[3][1] - 1;
    yardState.set([1, 1, 8, 0, 5], site - 2048);
    yardState[terminal] = 21;
    yardState[terminal + 15] = projectIndex;
    yardState[dock] = 20;
    yardState[dock + 15] = projectIndex;
    yardState[source] = 1;
    return source;
  });
  step();
  assert.equal(yardState[8], 4);
  assert.equal(yardState[1], 1000);
  assert.equal(yardState[54], 1);
  const supply = data.districts.map(([, qty]) => qty);
  for (let tickIndex = 1; tickIndex < 600; tickIndex++) {
    sources.forEach((cellOffset, projectIndex) => {
      if (supply[projectIndex] && !yardState[cellOffset + 2]) {
        yardState[cellOffset + 2] = data.districts[projectIndex][0];
        supply[projectIndex]--;
      }
    });
    step();
  }
  assert.equal(yardState[52], 1);
  assert.deepEqual(
    Array.from(yardState.slice(55, 59)),
    data.districts.map(([, qty]) => qty),
  );
  assert.equal(yardState[1], 6000);
});
test("pier can restart a spent yard with a single scrap and a return loop", async () => {
  const { a: yardState, step } = await create(data, wasm);
  const [, x, y] = data.projects[2],
    site = cellOffsetAt(x, y),
    sorter = cellOffsetAt(0, 0);
  yardState[site] = 16;
  yardState[site + 1] = 2;
  yardState[site + 8] = 4;
  yardState[sorter] = 3;
  yardState[sorter + 5] = 1;
  yardState[sorter + 16] = 4;
  yardState.set([19, 3], sorter + 2048);
  for (let tickIndex = 0; tickIndex < 600; tickIndex++) step();
  assert.equal(yardState[34], 23);
  assert.equal(yardState[sorter + 2048 + 8], 23);
});
