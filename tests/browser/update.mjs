// Isolated loopback origin, so failure injection never touches the LAN server.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import {
  assets as allowed,
  webRoot,
  workerSource as worker,
} from "../../scripts/assets.mjs";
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
  response.end(readFileSync(new URL(file, webRoot)));
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port + "/";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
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
  const attempt = (targetPage = page) =>
    targetPage.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const settled = (worker) =>
        new Promise((resolve) => {
          const finish = () => {
            if (["installed", "redundant"].includes(worker.state))
              resolve(worker.state);
          };
          if (["installed", "redundant"].includes(worker.state)) return finish();
          worker.addEventListener("statechange", finish);
        });
      const done = registration.installing
        ? settled(registration.installing)
        : registration.waiting
          ? Promise.resolve("installed")
          : new Promise((resolve) =>
              registration.addEventListener(
                "updatefound",
                () => resolve(settled(registration.installing)),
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
  release = "new";
  await browserContext.setOffline(false);
  assert.equal(await attempt(), "installed");
  await page.waitForSelector("#update", { state: "visible" });
  assert.match(await page.innerText("#update"), /New version ready/);
  await page.tap("#stats");
  await page.tap("#saves");
  assert.match(await page.innerText("#offline"), /Update ready/);
  const refreshed = page.waitForEvent("load");
  await page.tap("#update");
  await refreshed;
  await page.waitForSelector("nav button");
  assert.deepEqual(await page.evaluate(() => caches.keys()), ["slagworks-new"]);
  assert.match(await page.innerText("#note"), /317/);
  assert.equal(await page.locator("#update").isHidden(), true);
  await browserContext.setOffline(true);
  await page.reload();
  await page.waitForSelector("nav button");
  assert.match(await page.innerText("#note"), /317/);
  await browserContext.setOffline(false);
  await browserContext.close();

  // Closing every tab still activates a waiting release on the next launch.
  const nextContext = await browser.newContext({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  const oldPage = await nextContext.newPage();
  oldPage.setDefaultTimeout(6000);
  release = "reopen-old";
  await oldPage.goto(origin + "#seed-317");
  await oldPage.waitForSelector("nav button");
  await oldPage.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await oldPage.waitForFunction(() => navigator.serviceWorker.controller);
  release = "reopen-new";
  assert.equal(await attempt(oldPage), "installed");
  await oldPage.waitForSelector("#update", { state: "visible" });
  await oldPage.close();
  const next = await nextContext.newPage();
  await nextContext.setOffline(true);
  await next.goto(origin + "#seed-317");
  await next.waitForSelector("nav button");
  assert.deepEqual(await nextContext.pages()[0].evaluate(() => caches.keys()), [
    "slagworks-reopen-new",
  ]);
  assert.match(await next.innerText("#note"), /317/);
  await nextContext.close();
  console.log(
    "Broken release rejected, old shell playable offline, update button refreshes and reopen activates.",
  );
} finally {
  await browser.close();
  server.close();
}
