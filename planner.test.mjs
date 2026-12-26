import { test } from "node:test";
import assert from "node:assert/strict";
import data from "./content.json" with { type: "json" };
import { requirements, diagnose } from "./planner.js";
const M = data.machines;
test("robot chains aggregate shared inputs and reuse paired sorter output", () => {
  const demand = Object.fromEntries(
    requirements(M, 8, 10).map((r) => [r.item, r.need]),
  );
  assert.deepEqual(demand, {
    1: 40,
    2: 40,
    3: 10,
    4: 20,
    5: 20,
    6: 10,
    7: 10,
    8: 10,
    9: 10,
    10: 10,
  });
});
test("a jammed secondary outlet takes priority over a waiting sorter", () => {
  const a = new Uint32Array(1200);
  a[1024] = a[1040] = 3;
  a[1047] = 2;
  a[1043] = 3;
  const [metal] = diagnose(
    a,
    M,
    requirements(M, 2, 10),
    () => false,
    new Map(),
  );
  assert.equal(metal.index, 1040);
  assert.equal(metal.blocked, 3);
  assert.equal(metal.count, 2);
});
