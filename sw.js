// Each release gets an atomic app shell. Let the previous tab finish on its
// matching JS, recipes and Wasm before promoting a newly downloaded version.
const CACHE = "slagworks-c0c08467949e7fd6";
// prettier-ignore
const HASHES = {"./":"sha256-yF+oIcQ54LzoRnqULAI01sr0vLy5BD7YAkacbGCxvG8=","index.html":"sha256-yF+oIcQ54LzoRnqULAI01sr0vLy5BD7YAkacbGCxvG8=","style.css":"sha256-bGj1X96+9ulRkDch/tTVk6SWt/xBbkKTyMTix3sBd1M=","game.js":"sha256-4/GvHRN01PBHr7Yk+mXo4xusRelNugNQCqNY643KbE0=","archive.js":"sha256-oorwh7g/ozpaMcFfh1gpzOvb/mZqxv7fBizLK2a3fKM=","planner.js":"sha256-/B5HQ+4J7DyLWs/fCttHoQhTmeJNWPN+9nbCxojM944=","world.js":"sha256-JfQO2bAoB8sbmhT3OGpeDh5tEOP6WfSgUcB4o4tx6WA=","skyline.js":"sha256-SA9b2vd7uviOvhxhY+n7x/Pv5rSMzjMaSP9/kGfDrTk=","slots.js":"sha256-eRXNPgpBHESNMmanRK2SNNkDEKo9XZzu9gXdTuH59YM=","save.js":"sha256-apoOaBWmP/db3iz4hEPy/V8ttW2aRYOiJEgoebxZPZg=","engine.js":"sha256-j2WLwOfeywvA85mha8ENc0Z1GOHV4wpoBpdnMWQmAuI=","routing.js":"sha256-0uQSQgl/n5OvZDeVruQAvZKLHYea6RaPq35YSbHYfR8=","atlas.js":"sha256-YN087+qwYfu1nbiMXR+QH6rorH1P20HK49x0YwXyAPw=","sound.js":"sha256-tKGs197oLSWjEPH8TGwTQ1JUSGXjjNYKyuAoFg5gFZk=","art.js":"sha256-noG2HJ+mJMMWGE4LgdcOEUSq2ffv+UEotgT2baXQzD4=","sim.wasm":"sha256-3rI12tJE08iwnG93wKTqBT5v3ko4IfAgRzSy5YI9Cf0=","content.json":"sha256-yeAo7BEWcPGtm7u+sGrdXsHfICibk2i9g6jpzgCVbmo=","manifest.webmanifest":"sha256-cHB8XUeXfoUDGdmKKDUT/kZJgZU8l/aZNl2//nY2218=","icon.svg":"sha256-N8mILN3uMdLffb0ux7fineRGbAgMWKHn8yBC4lYKGrY=","icon-192.png":"sha256-10vrtPkTC4DzcYbnEGKPESzzpoKEZ5HZpMFqWbEu2js=","icon-512.png":"sha256-DrgIUy4j+4UCljN0D6k6OjuoiidnP9+yFWPOv1ReuMY="};
const PRECACHE = [
  "./",
  "index.html",
  "style.css",
  "game.js",
  "archive.js",
  "planner.js",
  "world.js",
  "skyline.js",
  "slots.js",
  "save.js",
  "engine.js",
  "routing.js",
  "atlas.js",
  "sound.js",
  "art.js",
  "sim.wasm",
  "content.json",
  "manifest.webmanifest",
  "icon.svg",
  "icon-192.png",
  "icon-512.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          PRECACHE.map(
            (url) =>
              new Request(url, { cache: "reload", integrity: HASHES[url] }),
          ),
        ),
      ),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("slagworks-") && name !== CACHE)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (e) => {
  const request = e.request;
  if (
    request.method !== "GET" ||
    !request.url.startsWith(self.registration.scope)
  )
    return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request, { ignoreSearch: true });
      return hit || fetch(request);
    })(),
  );
});
