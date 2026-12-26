import { readFileSync } from "node:fs";

export const webRoot = new URL("../web/", import.meta.url);
export const workerSource = readFileSync(new URL("sw.js", webRoot), "utf8");
// The worker's precache list also defines what the local server can expose.
export const assets = JSON.parse(
  workerSource.match(/const PRECACHE = (\[[^\]]+\])/)[1].replace(/,\s*\]/, "]"),
);
