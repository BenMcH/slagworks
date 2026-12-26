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
test("unfinished construction kit machines report construction instead of recipe inputs or running", () => {
  const yardState = new Uint32Array(1200),
    needsConstructionKit = (machineType) =>
      machineType >= 8 && machineType <= 11;
  yardState[399] = 2;
  yardState[1024] = 8;
  yardState[1024 + 10] = 1;
  const diagnoseRow = () =>
    diagnose(
      yardState,
      machineDefinitions,
      requirements(machineDefinitions, 6, 10),
      () => false,
      new Map(),
      needsConstructionKit,
    ).find((row) => row.item === 6);
  let circuits = diagnoseRow();
  assert.equal(circuits.index, 1024);
  assert.equal(circuits.count, 1);
  assert.equal(circuits.capacity, 0);
  assert.equal(circuits.missing, 0);
  assert.equal(circuits.priority, 3);
  assert.equal(circuits.construction, true);

  yardState[1024 + 5] = 1;
  yardState[1024 + 6] = 1;
  circuits = diagnoseRow();
  assert.equal(circuits.missing, 0);
  assert.equal(circuits.capacity, 0);
  assert.equal(circuits.priority, 3);
  assert.equal(circuits.construction, true);

  yardState[1024 + 10] = 0;
  yardState[1024 + 5] = 0;
  circuits = diagnoseRow();
  assert.equal(circuits.construction, false);
  assert.equal(circuits.missing, 5);
  assert.equal(circuits.priority, 1);
  assert.ok(circuits.capacity > 0);
});
test("construction kit detection follows the difficulty threshold", () => {
  const yardState = new Uint32Array(1200);
  yardState[399] = 2;
  yardState[1024] = 6;
  yardState[1024 + 10] = 1;
  const [pellets] = diagnose(
    yardState,
    machineDefinitions,
    requirements(machineDefinitions, 9, 10),
    () => false,
    new Map(),
    (machineType) => machineType >= 8 && machineType <= 11,
  );
  assert.equal(pellets.construction, false);
  assert.equal(pellets.missing, 3);
  assert.equal(pellets.priority, 1);
  assert.ok(pellets.capacity > 0);
});
