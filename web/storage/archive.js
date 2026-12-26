import { validate } from "./save.js";
import { generate } from "../simulation/world.js";

export function homeKey(savedYard, base) {
  const seed = savedYard.seed ?? 0,
    trial = savedYard.head[13];
  if (seed !== seed >>> 0 || trial > base.trials.length || (seed && trial))
    throw Error("Unknown map");
  if (savedYard.name !== undefined && typeof savedYard.name !== "string")
    throw Error("Invalid name");
  validate(
    savedYard,
    seed ? { ...base, ...generate(base, seed) } : base,
    trial,
  );
  return seed ? "slagSeed" + seed : trial ? "slagTrial" + trial : "slag1";
}
export function slotList(storage, base) {
  const keys = new Set(
    Object.keys(storage)
      .map((storageKey) =>
        storageKey === "slagBackup"
          ? "slag1"
          : storageKey.replace(/Backup$/, ""),
      )
      .filter((storageKey) =>
        /^slag(1|Seed\d+|Trial\d+)(~[a-z0-9]+)?$/.test(storageKey),
      ),
  );
  const rows = [];
  for (const key of keys) {
    for (const source of [
      key,
      key === "slag1" ? "slagBackup" : key + "Backup",
    ]) {
      try {
        const raw = storage.getItem(source);
        if (!raw) continue;
        const savedYard = JSON.parse(raw);
        if (homeKey(savedYard, base) !== key.split("~")[0]) continue;
        const world = savedYard.seed
          ? "seed-" + savedYard.seed
          : String(savedYard.head[13] || "");
        rows.push({
          key,
          s: savedYard,
          world,
          id: key.split("~")[1],
          recovery: source !== key,
        });
        break;
      } catch {}
    }
  }
  return rows.sort((x, y) => (y.s.savedAt || 0) - (x.s.savedAt || 0));
}

// Write only new keys, then merge the library last. On quota errors undo this import.
export function importCopies(storage, entries, libraryKey, library) {
  const created = [];
  try {
    for (const { base, s: savedYard } of entries) {
      let key;
      do {
        key = base + "~" + crypto.getRandomValues(new Uint32Array(2)).join("");
      } while (
        storage.getItem(key) !== null ||
        storage.getItem(key + "Backup") !== null
      );
      const name = (savedYard.name || "Factory").slice(0, 25) + " · restored";
      storage.setItem(
        key,
        JSON.stringify({ ...savedYard, name, savedAt: Date.now() }),
      );
      created.push(key);
    }
    if (library) storage.setItem(libraryKey, JSON.stringify(library));
  } catch (error) {
    for (const key of created) storage.removeItem(key);
    throw error;
  }
}
