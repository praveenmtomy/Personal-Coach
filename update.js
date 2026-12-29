// New versions. The service worker (sw.js) downloads one in the background; this notices it and moves the open app over to it.
// By itself only when nobody can be in the middle of something, otherwise with a small "New version ready" button.
const NAME = /^pc-(\d+)$/, EVERY = 20 * 60e3;
let btn = null, ready = false;

// Is a newer version complete on this phone? done: the new one has just taken over, so it is. Otherwise ours has to be gone, because it's
// thrown away only after that. (A version can also be newer in the app than on the phone: files come from the internet first.)
async function newer(mine, done) {
  const have = (await caches.keys().catch(() => [])).map((k) => +(k.match(NAME)?.[1] || 0));
  return (done || !have.includes(+mine)) && Math.max(0, ...have) > +mine;
}

// mine: the version that is running. busy: true while a refresh would interrupt someone. leave: runs just before a refresh.
export function init({ mine, busy, leave }) {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  let touched = false, asked = 0;
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { touched = true; }, { once: true, capture: true });
  const reload = () => { leave(); location.reload(); };
  const paint = () => { btn.hidden = busy(); document.body.classList.toggle('upd', !btn.hidden); };
  const show = () => {
    if (!btn) {
      const live = document.createElement('div'); live.setAttribute('role', 'status');
      btn = document.createElement('button'); btn.id = 'upd'; btn.type = 'button'; btn.hidden = true;
      btn.innerHTML = '<span>New version ready</span><b>Tap to refresh</b>';
      btn.addEventListener('click', () => { btn.disabled = true; btn.innerHTML = '<span>Refreshing…</span>'; reload(); });
      live.append(btn); document.body.append(live);
      setInterval(paint, 1000); // steps aside while someone is busy, and comes back after
    }
    paint();
  };
  const check = async (done) => {
    if (!ready && !(await newer(mine, done))) return;
    ready = true;
    // just opened and not touched yet, or put away with nothing going on
    if (!busy() && (document.hidden || (!touched && performance.now() < 10e3))) return reload();
    show();
  };
  // Asks the server. An app on the Home Screen can stay open for days, so also each time it comes back to the front, and now and then.
  const ask = () => {
    if (document.hidden || Date.now() - asked < 60e3) return;
    asked = Date.now(); navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  };
  asked = Date.now();
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => check(true));
  document.addEventListener('visibilitychange', () => { check(); ask(); });
  addEventListener('online', ask);
  setInterval(ask, EVERY);
}
