// Isolated loopback origin, so failure injection never touches the LAN server.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { once } from "node:events";
const worker = readFileSync("sw.js", "utf8");
const allowed = JSON.parse(
  worker.match(/const PRECACHE = (\[[^\]]+\])/)[1].replace(/,\s*\]/, "]"),
);
let release = "original";
const server = createServer((request, response) => {
  const file = request.url.slice(1) || "index.html";
  if (file !== "sw.js" && !allowed.includes(file)) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.setHeader("Cache-Control", "no-store");
  response.setHeader(
    "Content-Type",
    file.endsWith(".js")
      ? "text/javascript"
      : file.endsWith(".wasm")
        ? "application/wasm"
        : file.endsWith(".html")
          ? "text/html"
          : "application/octet-stream",
  );
  if (file === "sw.js")
    return response.end(
      worker.replace(
        /const CACHE = .*?;/,
        'const CACHE = "slagworks-' + release + '";',
      ),
    );
  if (release === "broken" && file === "content.json")
    return response.end("{}");
  response.end(readFileSync(file));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port + "/";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium" });
try {
  const browserContext = await browser.newContext({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await browserContext.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(origin + "#seed-317");
  await page.waitForSelector("nav button");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const attempt = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const done = new Promise((resolve) =>
        registration.addEventListener(
          "updatefound",
          () => {
            const next = registration.installing;
            next.onstatechange = () => {
              if (["installed", "redundant"].includes(next.state))
                resolve(next.state);
            };
          },
          { once: true },
        ),
      );
      await registration.update();
      return Promise.race([
        done,
        new Promise((resolve) => setTimeout(() => resolve("timeout"), 5000)),
      ]);
    });
  release = "broken";
  assert.equal(await attempt(), "redundant");
  await browserContext.setOffline(true);
  await page.reload();
  await page.waitForSelector("nav button");
  await browserContext.setOffline(false);
  release = "new";
  assert.equal(await attempt(), "installed");
  await page.tap("#stats");
  await page.tap("#saves");
  assert.match(await page.innerText("#offline"), /Update ready/);
  await page.close();
  const next = await browserContext.newPage();
  await browserContext.setOffline(true);
  await next.goto(origin + "#seed-317");
  await next.waitForSelector("nav button");
  assert.deepEqual(await next.evaluate(() => caches.keys()), ["slagworks-new"]);
  assert.match(await next.innerText("#note"), /317/);
  console.log(
    "Broken release rejected, old shell playable offline, staged update activated on reopen.",
  );
} finally {
  await browser.close();
  server.close();
}
