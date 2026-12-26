import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { assets, webRoot, workerSource } from "../../scripts/assets.mjs";

test("the web directory matches the offline release and contains only game assets and Pages metadata", () => {
  const files = readdirSync(webRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(fileURLToPath(webRoot), join(entry.parentPath, entry.name))
        .split(sep)
        .join("/"),
    );
  const expected = new Set([
    ...assets.filter((name) => name !== "./"),
    "sw.js",
    ".nojekyll",
  ]);
  assert.deepEqual(new Set(files), expected);
  const hashes = JSON.parse(workerSource.match(/^const HASHES = (.*);$/m)[1]);
  for (const name of assets) {
    const file = new URL(name === "./" ? "index.html" : name, webRoot);
    const checksum = createHash("sha256")
      .update(readFileSync(file))
      .digest("base64");
    assert.equal(
      hashes[name],
      "sha256-" + checksum,
      name + " changed. Run npm run build.",
    );
  }
});
