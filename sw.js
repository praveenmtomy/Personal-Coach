// Offline support: every app file is saved on the phone at install, so the app works with no signal.
// tools/release.py rewrites VERSION, VENDOR and FILES on each release.
const VERSION = 'pc-120';
// The camera tracking files (20 MB) hardly ever change, so they are kept from one version to the next. The name changes when they do.
const VENDOR = 'vendor-ee4b3230';
const FILES = ['./', 'account.js', 'app.js', 'backend/google-sheet-sync.gs', 'bests.js', 'bodymap.js', 'breaks.js', 'buddy.js', 'calories.js', 'challenge.js', 'config.js', 'db.js', 'demos/arm-swings.svg', 'demos/band-bent-row.svg', 'demos/band-chest-press.svg', 'demos/band-curl.svg', 'demos/band-glute-bridge.svg', 'demos/band-pallof-press.svg', 'demos/band-pulldown.svg', 'demos/band-rdl.svg', 'demos/band-row.svg', 'demos/band-shoulder-press.svg', 'demos/band-split-squat.svg', 'demos/band-squat.svg', 'demos/belly-stretch.svg', 'demos/bird-dog.svg', 'demos/brisk-walk.svg', 'demos/bulgarian-split-squat.svg', 'demos/bw-box-squat.svg', 'demos/calf-raise.svg', 'demos/calf-stretch.svg', 'demos/cat-cow.svg', 'demos/chest-press.svg', 'demos/chest-stretch.svg', 'demos/chest-supported-row.svg', 'demos/close-push-up.svg', 'demos/curl-up.svg', 'demos/dark/arm-swings.svg', 'demos/dark/band-bent-row.svg', 'demos/dark/band-chest-press.svg', 'demos/dark/band-curl.svg', 'demos/dark/band-glute-bridge.svg', 'demos/dark/band-pallof-press.svg', 'demos/dark/band-pulldown.svg', 'demos/dark/band-rdl.svg', 'demos/dark/band-row.svg', 'demos/dark/band-shoulder-press.svg', 'demos/dark/band-split-squat.svg', 'demos/dark/band-squat.svg', 'demos/dark/belly-stretch.svg', 'demos/dark/bird-dog.svg', 'demos/dark/brisk-walk.svg', 'demos/dark/bulgarian-split-squat.svg', 'demos/dark/bw-box-squat.svg', 'demos/dark/calf-raise.svg', 'demos/dark/calf-stretch.svg', 'demos/dark/cat-cow.svg', 'demos/dark/chest-press.svg', 'demos/dark/chest-stretch.svg', 'demos/dark/chest-supported-row.svg', 'demos/dark/close-push-up.svg', 'demos/dark/curl-up.svg', 'demos/dark/db-curl.svg', 'demos/dark/db-floor-press.svg', 'demos/dark/db-incline-press.svg', 'demos/dark/db-rdl.svg', 'demos/dark/db-row.svg', 'demos/dark/dead-bug.svg', 'demos/dark/farmer-carry.svg', 'demos/dark/feet-up-push-up.svg', 'demos/dark/feet-up-row.svg', 'demos/dark/floor-close-push-up.svg', 'demos/dark/glute-bridge.svg', 'demos/dark/goblet-box-squat.svg', 'demos/dark/half-kneeling-press.svg', 'demos/dark/hamstring-curl.svg', 'demos/dark/hamstring-stretch.svg', 'demos/dark/hip-fold.svg', 'demos/dark/hip-hinge.svg', 'demos/dark/hip-stretch.svg', 'demos/dark/incline-push-up.svg', 'demos/dark/inverted-row.svg', 'demos/dark/knee-hug.svg', 'demos/dark/lat-pulldown.svg', 'demos/dark/leg-press.svg', 'demos/dark/leg-swings.svg', 'demos/dark/march.svg', 'demos/dark/pallof-press.svg', 'demos/dark/pike-push-up.svg', 'demos/dark/plank-shoulder-tap.svg', 'demos/dark/plank.svg', 'demos/dark/push-up.svg', 'demos/dark/quad-stretch.svg', 'demos/dark/reach-pull.svg', 'demos/dark/reverse-lunge.svg', 'demos/dark/seated-cable-row.svg', 'demos/dark/side-plank-knees.svg', 'demos/dark/side-plank.svg', 'demos/dark/single-leg-bridge.svg', 'demos/dark/single-leg-calf-raise.svg', 'demos/dark/single-leg-hinge.svg', 'demos/dark/slow-breaths.svg', 'demos/dark/slow-squat.svg', 'demos/dark/step-up.svg', 'demos/dark/suitcase-carry.svg', 'demos/dark/triceps-stretch.svg', 'demos/dark/wall-reach.svg', 'demos/dark/wall-slide.svg', 'demos/db-curl.svg', 'demos/db-floor-press.svg', 'demos/db-incline-press.svg', 'demos/db-rdl.svg', 'demos/db-row.svg', 'demos/dead-bug.svg', 'demos/farmer-carry.svg', 'demos/feet-up-push-up.svg', 'demos/feet-up-row.svg', 'demos/floor-close-push-up.svg', 'demos/glute-bridge.svg', 'demos/goblet-box-squat.svg', 'demos/half-kneeling-press.svg', 'demos/hamstring-curl.svg', 'demos/hamstring-stretch.svg', 'demos/hip-fold.svg', 'demos/hip-hinge.svg', 'demos/hip-stretch.svg', 'demos/incline-push-up.svg', 'demos/inverted-row.svg', 'demos/knee-hug.svg', 'demos/lat-pulldown.svg', 'demos/leg-press.svg', 'demos/leg-swings.svg', 'demos/march.svg', 'demos/pallof-press.svg', 'demos/pike-push-up.svg', 'demos/plank-shoulder-tap.svg', 'demos/plank.svg', 'demos/push-up.svg', 'demos/quad-stretch.svg', 'demos/reach-pull.svg', 'demos/reverse-lunge.svg', 'demos/seated-cable-row.svg', 'demos/side-plank-knees.svg', 'demos/side-plank.svg', 'demos/single-leg-bridge.svg', 'demos/single-leg-calf-raise.svg', 'demos/single-leg-hinge.svg', 'demos/slow-breaths.svg', 'demos/slow-squat.svg', 'demos/step-up.svg', 'demos/suitcase-carry.svg', 'demos/triceps-stretch.svg', 'demos/wall-reach.svg', 'demos/wall-slide.svg', 'diary.js', 'favs.js', 'fonts/barlow-condensed-800.woff2', 'fonts/fredoka.woff2', 'fonts/nunito.woff2', 'fun.js', 'gear.js', 'guide.js', 'icons/favicon-32.png', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/icon-maskable.svg', 'icons/icon.svg', 'index.html', 'levels.js', 'live.js', 'manifest.webmanifest', 'net.js', 'owner.js', 'plan.js', 'pose.js', 'push.js', 'recipes.js', 'recovery.js', 'remind.js', 'rest.js', 'resting.js', 'safety.js', 'styles.css', 'sync.js', 'tap.js', 'today.js', 'together.js', 'units.js', 'update.js', 'vendor/mediapipe/pose_landmarker_lite.task', 'vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm', 'voice.js', 'watch.js', 'worn.js', 'yearmap.js'];
const FONT_CACHE = 'fonts-v1';

/* ---------- Notifications: shown even when the app is closed ---------- */
// Adds to the unread counts the app keeps on the phone, and returns the new total for the badge on the icon
function countUnread(add) {
  return new Promise((done) => {
    const r = indexedDB.open('repcoach');
    r.onupgradeneeded = () => r.transaction.abort(); // the app makes the database, not this
    r.onerror = () => done(0);
    r.onsuccess = () => {
      let total = 0; const d = r.result, end = () => { d.close(); done(total); };
      try {
        const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('unread');
        q.onsuccess = () => {
          const groups = { ...(q.result?.groups || {}) };
          for (const [g, n] of Object.entries(add)) groups[g] = (groups[g] || 0) + n;
          total = Object.values(groups).reduce((a, n) => a + n, 0);
          s.put({ ...(q.result || {}), groups }, 'unread');
        };
        t.oncomplete = end; t.onabort = end;
      } catch { end(); }
    };
  });
}
// Something the app keeps on the phone, or null
function kept(key) {
  return new Promise((done) => {
    const r = indexedDB.open('repcoach');
    r.onupgradeneeded = () => r.transaction.abort(); r.onerror = () => done(null);
    r.onsuccess = () => { const d = r.result; try { const q = d.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => { d.close(); done(q.result ?? null); }; q.onerror = () => { d.close(); done(null); }; } catch { d.close(); done(null); } };
  });
}
// A workout reminder: the phone itself knows which workout is next, the server doesn't
async function remindText(m) {
  const i = await kept('remindInfo'), d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (!i) return;
  if (i.done === day) Object.assign(m, { title: '✓ Today\'s workout is done', body: 'Nice work! Nothing more to do today.' });
  else m.body = i.days?.[day] || i.other || m.body;
}
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data?.json() || {}; } catch { /* unreadable: show the plain note below */ }
  e.waitUntil((async () => {
    const chat = !m.kind || m.kind === 'chat'; if (m.kind === 'remind') await remindText(m);
    // iPhone turns notifications off for apps that stay silent, so always show one
    await self.registration.showNotification(m.title || 'FitBurrow', { body: m.body || 'You have a new message', tag: m.tag || 'new', renotify: true, icon: 'icons/icon-192.png', data: { group: m.group || '', kind: m.kind || 'chat' } });
    if (chat) { const n = await countUnread(m.add || {}); try { await self.navigator.setAppBadge?.(n || 1); } catch { /* not supported */ } }
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'pushed', kind: m.kind || 'chat' });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { group, kind } = e.notification.data || {}, to = kind === 'remind' ? 'workout' : !group ? 'today' : (kind === 'chat' ? 'chat=' : 'group=') + group;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
    if (open) { open.postMessage({ type: 'open', to }); try { await open.focus(); return; } catch { /* open a new one */ } }
    await self.clients.openWindow('./#' + to);
  })());
});

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION), big = await caches.open(VENDOR);
    // fetch fresh copies (skip the browser's HTTP cache), a few at a time
    const queue = [...FILES];
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) { const u = queue.shift(), to = u.startsWith('vendor/') ? big : c; if (to === big && await big.match(u)) continue; const r = await fetch(new Request(u, { cache: 'reload' })); if (!r.ok) throw new Error(u + ' ' + r.status); await to.put(u, r); }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![VERSION, VENDOR, FONT_CACHE].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
