// On-device storage (IndexedDB). Everything stays on this phone.
const DB = 'repcoach', VER = 1;
let dbp;
function open() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('kv');                                  // settings, misc
      d.createObjectStore('body', { keyPath: 'date' });           // {date, weight, waist}
      d.createObjectStore('sessions', { keyPath: 'id' });         // {id:date+day, date, day, log, pain}
      d.createObjectStore('videos', { keyPath: 'id', autoIncrement: true }); // {id, date, ex, blob, type, summary}
    };
    r.onsuccess = () => {
      const d = r.result;
      // iPhone Safari can drop the connection when the app is in the background: open a fresh one next time
      d.onclose = () => { dbp = null; };
      d.onversionchange = () => { d.close(); dbp = null; };
      res(d);
    };
    r.onerror = () => { dbp = null; rej(r.error); };
    r.onblocked = () => { dbp = null; rej(new Error('Storage is busy. Close other FitBurrow tabs and try again')); };
  });
  return dbp;
}
function once(store, mode, fn) {
  return open().then((d) => new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    const req = fn(s);
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error || new Error('Storage error'));
    t.onabort = () => rej(t.error || new Error('Storage was interrupted'));
  }));
}
// one retry on a fresh connection (fixes "Connection to Indexed Database server lost" on iOS)
async function tx(store, mode, fn) {
  try { return await once(store, mode, fn); }
  catch (e) { dbp = null; return once(store, mode, fn); }
}
export const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
// Listeners hear about every change (used to schedule backups)
const subs = new Set();
export const onWrite = (fn) => subs.add(fn);
const tell = (store, key) => subs.forEach((f) => { try { f(store, key); } catch {} });
export const put = (store, val, key) => tx(store, 'readwrite', (s) => s.put(val, key)).then((r) => { tell(store, key ?? r); return r; });
export const del = (store, key) => tx(store, 'readwrite', (s) => s.delete(key)).then((r) => { tell(store, key); return r; });
export const all = (store) => tx(store, 'readonly', (s) => s.getAll());
export const count = (store) => tx(store, 'readonly', (s) => s.count());
export async function persist() { try { return await navigator.storage?.persist?.(); } catch { return false; } }
// Wipe everything on this phone (used by "Delete my data")
export async function wipe() {
  for (const st of ['kv', 'body', 'sessions', 'videos']) await tx(st, 'readwrite', (s) => s.clear());
}
