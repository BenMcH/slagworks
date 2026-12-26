import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const mime = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  wasm: "application/wasm",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  webmanifest: "application/manifest+json",
};
const files = new Set(
  "index.html style.css game.js archive.js planner.js slots.js skyline.js world.js save.js routing.js atlas.js sound.js engine.js art.js sw.js sim.wasm content.json icon.svg icon-192.png icon-512.png manifest.webmanifest".split(
    " ",
  ),
);
createServer((req, res) => {
  let path = req.url.split("?")[0].slice(1) || "index.html";
  if (!files.has(path)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("Content-Type", mime[path.split(".").pop()]);
  res.end(readFileSync(new URL(path, import.meta.url)));
}).listen(8068);
