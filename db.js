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
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    const req = fn(s);
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}
export const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
export const put = (store, val, key) => tx(store, 'readwrite', (s) => s.put(val, key));
export const del = (store, key) => tx(store, 'readwrite', (s) => s.delete(key));
export const all = (store) => tx(store, 'readonly', (s) => s.getAll());
export async function persist() { try { return await navigator.storage?.persist?.(); } catch { return false; } }
