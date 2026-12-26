import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";
const data = JSON.parse(readFileSync("content.json"));
test("city requires simultaneous district deliveries and increases each quota", async () => {
  const { a, step } = await create(data, readFileSync("sim.wasm"));
  a[2] = 7;
  a[8] = 4;
  const sites = data.projects.map(([, x, y], j) => {
    let i = 1024 + 16 * (64 + x) + 2048 * (64 + y);
    a[i] = 16;
    a[i + 1] = j;
    a[i + 8] = 4;
    a[i - 16] = 1;
    return i;
  });
  function minute(scale, skip = -1) {
    for (let n = 0; n < 600; n++) {
      if (n % 5 === 0)
        sites.forEach((i, j) => {
          if (j !== skip && n / 5 < data.districts[j][1] * scale)
            a[i - 14] = data.districts[j][0];
        });
      step();
    }
  }
  minute(1, 0);
  minute(1, 1);
  assert.equal(a[52], 0);
  minute(1);
  assert.equal(a[52], 1);
  assert.equal(a[1], 5000);
  minute(1);
  assert.equal(a[52], 1);
  minute(2);
  assert.equal(a[52], 2);
  assert.equal(a[53], 2);
});
