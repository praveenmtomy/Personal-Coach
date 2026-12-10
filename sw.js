// Offline cache for the app shell and the pose tracker. Bump VERSION on every release.
const VERSION = 'pc-4';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'plan.js', 'pose.js', 'db.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png'];
const HEAVY = ['vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'vendor/mediapipe/pose_landmarker_lite.task'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(async (c) => { await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))); c.addAll(HEAVY).catch(() => {}); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // App files: network first so updates land, cache as fallback. Heavy files and demos: cache first.
  const heavy = u.pathname.includes('/vendor/') || u.pathname.includes('/demos/');
  e.respondWith(heavy
    ? caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { if (res.ok) caches.open(VERSION).then((c) => c.put(e.request, res.clone())); return res; }))
    : fetch(e.request, { cache: 'no-cache' }).then((res) => { if (res.ok) { const cl = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, cl)); } return res; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
