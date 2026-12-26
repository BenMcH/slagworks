import test from "node:test";
import assert from "node:assert/strict";
import { create } from "./engine.js";
import { generate } from "./world.js";
import { encode, decode, validate } from "./save.js";
import fs from "node:fs";
const data = JSON.parse(fs.readFileSync("content.json"));
Object.assign(data, generate(data, 317));
const bytes = fs.readFileSync("sim.wasm");
test("rich scrap is finite, rebuilding and reloading preserve the tailings rate", async () => {
  const { a, step } = await create(data, bytes);
  const [x, y] = data.wrecks[0],
    i = 1024 + 16 * (64 + x) + 2048 * (64 + y);
  a[i] = 2;
  a[i + 16] = 4;
  for (let t = 0; t < 1800; t++) step();
  assert.equal(a[33], 180);
  assert.equal(a[940], 0);
  a.fill(0, i, i + 16);
  a[i] = 2;
  const s = { ...encode(a, 0, 0, 50), seed: 317 };
  let other = await create(data, bytes);
  decode(other.a, validate(s, data));
  for (let t = 0; t < 79; t++) other.step();
  assert.equal(other.a[33], 180);
  other.step();
  assert.equal(other.a[33], 181);
});
