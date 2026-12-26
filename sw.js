// Each release gets an atomic app shell. Let the previous tab finish on its
// matching JS, recipes and Wasm before promoting a newly downloaded version.
const CACHE = "slagworks-9dcfd14f3afac510";
// prettier-ignore
const HASHES = {"./":"sha256-JtJL8EMHL9A+zDTstawNE56NRWVId41is1hCyM/nG6c=","index.html":"sha256-JtJL8EMHL9A+zDTstawNE56NRWVId41is1hCyM/nG6c=","style.css":"sha256-Am4yVvF9y7XLh7GdGUkQw6CzcnN7zAk+GxFkZ5GIDWg=","game.js":"sha256-hIcpnkS4WyFPp0OhQyujo5xbxw/7OMkN9oQ4IdUbIwc=","archive.js":"sha256-4slnb8zeviYDZm8r2+ewesfW1+3H4yxxju34Pw66BRg=","planner.js":"sha256-2ptAQjc3v7vweSVqaipNkDV8J93xF8TRqIXny8LINuE=","world.js":"sha256-MVk5R95sBnrDr9dj9UjP/KnZCy1eohV0IwFerHJpAoU=","skyline.js":"sha256-OGS/BcggQIGGhSkcYS0c6RA7MxDdBdamQ3wY21qAv28=","slots.js":"sha256-/pKm5mwHgWlUTuTQTizkN8xB8KqLTGWdRjugVqTPUw4=","save.js":"sha256-PKUFuVDzomE+YrcwB50HrBjNSbM79jS47JdOJGaU1NE=","engine.js":"sha256-jIrhChkQkYHfHKnZNoVMqoXii9OOXQQ6Fr/XQ+ovzqk=","routing.js":"sha256-eEqyxNomJ7cQWxERghWH7tRYz0hulHY9NCiy36xaQ5Y=","atlas.js":"sha256-0fmi6m4zV/0AW0TbRrfOgFTXVQBwlkpLA87lyWY+WRQ=","sound.js":"sha256-MmBj6JLuynCIVpw/boYAosoJ6GzBK8UXzBjIYKWVrxA=","art.js":"sha256-NZOqH0edRkN/W6BN7K1ODZ0NCqrJ1Y1cHo08dHkR2KU=","sim.wasm":"sha256-ZVZEskZpJ9sgRJZgVh8bH5JuJD0LmtSW7Q2CT74ydNA=","content.json":"sha256-TRSuR/q8t1SovK1XdK5ZfewQnFcCdM7rUKlggXMWLiA=","manifest.webmanifest":"sha256-cHB8XUeXfoUDGdmKKDUT/kZJgZU8l/aZNl2//nY2218=","icon.svg":"sha256-N8mILN3uMdLffb0ux7fineRGbAgMWKHn8yBC4lYKGrY=","icon-192.png":"sha256-10vrtPkTC4DzcYbnEGKPESzzpoKEZ5HZpMFqWbEu2js=","icon-512.png":"sha256-DrgIUy4j+4UCljN0D6k6OjuoiidnP9+yFWPOv1ReuMY="};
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
