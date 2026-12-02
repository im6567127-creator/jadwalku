const CACHE_NAME = 'jadwalku-shell-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './jadwal.html',
  './keuangan.html',
  './tabungan.html',
  './bisnis.html',
  './catatan.html',
  './tentang.html',
  './tugas.html',
  './style.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/db.js',
  './js/nav.js',
  './js/reminder.js',
  './js/recap.js',
  './js/index.js',
  './js/jadwal.js',
  './js/keuangan.js',
  './js/tabungan.js',
  './js/bisnis.js',
  './js/catatan.js',
  './js/tentang.js',
  './js/tugas.js',
  './js/pwa.js',
  './sound/soundreality-mobile-ringtone-542006.mp3'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith('jadwalku-shell-') && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

async function serveRangeRequest(request, response) {
  const range = request.headers.get('range');
  const match = range && /^bytes=(\d+)-(\d*)$/.exec(range);
  if (!match) return response;

  const body = await response.arrayBuffer();
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), body.byteLength - 1) : body.byteLength - 1;
  if (start >= body.byteLength || start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${body.byteLength}` }
    });
  }

  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes ${start}-${end}/${body.byteLength}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached && request.headers.has('range')) return serveRangeRequest(request, cached);

    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic' && !request.headers.has('range')) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const fallback = await caches.match('./index.html');
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
