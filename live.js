// Live chat on the cloud version: the server says "look again" on a group's channel, never what was written.
// Switched off while config.js has no LIVE address; the app then checks every few seconds, as before.
import { LIVE } from './config.js';
let ws = null, tries = 0, beat = 0, retry = 0, ref = 0, joined = new Set(); const topics = new Map(); // topic -> Set of listeners
export const on = () => !!LIVE;
export const up = (topic) => joined.has(topic);
const send = (topic, event, payload = {}) => { if (ws?.readyState === 1) ws.send(JSON.stringify({ topic, event, payload, ref: String(++ref) })); };
const join = (t) => send('realtime:' + t, 'phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, private: false } });
function tell(t, what) { topics.get(t)?.forEach((fn) => { try { fn(what); } catch { /* one screen never stops the others */ } }); }
function open() {
  if (!LIVE || ws || !topics.size || document.hidden || !navigator.onLine) return;
  clearTimeout(retry); const s = ws = new WebSocket(`${LIVE.url}?apikey=${encodeURIComponent(LIVE.key)}&vsn=1.0.0`); let alive = Date.now();
  s.onopen = () => { topics.forEach((_, t) => join(t)); clearInterval(beat); beat = setInterval(() => { if (Date.now() - alive > 70000) return s.close(); send('phoenix', 'heartbeat'); }, 25000); };
  s.onmessage = (e) => {
    alive = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; }
    const t = String(m.topic || '').replace(/^realtime:/, ''); if (!topics.has(t)) return;
    if (m.event === 'phx_reply' && m.payload?.status === 'ok' && !joined.has(t)) { joined.add(t); tries = 0; tell(t, 'chat'); } // anything written while we were away
    if (m.event === 'phx_error' || m.event === 'phx_close') joined.delete(t);
    if (m.event === 'broadcast') tell(t, m.payload?.event);
  };
  s.onclose = () => { if (ws !== s) return; ws = null; joined = new Set(); clearInterval(beat); if (topics.size && !document.hidden) retry = setTimeout(open, Math.min(60000, 1000 * 2 ** tries++)); };
}
// Listen to one group. Returns how to stop
export function watch(topic, fn) {
  if (!LIVE || !topic) return () => {};
  if (!topics.has(topic)) { topics.set(topic, new Set()); join(topic); } topics.get(topic).add(fn); open();
  return () => { const l = topics.get(topic); if (!l) return; l.delete(fn); if (!l.size) { topics.delete(topic); joined.delete(topic); send('realtime:' + topic, 'phx_leave'); if (!topics.size) ws?.close(); } };
}
if (LIVE) { // nothing stays open in the background: notifications take over there
  document.addEventListener('visibilitychange', () => { if (document.hidden) { const s = ws; ws = null; joined = new Set(); clearInterval(beat); s?.close(); } else { tries = 0; open(); } });
  addEventListener('online', () => { tries = 0; open(); });
}
