// Each release gets an atomic app shell. Let the previous tab finish on its
// matching JS, recipes and Wasm before promoting a newly downloaded version.
const CACHE = "slagworks-7c71e2f8f5851d0a";
const PRECACHE = [
  "./",
  "index.html",
  "style.css",
  "game.js",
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
          PRECACHE.map((url) => new Request(url, { cache: "reload" })),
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
