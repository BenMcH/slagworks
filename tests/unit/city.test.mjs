import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
const data = JSON.parse(
  readFileSync(new URL("../../web/content.json", import.meta.url)),
);
test("city requires simultaneous district deliveries and increases each quota", async () => {
  const { a: yardState, step } = await create(
    data,
    readFileSync(new URL("../../web/sim.wasm", import.meta.url)),
  );
  yardState[2] = 7;
  yardState[8] = 4;
  const sites = data.projects.map(([, x, y], districtIndex) => {
    let cellOffset = 1024 + 16 * (64 + x) + 2048 * (64 + y);
    yardState[cellOffset] = 16;
    yardState[cellOffset + 1] = districtIndex;
    yardState[cellOffset + 8] = 4;
    yardState[cellOffset - 16] = 1;
    return cellOffset;
  });
  function minute(scale, skip = -1) {
    for (let tickIndex = 0; tickIndex < 600; tickIndex++) {
      if (tickIndex % 5 === 0)
        sites.forEach((cellOffset, districtIndex) => {
          if (
            districtIndex !== skip &&
            tickIndex / 5 < data.districts[districtIndex][1] * scale
          )
            yardState[cellOffset - 14] = data.districts[districtIndex][0];
        });
      step();
    }
  }
  minute(1, 0);
  minute(1, 1);
  assert.equal(yardState[52], 0);
  minute(1);
  assert.equal(yardState[52], 1);
  assert.equal(yardState[1], 5000);
  minute(1);
  assert.equal(yardState[52], 1);
  minute(2);
  assert.equal(yardState[52], 2);
  assert.equal(yardState[53], 2);
});
