/* Slagworks service worker: precache everything, play offline, update online. */
const CACHE = 'slagworks-v2';
const PRECACHE = [
  './',
  'index.html',
  'game.js', 'save.js', 'engine.js', 'routing.js', 'atlas.js', 'sound.js',
  'art.js',
  'style.css',
  'sim.wasm',
  'content.json',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith('slagworks-') && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isCacheable(response) {
  return response && response.ok && response.type === 'basic';
}

/* Online: try network first for pages so a new deploy is picked up; fall back to cache. */
async function handleNavigation(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (isCacheable(response)) {
      await cache.put('index.html', response.clone());
    }
    return response;
  } catch (error) {
    const cached =
      (await cache.match(request)) ||
      (await cache.match('index.html')) ||
      (await cache.match('./'));
    if (cached) return cached;
    throw error;
  }
}

/* Assets: serve cached instantly, refresh from network in the background when online. */
async function handleAsset(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);

  const network = fetch(request)
    .then(async (response) => {
      if (isCacheable(response)) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }

  const response = await network;
  if (response) return response;
  const fallback = await cache.match(request, { ignoreSearch: true });
  if (fallback) return fallback;
  return new Response('Offline', { status: 503, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (request.headers.has('range')) return;
  event.respondWith(handleAsset(event));
});
