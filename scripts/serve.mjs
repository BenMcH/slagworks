import { assets, webRoot } from "./assets.mjs";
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
const files = new Set([...assets.filter((name) => name !== "./"), "sw.js"]);
createServer((request, response) => {
  let path = request.url.split("?")[0].slice(1) || "index.html";
  if (!files.has(path)) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.setHeader("Content-Type", mime[path.split(".").pop()]);
  response.end(readFileSync(new URL(path, webRoot)));
}).listen(8068);
