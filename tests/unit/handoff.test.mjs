import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
import { encode } from "../../web/storage/save.js";
test("parallel receipts describe accepted cargo only and stay out of saves", async () => {
  const {
    a: yardState,
    step,
    receipts,
  } = await create(
    JSON.parse(
      readFileSync(new URL("../../web/content.json", import.meta.url)),
    ),
    readFileSync(new URL("../../web/sim.wasm", import.meta.url)),
  );
  const cellOffset = 1024 + 64 * 2048 + 64 * 16,
    base = (cellOffset - 1024) / 4;
  yardState[cellOffset] = 9;
  yardState.set([1, 0, 4, 0, 5], cellOffset - 16);
  yardState.set([1, 1, 5, 0, 5], cellOffset - 2048);
  yardState.set([1, 2, 3, 0, 5], cellOffset + 16);
  step();
  assert.deepEqual([...receipts.slice(base, base + 4)], [16 + 4, 16 + 5, 0, 0]);
  assert.equal(yardState[cellOffset + 18], 3);
  const snapshot = encode(yardState, 0, 0, 50);
  receipts.fill(0);
  assert.deepEqual(encode(yardState, 0, 0, 50), snapshot);
  step();
  assert.equal(receipts[base + 2], 0);
});
