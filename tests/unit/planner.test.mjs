import { test } from "node:test";
import assert from "node:assert/strict";
import data from "../../web/content.json" with { type: "json" };
import { requirements, diagnose } from "../../web/simulation/planner.js";
const machineDefinitions = data.machines;
test("robot chains aggregate shared inputs and reuse paired sorter output", () => {
  const demand = Object.fromEntries(
    requirements(machineDefinitions, 8, 10).map((requirement) => [
      requirement.item,
      requirement.need,
    ]),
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
  const yardState = new Uint32Array(1200);
  yardState[1024] = yardState[1040] = 3;
  yardState[1047] = 2;
  yardState[1043] = 3;
  const [metal] = diagnose(
    yardState,
    machineDefinitions,
    requirements(machineDefinitions, 2, 10),
    () => false,
    new Map(),
  );
  assert.equal(metal.index, 1040);
  assert.equal(metal.blocked, 3);
  assert.equal(metal.count, 2);
});
