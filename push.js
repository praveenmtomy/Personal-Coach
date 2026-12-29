// Phone notifications for new messages, high-fives and hellos, and the red badge on the app icon.
// Standard Web Push: works for the app on the Home Screen (iPhone 16.4 or later) and in Android and computer browsers.
import * as db from './db.js';
import * as sync from './sync.js';

const get = (k) => db.get('kv', k).catch(() => null);
export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const blocked = () => supported() && Notification.permission === 'denied';
// isLive: this phone gets notifications at all. isOn: also for messages (someone may want only workout reminders)
export const isLive = async () => supported() && Notification.permission === 'granted' && !!(await get('push'))?.on;
export const isOn = async () => (await isLive()) && (await get('push'))?.msgs !== false;
export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'GMT';
// Off unless the person switched it on (until v88 it was on for everyone who hadn't chosen)
export const quiet = async () => (await get('push'))?.quiet === true;
// The server hands out its public key once notifications are set up there. Until then the app doesn't offer them.
export const ready = async () => supported() && !!(await get('pushKey'));

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const same = (buf, key) => !!buf && String(new Uint8Array(buf)) === String(bytes(key));
const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('Close FitBurrow, open it again and try once more')), 8000))]);
async function register(hello, set = {}) {
  const reg = await swReady(), key = await get('pushKey'), was = { ...(await get('push')), ...set };
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options?.applicationServerKey, key)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  const tz = zone(), quiet = was.quiet === true;
  await sync.pushOn(sub.toJSON(), tz, quiet, hello, was.msgs !== false);
  await db.put('kv', { ...was, on: true, quietSent: quiet, endpoint: sub.endpoint, tz, key, person: sync.myId(), at: Date.now() }, 'push');
}
// Call straight from a tap: iPhone only shows its question then
async function ask() {
  const p = await Notification.requestPermission();
  if (p !== 'granted') throw new Error(p === 'denied' ? 'Notifications are blocked for FitBurrow. Turn them on in your phone\'s settings' : 'Notifications are still off');
}
export async function turnOn() { await ask(); await register(true, { msgs: true }); }
// For workout reminders: leaves messages as they are, or off if this phone had no notifications yet
export async function allow() { const had = supported() && Notification.permission === 'granted'; await ask(); if (!had || !(await isLive())) await register(false, { msgs: false }); }
// keep: workout reminders still need this phone's address, so only messages stop
export async function turnOff(keep) {
  if (keep) return register(false, { msgs: false });
  const was = (await get('push')) || {};
  if (was.endpoint) await sync.pushOff(was.endpoint);
  await db.put('kv', { ...was, on: false }, 'push');
  try { await (await (await swReady()).pushManager.getSubscription())?.unsubscribe(); } catch { /* the server already forgot this phone */ }
}
export async function setQuiet(v) {
  const was = (await get('push')) || {}; await db.put('kv', { ...was, quiet: v }, 'push');
  try { await register(false); } catch (e) { await db.put('kv', was, 'push'); throw e; }
}
// When the app opens: phones sometimes change their notification address, and people travel or sign in as someone else
export async function keepFresh() {
  if (!(await isLive()) || !(await ready()) || !navigator.onLine) return;
  const p = await get('push'), sub = await (await swReady()).pushManager.getSubscription();
  if (sub?.endpoint === p.endpoint && p.key === (await get('pushKey')) && p.person === sync.myId() && p.quietSent === (p.quiet === true) && p.tz === Intl.DateTimeFormat().resolvedOptions().timeZone && Date.now() - p.at < 7 * 864e5) return;
  await register(false);
}
// The app icon: a red badge with the number of unread messages (iPhone, computers). Android shows its own dot while a
// notification is waiting, so notifications for chats that have been read are taken away.
export async function showUnread(groups) {
  const n = Object.values(groups).reduce((a, x) => a + x, 0);
  try { await (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.()); } catch { /* not allowed or not supported */ }
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const x of (await reg?.getNotifications?.()) || []) if (x.data?.kind !== 'chat' || (x.data.group ? !groups[x.data.group] : !n)) x.close();
  } catch { /* none */ }
}
