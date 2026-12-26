import { test } from "node:test";
import assert from "node:assert/strict";
import { slotList, homeKey, importCopies } from "./archive.js";
import { encode } from "./save.js";
import data from "./content.json" with { type: "json" };
const sample = encode(new Uint32Array(263168), 0, 0, 40);
function storage() {
  return {
    getItem(k) {
      return this[k] ?? null;
    },
    setItem(k, v) {
      this[k] = v;
    },
    removeItem(k) {
      delete this[k];
    },
  };
}
test("missing and malformed primaries use the correct recovery keys", () => {
  const s = storage();
  s.slagBackup = JSON.stringify(sample);
  s["slagSeed317~aa"] = "{}";
  s["slagSeed317~aaBackup"] = JSON.stringify({ ...sample, seed: 317 });
  s.slagSeed44 = JSON.stringify(sample);
  const rows = slotList(s, data);
  assert.equal(rows.length, 2);
  assert(rows.every((r) => r.recovery));
  assert.deepEqual(
    rows.map((r) => r.world),
    ["", "seed-317"],
  );
});
test("archive copies roll back on quota errors, leaving existing slots intact", () => {
  const s = storage();
  s.slag1 = "original";
  s.setItem = function (k, v) {
    if (k === "lines") throw Error("Quota");
    this[k] = v;
  };
  const entry = { base: "slag1", s: sample };
  assert.throws(() => importCopies(s, [entry, entry], "lines", []), /Quota/);
  assert.deepEqual(
    Object.keys(s).filter((k) => k.startsWith("slag")),
    ["slag1"],
  );
  assert.equal(s.slag1, "original");
});
test("archive validation rejects unknown scenarios and impossible seeds", () => {
  const bad = structuredClone(sample);
  bad.head[13] = 99;
  assert.throws(() => homeKey(bad, data));
  assert.throws(() => homeKey({ ...sample, seed: -1 }, data));
});
