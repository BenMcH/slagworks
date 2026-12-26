import test from "node:test";
import assert from "node:assert/strict";
import { connect, detour } from "../../web/simulation/routing.js";
const start = 1024 + 64 * 2048 + 64 * 16;
test("port drag leaves by the selected outlet and avoids machines", () => {
  let yardState = new Uint32Array(263168);
  yardState[start] = 3;
  yardState[start - 32] = 5;
  let path = connect(yardState, start, 2, start - 80);
  assert.equal(path[1], start - 16);
  assert(!path.includes(start - 32));
  assert.equal(path.at(-1), start - 80);
  assert.equal(path.length, 8);
});
test("an automatic crossing is straight and gated by research", () => {
  let yardState = new Uint32Array(263168);
  yardState[start + 16] = 1;
  yardState[start + 17] = 1;
  assert.deepEqual(connect(yardState, start, 0, start + 48), []);
  yardState[2] = 2;
  assert.deepEqual(connect(yardState, start, 0, start + 48), [
    start,
    start + 16,
    start + 32,
    start + 48,
  ]);
});
test("short detours preserve endpoints and avoid occupied shoulders", () => {
  const yardState = new Uint32Array(263168),
    line = [start, start + 16, start + 32];
  yardState[start + 16] = 3;
  yardState[start + 2048] = 1;
  assert.deepEqual(
    detour(yardState, line, () => true),
    [start, ...line.map((cellOffset) => cellOffset - 2048), start + 32],
  );
  assert.deepEqual(
    detour(yardState, line, (cellOffset) => cellOffset >= start),
    line,
  );
  yardState[start + 16] = 0;
  assert.deepEqual(
    detour(yardState, line, (cellOffset) => cellOffset !== start + 16),
    [start, ...line.map((cellOffset) => cellOffset - 2048), start + 32],
  );
});
