// Each release gets an atomic app shell. Let the previous tab finish on its
// matching JS, recipes and Wasm before promoting a newly downloaded version.
const CACHE = "slagworks-12c0ddac50052bea";
// prettier-ignore
const HASHES = {"./":"sha256-JtJL8EMHL9A+zDTstawNE56NRWVId41is1hCyM/nG6c=","index.html":"sha256-JtJL8EMHL9A+zDTstawNE56NRWVId41is1hCyM/nG6c=","style.css":"sha256-8Z3g6GqigcTANbdhFx7AVfBmrYqJX446LpNXhlA2Ftg=","game.js":"sha256-8MmIGh/QrT+UbXyZAMfUSiTUpV5qMKFKa4Wy2dQUr8o=","archive.js":"sha256-oorwh7g/ozpaMcFfh1gpzOvb/mZqxv7fBizLK2a3fKM=","planner.js":"sha256-bQYpA2uXtH/RcVH+jcTdhg8kSai/JMQc8ftthxcJlso=","world.js":"sha256-sIvGNLM+VmcUz9TOgGh9LHoGHwpk7d2iA/U1jThrLH4=","skyline.js":"sha256-SA9b2vd7uviOvhxhY+n7x/Pv5rSMzjMaSP9/kGfDrTk=","slots.js":"sha256-jp9Nny4Y+of1Tw6W7yeQzDjNwimDbmlrVNg4k9TAjKk=","save.js":"sha256-sY9c8jPz9MCjmCQzfCpeayMFKA5ddiB4Hy6ApPcsJ18=","engine.js":"sha256-jgrj8HDPYAcOYwWkdz3CyqI4q0VtiofbCeqRMSNL5UM=","routing.js":"sha256-0uQSQgl/n5OvZDeVruQAvZKLHYea6RaPq35YSbHYfR8=","atlas.js":"sha256-VZOZyrYt0h8GlKr/NKQgk3A3QKyE4vo6NRJukiSM1qs=","sound.js":"sha256-tKGs197oLSWjEPH8TGwTQ1JUSGXjjNYKyuAoFg5gFZk=","art.js":"sha256-gRfn6tv5tnODzxoUK/Ysi7j33fCrEc0mjTS5lpstXPU=","sim.wasm":"sha256-ZVZEskZpJ9sgRJZgVh8bH5JuJD0LmtSW7Q2CT74ydNA=","content.json":"sha256-TRSuR/q8t1SovK1XdK5ZfewQnFcCdM7rUKlggXMWLiA=","manifest.webmanifest":"sha256-cHB8XUeXfoUDGdmKKDUT/kZJgZU8l/aZNl2//nY2218=","icon.svg":"sha256-N8mILN3uMdLffb0ux7fineRGbAgMWKHn8yBC4lYKGrY=","icon-192.png":"sha256-10vrtPkTC4DzcYbnEGKPESzzpoKEZ5HZpMFqWbEu2js=","icon-512.png":"sha256-DrgIUy4j+4UCljN0D6k6OjuoiidnP9+yFWPOv1ReuMY="};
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
