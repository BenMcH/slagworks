// Generate the offline release from the worker's actual asset list.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { assets, webRoot, workerSource } from "./assets.mjs";
const hashes = Object.fromEntries(
  assets.map((name) => [
    name,
    "sha256-" +
      createHash("sha256")
        .update(
          readFileSync(new URL(name === "./" ? "index.html" : name, webRoot)),
        )
        .digest("base64"),
  ]),
);
const worker = workerSource
  .replace(/^const CACHE = .*$/m, 'const CACHE = "RELEASE";')
  .replace(
    /^const HASHES = .*$/m,
    "const HASHES = " + JSON.stringify(hashes) + ";",
  );
const id = createHash("sha256").update(worker).digest("hex").slice(0, 16);
writeFileSync(
  new URL("sw.js", webRoot),
  worker.replace('"RELEASE"', '"slagworks-' + id + '"'),
);
