import test from "node:test";
import assert from "node:assert/strict";
import { connect, detour } from "./routing.js";
const start = 1024 + 64 * 2048 + 64 * 16;
test("port drag leaves by the selected outlet and avoids machines", () => {
  let a = new Uint32Array(263168);
  a[start] = 3;
  a[start - 32] = 5;
  let path = connect(a, start, 2, start - 80);
  assert.equal(path[1], start - 16);
  assert(!path.includes(start - 32));
  assert.equal(path.at(-1), start - 80);
  assert.equal(path.length, 8);
});
test("an automatic crossing is straight and gated by research", () => {
  let a = new Uint32Array(263168);
  a[start + 16] = 1;
  a[start + 17] = 1;
  assert.deepEqual(connect(a, start, 0, start + 48), []);
  a[2] = 2;
  assert.deepEqual(connect(a, start, 0, start + 48), [
    start,
    start + 16,
    start + 32,
    start + 48,
  ]);
});
test("short detours preserve endpoints and avoid occupied shoulders", () => {
  const a = new Uint32Array(263168),
    line = [start, start + 16, start + 32];
  a[start + 16] = 3;
  a[start + 2048] = 1;
  assert.deepEqual(
    detour(a, line, () => true),
    [start, ...line.map((i) => i - 2048), start + 32],
  );
  assert.deepEqual(
    detour(a, line, (i) => i >= start),
    line,
  );
  a[start + 16] = 0;
  assert.deepEqual(
    detour(a, line, (i) => i !== start + 16),
    [start, ...line.map((i) => i - 2048), start + 32],
  );
});
