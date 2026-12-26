import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { create } from "../../web/simulation/engine.js";
import { ROUTING_CAPACITY } from "../../web/simulation/routing.js";

const content = JSON.parse(
    readFileSync(new URL("../../web/content.json", import.meta.url), "utf8"),
  ),
  wasm = readFileSync(new URL("../../web/sim.wasm", import.meta.url));

async function routingEngine() {
  return create(structuredClone(content), wasm);
}

const start = 1024 + 64 * 2048 + 64 * 16;

test("port drag leaves by the selected outlet and avoids machines", async () => {
  const { a: yardState, connect } = await routingEngine();
  yardState[start] = 3;
  yardState[start - 32] = 5;
  let path = connect(start, 2, start - 80);
  assert.equal(path[1], start - 16);
  assert(!path.includes(start - 32));
  assert.equal(path.at(-1), start - 80);
  assert.equal(path.length, 8);
});

test("an automatic crossing is straight and gated by research", async () => {
  const { a: yardState, connect } = await routingEngine();
  yardState[start + 16] = 1;
  yardState[start + 17] = 1;
  assert.deepEqual(connect(start, 0, start + 48), []);
  yardState[2] = 2;
  assert.deepEqual(connect(start, 0, start + 48), [
    start,
    start + 16,
    start + 32,
    start + 48,
  ]);
});

test("short detours preserve endpoints and avoid occupied shoulders", async () => {
  const { a: yardState, detour } = await routingEngine();
  const line = [start, start + 16, start + 32];
  yardState[start + 16] = 3;
  yardState[start + 2048] = 1;
  assert.deepEqual(detour(line, () => true), [
    start,
    ...line.map((cellOffset) => cellOffset - 2048),
    start + 32,
  ]);
  assert.deepEqual(detour(line, (cellOffset) => cellOffset >= start), line);
  yardState[start + 16] = 0;
  assert.deepEqual(
    detour(line, (cellOffset) => cellOffset !== start + 16),
    [start, ...line.map((cellOffset) => cellOffset - 2048), start + 32],
  );
});

test("paths stay inside the 2..126 playable boundary", async () => {
  const { connect } = await routingEngine();
  const leftEdge = 1024 + (64 * 128 + 2) * 16;
  assert.deepEqual(connect(leftEdge, 2, leftEdge - 16), []);
  assert.deepEqual(connect(leftEdge, 2, leftEdge - 32), []);
  assert.deepEqual(connect(leftEdge, 2, leftEdge), []);
  const fromLeft = leftEdge + 48;
  assert.deepEqual(connect(fromLeft, 2, leftEdge), [
    fromLeft,
    fromLeft - 16,
    fromLeft - 32,
    leftEdge,
  ]);
  const rightEdge = 1024 + (64 * 128 + 126) * 16;
  assert.deepEqual(connect(rightEdge, 0, rightEdge + 16), []);
  const fromRight = rightEdge - 48;
  assert.deepEqual(connect(fromRight, 0, rightEdge), [
    fromRight,
    fromRight + 16,
    fromRight + 32,
    rightEdge,
  ]);
});

test("connect avoids blocked and occupied non-belt tiles", async () => {
  const { a: yardState, connect } = await routingEngine();
  yardState[start + 32] = 3;
  const blocked = start + 16 + 2048;
  const legal = (cellOffset) => cellOffset !== blocked;
  const path = connect(start, 0, start + 48, legal);
  assert.deepEqual(path, [
    start,
    start + 16,
    start + 16 - 2048,
    start + 32 - 2048,
    start + 48 - 2048,
    start + 48,
  ]);
  assert(!path.includes(start + 32));
  assert(!path.includes(blocked));
  assert.deepEqual(connect(start, 0, start + 48, () => false), []);
});

test("crossing requires a perpendicular belt and an empty destination path", async () => {
  const { a: yardState, connect } = await routingEngine();
  yardState[2] = 2;
  yardState[start + 16] = 1;
  yardState[start + 17] = 0;
  assert.deepEqual(
    connect(start, 0, start + 32),
    [],
    "a parallel belt is not an overpass",
  );
  yardState[start + 17] = 1;
  assert.deepEqual(connect(start, 0, start + 32), [
    start,
    start + 16,
    start + 32,
  ]);
  yardState[start + 16] = 3;
  assert.deepEqual(
    connect(start, 0, start + 32),
    [],
    "occupied machines are never crossable",
  );
});

test("vertical detours use the one-tile side shoulder and fall back", async () => {
  const { a: yardState, detour } = await routingEngine();
  const line = [start, start + 2048, start + 4096];
  yardState[start + 2048] = 3;
  assert.deepEqual(detour(line, () => true), [
    start,
    ...line.map((cellOffset) => cellOffset + 16),
    start + 4096,
  ]);
  assert.deepEqual(
    detour(line, (cellOffset) => cellOffset !== start + 2048 + 16),
    [start, ...line.map((cellOffset) => cellOffset - 16), start + 4096],
  );
});

test("detours bend every blocked cell in a straight run", async () => {
  const { a: yardState, detour } = await routingEngine();
  const line = [start, start + 16, start + 32, start + 48, start + 64];
  yardState[start + 16] = 3;
  yardState[start + 32] = 3;
  assert.deepEqual(detour(line, () => true), [
    start,
    ...line.slice(0, 4).map((cellOffset) => cellOffset + 2048),
    start + 48,
    start + 64,
  ]);
});

test("oversized strokes are rejected by the routing adapter", async () => {
  const { detour } = await routingEngine();
  const oversized = new Array(ROUTING_CAPACITY + 1).fill(start);
  assert.throws(() => detour(oversized, () => true), RangeError);
});
