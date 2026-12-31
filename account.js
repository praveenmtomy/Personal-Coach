// Sign-in with a name and a 6-digit PIN. The PIN never leaves the phone: only a slow hash of it does.
// Full backups (no videos) are stored in the Sheet through the Sheet script.
import { SYNC_URL } from './config.js';
import { send as ask } from './net.js';
import * as db from './db.js';

export const enabled = () => !!SYNC_URL;
export const get = () => db.get('kv', 'account').catch(() => null);

export async function hashPin(user, pin) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('personal-coach:' + user.trim().toLowerCase()), iterations: 150000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function call(body) {
  if (!navigator.onLine) throw new Error('You\'re offline. Connect to the internet and try again');
  const r = await ask('', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
export async function signup(user, pin, personId) {
  const pin_hash = await hashPin(user, pin);
  const j = await call({ action: 'signup', user, pin_hash, person_id: personId, old_hash: (await get())?.pin_hash || '' }); // changing a PIN needs the one before
  await db.put('kv', personId, 'device'); // the sign-in belongs to this id, so the backups must use it too
  await db.put('kv', { user: j.user, pin_hash, at: Date.now() }, 'account');
  await backup();
  return j;
}
// What the server says about the recovery email: the address with most of it hidden, and whether emails can be sent at all
const mailBits = (j) => ({ mail: j.mail || '', mailOn: !!j.mail_on });
export async function signin(user, pin) {
  const pin_hash = await hashPin(user, pin);
  const j = await call({ action: 'signin', user, pin_hash });
  await restore(j.person_id, j.backup);
  await db.put('kv', { user: j.user, pin_hash, at: Date.now(), ...mailBits(j) }, 'account');
  return j;
}
// With a one-time code instead of the old PIN (see resetCode in the .gs)
export async function reset(user, code, pin) {
  const pin_hash = await hashPin(user, pin);
  const j = await call({ action: 'reset', user, code: code.replace(/\D/g, ''), pin_hash });
  await restore(j.person_id, j.backup);
  await db.put('kv', { user: j.user, pin_hash, at: Date.now(), ...mailBits(j) }, 'account');
  return j;
}
// Forgot PIN: a code to the recovery email. False = no email is saved for that name
export const askCode = async (user) => (await call({ action: 'reset_ask', user })).sent;
// The recovery email only counts once the code sent to it is typed in
async function mailCall(action, o) {
  const a = await get(); if (!a) throw new Error('Save a sign-in first');
  const j = await call({ action, person_id: await db.get('kv', 'device'), pin_hash: a.pin_hash, ...o });
  if (action !== 'mail_add') await db.put('kv', { ...(await get()), mail: j.mail || '' }, 'account');
}
export const mailAdd = (email) => mailCall('mail_add', { email });
export const mailConfirm = (code) => mailCall('mail_ok', { code: code.replace(/\D/g, '') });
export const mailOff = () => mailCall('mail_off');
// On a phone that is signed in the old PIN isn't needed
export const changePin = async (pin) => signup((await get()).user, pin, await db.get('kv', 'device'));
// Everything except videos
export async function snapshot() {
  const kv = await db.all('kv').catch(() => []);
  return {
    v: 1, at: Date.now(),
    profile: await db.get('kv', 'profile'), settings: await db.get('kv', 'settings'),
    sessions: await db.all('sessions'), body: await db.all('body'),
    notes: kv.filter((x) => ['day', 'week', 'checkin'].includes(x?.kind)),
    groups: await db.get('kv', 'groups').catch(() => null), groupTags: await db.get('kv', 'groupTags').catch(() => null), badges: await db.get('kv', 'badges').catch(() => null),
  };
}
const keyFor = (x) => x.kind === 'day' ? 'day:' + x.date : x.kind === 'week' ? 'week:' + x.week : 'checkin:' + x.date;
async function restore(personId, b) {
  await db.put('kv', personId, 'device'); try { localStorage.setItem('device', personId); } catch { /* the main one counts */ }
  if (!b) return;
  if (b.profile) await db.put('kv', b.profile, 'profile');
  if (b.settings) await db.put('kv', b.settings, 'settings');
  for (const s of b.sessions || []) await db.put('sessions', s);
  for (const r of b.body || []) await db.put('body', r);
  for (const x of b.notes || []) await db.put('kv', x, keyFor(x));
  for (const k of ['groups', 'groupTags', 'badges']) if (b[k]) await db.put('kv', b[k], k);
}
const STALE = 'Your PIN was changed on another phone. Sign in again with the new one';
let t = 0, last = 0;
export function scheduleBackup() {
  clearTimeout(t);
  t = setTimeout(() => backup().catch(() => {}), Math.max(15000, 120000 - (Date.now() - last)));
}
export async function backup() {
  const a = await get(); if (!a || !enabled() || !navigator.onLine) return false;
  if (a.stale) throw new Error(STALE);
  const person_id = await db.get('kv', 'device');
  try {
    const j = await call({ action: 'backup', person_id, pin_hash: a.pin_hash, data: await snapshot() }), now = await get(), bits = mailBits(j);
    if (now?.pin_hash === a.pin_hash && (now.mail !== bits.mail || now.mailOn !== bits.mailOn)) await db.put('kv', { ...now, ...bits }, 'account');
  }
  catch (e) { if (e.message !== 'Wrong name or PIN') throw e; await db.put('kv', { ...a, stale: true }, 'account'); throw new Error(STALE); } // trying again would only lock the sign-in
  last = Date.now(); await db.put('kv', last, 'lastBackup');
  return true;
}
