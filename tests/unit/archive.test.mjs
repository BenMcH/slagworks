import { test } from "node:test";
import assert from "node:assert/strict";
import { slotList, homeKey, importCopies } from "../../web/storage/archive.js";
import { encode } from "../../web/storage/save.js";
import data from "../../web/content.json" with { type: "json" };
const sample = encode(new Uint32Array(263168), 0, 0, 40);
function storage() {
  return {
    getItem(storageKey) {
      return this[storageKey] ?? null;
    },
    setItem(storageKey, storedValue) {
      this[storageKey] = storedValue;
    },
    removeItem(storageKey) {
      delete this[storageKey];
    },
  };
}
test("missing and malformed primaries use the correct recovery keys", () => {
  const mockStorage = storage();
  mockStorage.slagBackup = JSON.stringify(sample);
  mockStorage["slagSeed317~aa"] = "{}";
  mockStorage["slagSeed317~aaBackup"] = JSON.stringify({
    ...sample,
    seed: 317,
  });
  mockStorage.slagSeed44 = JSON.stringify(sample);
  const rows = slotList(mockStorage, data);
  assert.equal(rows.length, 2);
  assert(rows.every((slotRow) => slotRow.recovery));
  assert.deepEqual(
    rows.map((slotRow) => slotRow.world),
    ["", "seed-317"],
  );
});
test("archive copies roll back on quota errors, leaving existing slots intact", () => {
  const mockStorage = storage();
  mockStorage.slag1 = "original";
  mockStorage.setItem = function (storageKey, storedValue) {
    if (storageKey === "lines") throw Error("Quota");
    this[storageKey] = storedValue;
  };
  const entry = { base: "slag1", s: sample };
  assert.throws(
    () => importCopies(mockStorage, [entry, entry], "lines", []),
    /Quota/,
  );
  assert.deepEqual(
    Object.keys(mockStorage).filter((storageKey) =>
      storageKey.startsWith("slag"),
    ),
    ["slag1"],
  );
  assert.equal(mockStorage.slag1, "original");
});
test("archive validation rejects unknown scenarios and impossible seeds", () => {
  const bad = structuredClone(sample);
  bad.head[13] = 99;
  assert.throws(() => homeKey(bad, data));
  assert.throws(() => homeKey({ ...sample, seed: -1 }, data));
});
