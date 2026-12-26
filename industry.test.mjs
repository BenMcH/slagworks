import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "./engine.js";
import { encode, decode, validate } from "./save.js";
import { generate } from "./world.js";
const data = JSON.parse(readFileSync("content.json"));
Object.assign(data, generate(data, 317));
const boot = async () => {
  const sim = await create(data, readFileSync("sim.wasm"));
  sim.a[399] = 2;
  return sim;
};
const i = 1024 + 64 * 2048 + 64 * 16;
test("Lab stock consumes routed plates independently of shipments and survives a save", async () => {
  const { a, step, research } = await boot();
  a[i] = 4;
  a[i + 15] = 1;
  for (let j = 0; j < 8; j++) {
    a.set([1, 0, 4, 0, 5], i - 16);
    step();
  }
  assert.equal(a[36], 0);
  const s = validate({ ...encode(a, 0, 0, 45), seed: 317 }, data);
  const copy = await boot();
  decode(copy.a, s);
  assert.equal(copy.a[410], 8);
  assert.ok(copy.research(0));
  assert.equal(copy.a[410], 0);
  assert.equal(research(2), 0);
});
test("Physical construction accepts one plate then switches to the production recipe", async () => {
  const { a, step } = await boot();
  a[i] = 8;
  a[i + 10] = 1;
  a.set([1, 0, 5, 0, 5], i - 16);
  step();
  assert.equal(a[i + 5], 0);
  a[i - 14] = 4;
  step();
  assert.equal(a[i + 10], 0);
  a.set([1, 0, 5, 0, 5], i - 16);
  step();
  assert.equal(a[i + 5], 1);
});
test("Waste blocks a port and can be recovered as scrap", async () => {
  const { a, step } = await boot();
  a[i] = 4;
  a.set([1, 0, 11, 0, 5], i - 16);
  step();
  assert.equal(a[i - 14], 11);
  a[i] = 19;
  step();
  a.set([1, 0, 12, 0, 5], i - 16);
  step();
  for (let j = 0; j < 12; j++) step();
  assert.equal(a[i + 2], 1);
});
test("Extraction stops on exhausted seams", async () => {
  const { a, step } = await boot();
  const [x, y] = data.wrecks[0],
    j = i + x * 16 + y * 2048;
  a[j] = 2;
  a[940] = 0;
  for (let t = 0; t < 120; t++) step();
  assert.equal(a[j + 8], 0);
});
test("Removing a connected relay cuts power downstream, including reverse grid order", async () => {
  const { a, refreshGrid, power } = await boot();
  const origin = (i - 1024) / 16;
  a[i - 7 * 16] = 22;
  refreshGrid();
  assert.equal(power[origin - 10], 0);
  a[i - 4 * 16] = 22;
  refreshGrid();
  assert.equal(power[origin - 10], 1);
  assert.equal(a[421], 12);
  a[i - 4 * 16] = 0;
  refreshGrid();
  assert.equal(power[origin - 10], 0);
});
test("Survival towers relay only, fuel adds capacity once per tick", async () => {
  const { a, step } = await boot();
  a[399] = 3;
  a[i - 4 * 16] = 22;
  a[i - 7 * 16] = 23;
  a[i - 7 * 16 + 5] = 1;
  step();
  assert.equal(a[421], 18);
  assert.equal(a[i - 7 * 16 + 4], 99);
  for (let n = 0; n < 100; n++) step();
  assert.equal(a[421], 6);
});
test("A missed shift resets the streak even with lifetime stocks above target", async () => {
  const { a, step } = await boot();
  a[2] = 1;
  a[36] = 80;
  a[41] = 90;
  const shift = (plates, pellets) => {
    step();
    a[36] += plates;
    a[41] += pellets;
    for (let n = 1; n < 300; n++) step();
  };
  shift(2, 4);
  assert.equal(a[403], 1);
  shift(1, 4);
  assert.equal(a[403], 0);
  shift(2, 4);
  assert.equal(a[2], 1);
  shift(2, 4);
  assert.equal(a[2], 2);
});
test("Remote salvage exposes a second fraction and stalls until it drains", async () => {
  const { a, step } = await boot();
  const [x, y] = data.wrecks[1],
    j = i + x * 16 + y * 2048;
  a[j] = 2;
  a[j + 16] = 4;
  for (let n = 0; n < 90; n++) step();
  assert.equal(a[j + 8], 4);
  assert.equal(a[j + 3], 2);
  a[j + 2048] = 4;
  for (let n = 0; n < 15; n++) step();
  assert.equal(a[j + 8], 5);
});
