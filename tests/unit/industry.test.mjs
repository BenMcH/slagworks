import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
import { encode, decode, validate } from "../../web/storage/save.js";
import { generate } from "../../web/simulation/world.js";
const data = JSON.parse(
  readFileSync(new URL("../../web/content.json", import.meta.url)),
);
Object.assign(data, generate(data, 317));
const boot = async () => {
  const sim = await create(
    data,
    readFileSync(new URL("../../web/sim.wasm", import.meta.url)),
  );
  sim.a[399] = 2;
  return sim;
};
const cellOffset = 1024 + 64 * 2048 + 64 * 16;
test("Lab stock consumes routed plates independently of shipments and survives a save", async () => {
  const { a: yardState, step, research } = await boot();
  yardState[cellOffset] = 4;
  yardState[cellOffset + 15] = 1;
  for (let tileOffset = 0; tileOffset < 8; tileOffset++) {
    yardState.set([1, 0, 4, 0, 5], cellOffset - 16);
    step();
  }
  assert.equal(yardState[36], 0);
  const savedYard = validate(
    { ...encode(yardState, 0, 0, 45), seed: 317 },
    data,
  );
  const copy = await boot();
  decode(copy.a, savedYard);
  assert.equal(copy.a[410], 8);
  assert.ok(copy.research(0));
  assert.equal(copy.a[410], 0);
  assert.equal(research(2), 0);
});
test("Physical construction accepts one plate then switches to the production recipe", async () => {
  const { a: yardState, step, commission } = await boot();
  yardState[cellOffset] = 8;
  commission(cellOffset);
  yardState.set([1, 0, 5, 0, 5], cellOffset - 16);
  step();
  assert.equal(yardState[cellOffset + 5], 0);
  yardState[cellOffset - 14] = 4;
  step();
  assert.equal(yardState[cellOffset + 10], 0);
  yardState.set([1, 0, 5, 0, 5], cellOffset - 16);
  step();
  assert.equal(yardState[cellOffset + 5], 1);
});
test("Waste blocks a port and can be recovered as scrap", async () => {
  const { a: yardState, step } = await boot();
  yardState[cellOffset] = 4;
  yardState.set([1, 0, 11, 0, 5], cellOffset - 16);
  step();
  assert.equal(yardState[cellOffset - 14], 11);
  yardState[cellOffset] = 19;
  step();
  yardState.set([1, 0, 12, 0, 5], cellOffset - 16);
  step();
  for (let tileOffset = 0; tileOffset < 12; tileOffset++) step();
  assert.equal(yardState[cellOffset + 2], 1);
});
test("Extraction stops on exhausted seams", async () => {
  const { a: yardState, step } = await boot();
  const [x, y] = data.wrecks[0],
    tileOffset = cellOffset + x * 16 + y * 2048;
  yardState[tileOffset] = 2;
  yardState[940] = 0;
  for (let tickIndex = 0; tickIndex < 120; tickIndex++) step();
  assert.equal(yardState[tileOffset + 8], 0);
});
test("Removing a connected relay cuts power downstream, including reverse grid order", async () => {
  const { a: yardState, refreshGrid, power } = await boot();
  const origin = (cellOffset - 1024) / 16;
  yardState[cellOffset - 7 * 16] = 22;
  refreshGrid();
  assert.equal(power[origin - 10], 0);
  yardState[cellOffset - 4 * 16] = 22;
  refreshGrid();
  assert.equal(power[origin - 10], 1);
  assert.equal(yardState[421], 12);
  yardState[cellOffset - 4 * 16] = 0;
  refreshGrid();
  assert.equal(power[origin - 10], 0);
});
test("Survival towers relay only, fuel adds capacity once per tick", async () => {
  const { a: yardState, step } = await boot();
  yardState[399] = 3;
  yardState[cellOffset - 4 * 16] = 22;
  yardState[cellOffset - 7 * 16] = 23;
  yardState[cellOffset - 7 * 16 + 5] = 1;
  step();
  assert.equal(yardState[421], 18);
  assert.equal(yardState[cellOffset - 7 * 16 + 4], 99);
  for (let tickIndex = 0; tickIndex < 100; tickIndex++) step();
  assert.equal(yardState[421], 6);
});
test("A missed shift resets the streak even with lifetime stocks above target", async () => {
  const { a: yardState, step } = await boot();
  yardState[2] = 1;
  yardState[36] = 80;
  yardState[41] = 90;
  const shift = (plates, pellets) => {
    step();
    yardState[36] += plates;
    yardState[41] += pellets;
    for (let tickIndex = 1; tickIndex < 300; tickIndex++) step();
  };
  shift(2, 4);
  assert.equal(yardState[403], 1);
  shift(1, 4);
  assert.equal(yardState[403], 0);
  shift(2, 4);
  assert.equal(yardState[2], 1);
  shift(2, 4);
  assert.equal(yardState[2], 2);
});
test("Remote salvage exposes a second fraction and stalls until it drains", async () => {
  const { a: yardState, step } = await boot();
  const [x, y] = data.wrecks[1],
    tileOffset = cellOffset + x * 16 + y * 2048;
  yardState[tileOffset] = 2;
  yardState[tileOffset + 16] = 4;
  for (let tickIndex = 0; tickIndex < 90; tickIndex++) step();
  assert.equal(yardState[tileOffset + 8], 4);
  assert.equal(yardState[tileOffset + 3], 2);
  yardState[tileOffset + 2048] = 4;
  for (let tickIndex = 0; tickIndex < 15; tickIndex++) step();
  assert.equal(yardState[tileOffset + 8], 5);
});
test("Construction uses the same difficulty thresholds for preview and placement", async () => {
  const { a: yardState, commission, needsConstructionKit } = await boot();
  for (const [level, firstShop] of [
    [0, Infinity],
    [1, Infinity],
    [2, 8],
    [3, 6],
  ]) {
    yardState[399] = level;
    for (let machineType = 1; machineType <= 23; machineType++) {
      const needsKit = machineType >= firstShop && machineType <= 11;
      assert.equal(needsConstructionKit(machineType), needsKit);
      yardState[cellOffset] = machineType;
      yardState[cellOffset + 10] = 0;
      commission(cellOffset);
      assert.equal(yardState[cellOffset + 10], Number(needsKit));
    }
  }
});
test("Blueprints spend prepaid builds without billing a second robot", async () => {
  const { a: yardState, commission } = await boot();
  yardState[40] = 2;
  yardState[cellOffset] = 8;
  commission(cellOffset);
  assert.equal(yardState[4], 1);
  assert.equal(yardState[cellOffset + 10], 0);
  let remaining = 5;
  for (let tile = 1; tile <= 6; tile++) {
    const target = cellOffset + tile * 16;
    yardState[target] = 8;
    remaining = commission(target, remaining);
    assert.equal(yardState[target + 10], Number(tile === 6));
  }
  assert.equal(yardState[4], 1);
});
