// Each release gets an atomic app shell. Let the previous tab finish on its
// matching JS, recipes and Wasm before promoting a newly downloaded version.
// A visible update button asks this worker to activate immediately.
const CACHE = "slagworks-1fd731fad3fc7f8a";
// prettier-ignore
const HASHES = {"./":"sha256-SzekZyE7Jf/Rkuny42R8gc/2HnLfqoartEkrSlJQs8c=","index.html":"sha256-SzekZyE7Jf/Rkuny42R8gc/2HnLfqoartEkrSlJQs8c=","style.css":"sha256-JzuSFPZZJRo078yfJFcNLZAHqaaD4b3dykeS/DdxFls=","game.js":"sha256-FwoMedlsF+YYFvFPdnnF6Y5Yeavelsdrx4qdZJSNzIo=","storage/archive.js":"sha256-N8hAujXgiL2N2RPNlYkNqr3i9SxJ4KByIuM7fPZubSY=","simulation/planner.js":"sha256-2ptAQjc3v7vweSVqaipNkDV8J93xF8TRqIXny8LINuE=","simulation/world.js":"sha256-Jaf0HY65nDyCvOAS1Eo/DDGCepamnHHd0HYFb3szARo=","simulation/world-layout.js":"sha256-i+McsqLIwT14D+jLRjKqdnvxF/1DVEKZLNGNzt00pcQ=","render/skyline.js":"sha256-OGS/BcggQIGGhSkcYS0c6RA7MxDdBdamQ3wY21qAv28=","storage/slots.js":"sha256-/pKm5mwHgWlUTuTQTizkN8xB8KqLTGWdRjugVqTPUw4=","storage/save.js":"sha256-PKUFuVDzomE+YrcwB50HrBjNSbM79jS47JdOJGaU1NE=","simulation/engine.js":"sha256-tqWBijN3qyOC7bieUdk8WwfYvx5fZcdk8rAH5RGLr2s=","simulation/routing.js":"sha256-nUpoC/+6YSpmvvBzBpOZxTWqTfgd/OMluCAvUdeEhkM=","render/atlas.js":"sha256-0fmi6m4zV/0AW0TbRrfOgFTXVQBwlkpLA87lyWY+WRQ=","render/sound.js":"sha256-MmBj6JLuynCIVpw/boYAosoJ6GzBK8UXzBjIYKWVrxA=","render/art.js":"sha256-NZOqH0edRkN/W6BN7K1ODZ0NCqrJ1Y1cHo08dHkR2KU=","sim.wasm":"sha256-LV99o87qh6xawtIJqK5DIPDYGL30S5nQu4LYQgR8spQ=","content.json":"sha256-TRSuR/q8t1SovK1XdK5ZfewQnFcCdM7rUKlggXMWLiA=","manifest.webmanifest":"sha256-ibh7RE2lFFyiweBhXKIL8ENK7RMPAzG7IYoXbX2coUA=","icons/icon.svg":"sha256-N8mILN3uMdLffb0ux7fineRGbAgMWKHn8yBC4lYKGrY=","icons/icon-192.png":"sha256-10vrtPkTC4DzcYbnEGKPESzzpoKEZ5HZpMFqWbEu2js=","icons/icon-512.png":"sha256-DrgIUy4j+4UCljN0D6k6OjuoiidnP9+yFWPOv1ReuMY="};
const PRECACHE = [
  "./",
  "index.html",
  "style.css",
  "game.js",
  "storage/archive.js",
  "simulation/planner.js",
  "simulation/world.js",
  "simulation/world-layout.js",
  "render/skyline.js",
  "storage/slots.js",
  "storage/save.js",
  "simulation/engine.js",
  "simulation/routing.js",
  "render/atlas.js",
  "render/sound.js",
  "render/art.js",
  "sim.wasm",
  "content.json",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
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
self.addEventListener("message", (event) => {
  if (event.data?.type === "SLAGWORKS_SKIP_WAITING")
    event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("slagworks-") && name !== CACHE)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.method !== "GET" ||
    !request.url.startsWith(self.registration.scope)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request, { ignoreSearch: true });
      return hit || fetch(request);
    })(),
  );
});
