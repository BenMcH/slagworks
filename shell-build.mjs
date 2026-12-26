// Generate the offline release from the worker's actual asset list.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const source = readFileSync("sw.js", "utf8");
const files = JSON.parse(
  source.match(/const PRECACHE = (\[[^\]]+\])/)[1].replace(/,\s*\]/, "]"),
);
const hashes = Object.fromEntries(
  files.map((name) => [
    name,
    "sha256-" +
      createHash("sha256")
        .update(readFileSync(name === "./" ? "index.html" : name))
        .digest("base64"),
  ]),
);
const worker = source
  .replace(/^const CACHE = .*$/m, 'const CACHE = "RELEASE";')
  .replace(
    /^const HASHES = .*$/m,
    "const HASHES = " + JSON.stringify(hashes) + ";",
  );
const id = createHash("sha256").update(worker).digest("hex").slice(0, 16);
writeFileSync("sw.js", worker.replace('"RELEASE"', '"slagworks-' + id + '"'));
