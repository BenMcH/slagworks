import test from "node:test";
import assert from "node:assert/strict";
import { create } from "../../web/simulation/engine.js";
import { generate } from "../../web/simulation/world.js";
import { encode, decode, validate } from "../../web/storage/save.js";
import fs from "node:fs";
const data = JSON.parse(
  fs.readFileSync(new URL("../../web/content.json", import.meta.url)),
);
Object.assign(data, generate(data, 317));
const bytes = fs.readFileSync(new URL("../../web/sim.wasm", import.meta.url));
test("rich scrap is finite, rebuilding and reloading preserve the tailings rate", async () => {
  const { a: yardState, step } = await create(data, bytes);
  const [x, y] = data.wrecks[0],
    cellOffset = 1024 + 16 * (64 + x) + 2048 * (64 + y);
  yardState[cellOffset] = 2;
  yardState[cellOffset + 16] = 4;
  for (let tickIndex = 0; tickIndex < 1800; tickIndex++) step();
  assert.equal(yardState[33], 180);
  assert.equal(yardState[940], 0);
  yardState.fill(0, cellOffset, cellOffset + 16);
  yardState[cellOffset] = 2;
  const savedYard = { ...encode(yardState, 0, 0, 50), seed: 317 };
  let other = await create(data, bytes);
  decode(other.a, validate(savedYard, data));
  for (let tickIndex = 0; tickIndex < 79; tickIndex++) other.step();
  assert.equal(other.a[33], 180);
  other.step();
  assert.equal(other.a[33], 181);
});
