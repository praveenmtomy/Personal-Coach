// Offline support: every app file is saved on the phone at install, so the app works with no signal.
// tools/release.py rewrites VERSION and FILES on each release.
const VERSION = 'pc-58';
const FILES = ['./', 'account.js', 'app.js', 'backend/google-sheet-sync.gs', 'bodymap.js', 'calories.js', 'config.js', 'db.js', 'demos/band-bent-row.svg', 'demos/band-chest-press.svg', 'demos/band-curl.svg', 'demos/band-glute-bridge.svg', 'demos/band-pallof-press.svg', 'demos/band-pulldown.svg', 'demos/band-rdl.svg', 'demos/band-row.svg', 'demos/band-shoulder-press.svg', 'demos/band-split-squat.svg', 'demos/band-squat.svg', 'demos/bird-dog.svg', 'demos/brisk-walk.svg', 'demos/bw-box-squat.svg', 'demos/calf-raise.svg', 'demos/cat-cow.svg', 'demos/chest-press.svg', 'demos/chest-supported-row.svg', 'demos/close-push-up.svg', 'demos/curl-up.svg', 'demos/db-curl.svg', 'demos/db-floor-press.svg', 'demos/db-incline-press.svg', 'demos/db-rdl.svg', 'demos/db-row.svg', 'demos/dead-bug.svg', 'demos/farmer-carry.svg', 'demos/glute-bridge.svg', 'demos/goblet-box-squat.svg', 'demos/half-kneeling-press.svg', 'demos/hamstring-curl.svg', 'demos/hip-hinge.svg', 'demos/incline-push-up.svg', 'demos/inverted-row.svg', 'demos/lat-pulldown.svg', 'demos/leg-press.svg', 'demos/pallof-press.svg', 'demos/pike-push-up.svg', 'demos/plank.svg', 'demos/reverse-lunge.svg', 'demos/seated-cable-row.svg', 'demos/side-plank-knees.svg', 'demos/step-up.svg', 'demos/suitcase-carry.svg', 'demos/wall-slide.svg', 'fonts/barlow-condensed-800.woff2', 'fonts/fredoka.woff2', 'fonts/nunito.woff2', 'fun.js', 'gear.js', 'icons/favicon-32.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/icon-maskable.svg', 'icons/icon.svg', 'index.html', 'manifest.webmanifest', 'plan.js', 'pose.js', 'recovery.js', 'styles.css', 'sync.js', 'tap.js', 'units.js', 'vendor/mediapipe/pose_landmarker_lite.task', 'vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'voice.js', 'worn.js', 'yearmap.js'];
const FONT_CACHE = 'fonts-v1';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    // fetch fresh copies (skip the browser's HTTP cache), a few at a time
    const queue = [...FILES];
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) { const u = queue.shift(); const r = await fetch(new Request(u, { cache: 'reload' })); if (!r.ok) throw new Error(u + ' ' + r.status); await c.put(u, r); }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== FONT_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  // Google Fonts: serve from cache, refresh in the background
  if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT_CACHE).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (u.origin !== location.origin) return;
  const heavy = u.pathname.includes('/vendor/') || u.pathname.includes('/demos/') || u.pathname.includes('/icons/');
  if (heavy) { e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req))); return; }
  // App files: network first (no HTTP cache) so updates land at once; saved copy when offline
  e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const cl = res.clone(); caches.open(VERSION).then((c) => c.put(req, cl)); }
    return res;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? caches.match('./') : Response.error())));
});
