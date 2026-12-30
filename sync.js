// Optional backup to the coach's database. Only runs when SYNC_URL is set and the person agreed.
// Works offline-first: changes wait in a queue on the phone and go out when there's signal.
import { SYNC_URL } from './config.js';
import { send as ask } from './net.js';
import * as db from './db.js';
import { EXERCISES, needsDoctor, goalKinds } from './plan.js';

let profile = null, device = null, timer = 0, busy = null;
export const enabled = () => !!SYNC_URL;
export async function init(p) {
  profile = p;
  // One id for this phone, for good: the sign-in, backups and groups all hang on it. iPhone storage sometimes fails for a moment, so it is kept in two places,
  // and what is in the main one always wins
  const mirror = (v) => { try { if (v) localStorage.setItem('device', v); return localStorage.getItem('device'); } catch { return v || null; } };
  let kept = null; for (let i = 0; i < 3; i++) { try { kept = await db.get('kv', 'device'); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  device = kept || mirror() || crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2);
  mirror(device); if (!kept) for (let i = 0; i < 3; i++) { try { await db.put('kv', device, 'device'); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  addEventListener('online', () => flush());
  flush();
}
export const setProfile = (p) => { profile = p; };
let inGroups = false;
export const setInGroups = (v) => { inGroups = !!v; };
const on = (type) => enabled() && (type === 'members' || type === 'days' ? !!(profile?.community || inGroups) : !!profile?.consentSync);
const anyOn = () => enabled() && (profile?.consentSync || profile?.community || inGroups);
const who = () => ({ person_id: device, name: profile?.name || '' });

async function enqueue(type, row) {
  if (!on(type)) return;
  const q = (await db.get('kv', 'syncq').catch(() => null)) || {};
  q[type + ':' + row.id] = { type, row, at: Date.now() };
  await db.put('kv', q, 'syncq');
  clearTimeout(timer); timer = setTimeout(flush, 1500);
}
// One send at a time. A caller that arrives in the middle waits, so a screen never asks the group before the day has arrived
export async function flush() {
  while (busy) await busy;
  if (!anyOn() || !navigator.onLine) return;
  busy = send(); try { await busy; } finally { busy = null; }
}
async function send() {
  const q = (await db.get('kv', 'syncq').catch(() => null)) || {};
  const keys = Object.keys(q).slice(0, 40); if (!keys.length) return;
  try {
    // text/plain needs no CORS preflight. Google's script can't be read back (no-cors); the cloud server says whether it kept them, and otherwise they stay in the queue
    const google = SYNC_URL.startsWith('https://script.google.com/');
    const r = await ask('', { method: 'POST', ...(google ? { mode: 'no-cors' } : {}), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(keys.map((k) => ({ type: q[k].type, row: q[k].row }))) });
    if (!google && !(await r.json()).ok) throw new Error('not kept');
    const now = (await db.get('kv', 'syncq').catch(() => null)) || {};
    for (const k of keys) if (now[k]?.at === q[k].at) delete now[k];
    await db.put('kv', now, 'syncq');
    if (Object.keys(now).length) setTimeout(flush, 500);
    await db.put('kv', Date.now(), 'lastSync');
  } catch { /* offline or blocked: try again later */ }
}
export async function pending() { return Object.keys((await db.get('kv', 'syncq').catch(() => null)) || {}).length; }

export function person(p) {
  return enqueue('people', { id: device, name: p.name || '', age: p.age, sex: p.sex, height_cm: p.height, start_weight_kg: p.weight, goal: [...new Set(goalKinds(p).map((k) => ({ weight: 'fat', move: 'fitness' }[k] || k)))].join(', '), experience: p.exp,
    days_per_week: p.days, minutes: p.minutes, trains_at: String(p.place || '').replace('+', ', '), pain_areas: (p.injuries || []).join(', '), health_condition: p.conditions ? 'yes' : 'no',
    doctor_check_needed: needsDoctor(p) ? 'yes' : 'no', consent_at: p.consentSync ? new Date(p.consentSync).toISOString() : '' });
}
export function session(s, title) {
  if (s.__done) activeDay(s.date, true, '');
  const ex = Object.entries(s.log || {}).filter(([, sets]) => sets.some((t) => t.done || t.kg || t.reps));
  return enqueue('workouts', { id: device + ':' + s.id, ...who(), date: s.date, session: title || s.day,
    exercises: ex.map(([id]) => EXERCISES[id]?.name || id).join(', '),
    sets_done: ex.map(([id, sets]) => `${EXERCISES[id]?.name || id}: ${sets.filter((t) => t.done || t.kg || t.reps).map((t) => `${t.kg || 0}kg x ${t.reps || '?'}`).join(', ')}`).join(' | '),
    back_pain: s.pain ?? '', notes: [s.notes, ...Object.entries(s.exNotes || {}).filter(([, n]) => n).map(([id, n]) => `${EXERCISES[id]?.name || id}: ${n}`)].filter(Boolean).join(' | ') });
}
export const body = (b) => enqueue('body', { id: device + ':' + b.date, ...who(), date: b.date, weight_kg: b.weight ?? '', waist_cm: b.waist ?? '' });
// People's own workouts: the group sees "Workout · legs" ("PT session" on older ones), never effort or notes, and they count as a workout
export const ptName = (e) => `${e.what === 'PT session' ? 'PT session' : 'Workout'}${e.focus ? ' · ' + e.focus.toLowerCase() : ''}`;
const actName = (e) => (e.pt ? ptName(e) : e.what);
export const day = (d) => { activeDay(d.date, (d.extra || []).some((e) => e.pt), (d.extra || []).map(actName).join(', '), true); return dayRow(d); };
const dayRow = (d) => enqueue('activities', { id: device + ':' + d.date, ...who(), date: d.date,
  extra_activity: (d.extra || []).map((e) => `${actName(e)}${e.mins ? ' ' + e.mins + ' min' : ''}${e.effort ? ', ' + e.effort : ''}${e.note ? ' (' + e.note + ')' : ''}`).join(' | '), day_note: d.note || '' });
export const week = (w) => enqueue('weeks', { id: device + ':' + w.week, ...who(), week_of: w.week, note: w.note || '' });
export const video = (id, v) => enqueue('videos', { id: device + ':' + id, ...who(), date: v.date, exercise: EXERCISES[v.ex]?.name || v.ex,
  reps: v.summary?.reps?.length ?? '', score: v.summary?.score ?? '', tracking: v.summary?.tracking != null ? Math.round(v.summary.tracking * 100) + '%' : '',
  back_warnings: (v.summary?.warns || []).join(' | ') });

// Friends leaderboard: a display name and the dates someone was active. Nothing else.
export const member = (name, active = true) => enqueue('members', { id: device, display_name: name, active: active ? 'yes' : 'no' });
// One row per day: a workout and an activity on the same day are merged, never overwrite each other
let dayHook = () => {}; export const onDay = (fn) => { dayHook = fn; }; // told whenever a day's log changes
export async function activeDay(date, workout, activity, setActivity = false) {
  dayHook();
  if (!on('days')) return;
  const k = 'dayShared:' + date, prev = (await db.get('kv', k).catch(() => null)) || {};
  if (setActivity && !activity && !prev.activity) return;
  // s = a workout from the app's plan, p = one the person logged. Kept apart, so taking back a logged one also takes it off the group's page
  const s = (prev.s ?? !!prev.workout) || (!setActivity && !!workout), p = setActivity ? !!workout : !!prev.p;
  const next = { workout: s || p, s, p, activity: setActivity ? (activity || '') : (activity || prev.activity || '') };
  await db.put('kv', next, k).catch(() => {});
  return enqueue('days', { id: device + ':' + date, person_id: device, date, workout: next.workout ? 'yes' : '', activity: next.activity });
}
export const myId = () => device;
export async function board() {
  const r = await ask('?action=board', { cache: 'no-store' });
  const j = await r.json(); if (!j.ok) throw new Error(j.error || 'board');
  await db.put('kv', { at: Date.now(), ...j }, 'board'); return j;
}
// Apple Watch / Apple Health days sent by the person's iPhone Shortcut
// How many people use FitBurrow (counts only), cached for a few hours
export async function stats() {
  const c = await db.get('kv', 'stats').catch(() => null);
  if (c?.people && Date.now() - c.at < 3600e3) return c;
  if (!enabled() || !navigator.onLine) return c;
  try { const j = await (await ask('?action=stats')).json(); if (j.ok) { const v = { at: Date.now(), people: j.people, active7: j.active7, groups: j.groups }; await db.put('kv', v, 'stats'); return v; } } catch { /* offline */ }
  return c;
}
export async function health() {
  const r = await ask('?action=health&person=' + encodeURIComponent(device), { cache: 'no-store' });
  const j = await r.json(); if (!j.ok) throw new Error(j.error || 'health');
  await db.put('kv', { at: Date.now(), days: j.days }, 'health'); return j.days;
}
export const syncUrl = () => SYNC_URL;

// Private groups. Each group has a secret invite code; people only ever see the groups they joined.
async function gcall(action, extra = {}) {
  if (!navigator.onLine) throw new Error('You\'re offline. Connect to the internet and try again');
  const r = await ask('', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, person_id: device, ...extra }) });
  const j = await r.json();
  if (!j.ok) throw Object.assign(new Error(j.error || 'Something went wrong'), { more: j });
  return j;
}
export const groupCreate = (name, display_name, avatar) => gcall('group_create', { name, display_name, avatar });
export const groupJoin = (group, display_name, avatar) => gcall('group_join', { group, display_name, avatar });
export const groupLeave = (group) => gcall('group_leave', { group });
export const groupEdit = (group, changes) => gcall('group_edit', { group, ...changes });
export const chalMark = (group, cid, days) => gcall('chal_mark', { group, cid, days });
export const groupRemove = (group, member) => gcall('group_remove', { group, member });
export async function groupBoard(group) {
  const j = await gcall('group_board', { group, today: localDay(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  if (j.media_days) try { localStorage.setItem('mediaDays', j.media_days); } catch { /* none */ }
  knowsSafety(j);
  try { localStorage.setItem('cooking', j.recipes == null ? '' : '1'); } catch { /* none */ }
  if (j.custom) await db.put('kv', { ...((await db.get('kv', 'chals').catch(() => null)) || {}), [group]: j.challenge || null }, 'chals');
  const seen = (await db.get('kv', 'chatSeen:' + group).catch(() => null)) || 0; j.chatUnread = (j.chat_last || 0) > seen;
  await db.put('kv', { at: Date.now(), ...j }, 'gboard:' + group); return j;
}
export const inviteLink = (code) => location.origin + location.pathname + '?join=' + encodeURIComponent(code);
export const groupCheer = (group, member, kind = 'cheer', note = '') => gcall('group_cheer', { group, member, kind, note, today: localDay() });
// The name of each group's live channel (cloud version only)
const topics = {};
let owner = false; // does this person look after FitBurrow? (cloud version only)
export const isOwner = () => owner;
export const ownerCall = (action, o) => gcall(action, o);
export const liveTopic = (g) => topics[g] || '';
export async function chatUnread(groups) {
  // how many new chat messages (from others) each of my groups has since I last opened its chat
  const seen = {}; for (const g of groups) seen[g] = (await db.get('kv', 'chatSeen:' + g).catch(() => null)) || 0;
  // breaks (dates only) go along until the server has them, so a friend isn't asked about someone who is away
  const list = (await db.get('kv', 'settings').catch(() => null))?.breaks, now = list && JSON.stringify(list), send = !!now && now !== (await db.get('kv', 'breaksSent').catch(() => null));
  const j = await gcall('chat_unread', { seen, ...(send ? { breaks: list } : {}) }), out = {};
  if (send && j.breaks_ok) await db.put('kv', now, 'breaksSent');
  Object.assign(topics, j.live); owner = !!j.admin;
  if (j.chals) await db.put('kv', j.chals, 'chals'); // challenges people built themselves, so this phone knows what to count
  for (const g of groups) { const u = j.groups?.[g]; if (u && u.n && u.last > (seen[g] || 0)) out[g] = u.n; }
  if ((j.push_key || '') !== ((await db.get('kv', 'pushKey').catch(() => null)) || '')) await db.put('kv', j.push_key || '', 'pushKey');
  if (!!j.remind !== !!(await db.get('kv', 'remindOk').catch(() => null))) await db.put('kv', !!j.remind, 'remindOk');
  await db.put('kv', { at: Date.now(), groups: out }, 'unread'); return out;
}
// Phone notifications (push.js)
export const pushOn = (sub, tz, quiet, hello, msgs) => gcall('webpush_on', { sub, tz, quiet, hello, msgs });
// Can the script send notifications and reminders? For people without a group (groups hear it from chat_unread). Says nothing about who asks.
export async function pushInfo() {
  if (!enabled() || !navigator.onLine || (await db.get('kv', 'remindOk').catch(() => null))) return;
  if (Date.now() - ((await db.get('kv', 'remindAt').catch(() => null)) || 0) < 6 * 36e5) return;
  const j = await (await ask('?action=push', { cache: 'no-store' })).json(); await db.put('kv', Date.now(), 'remindAt');
  if (j.push_key && j.remind) { await db.put('kv', j.push_key, 'pushKey'); await db.put('kv', true, 'remindOk'); }
}
export const remindSet = (r) => gcall('remind_set', r);
export const pushOff = (endpoint) => gcall('webpush_off', { endpoint });
export async function groupInbox() { const j = await gcall('group_inbox'), v = { at: Date.now(), items: j.items || [], asks: j.asks || [], buddies: j.buddies || [] }; await db.put('kv', v, 'inbox'); return v; }
// Answer to "Sam might like a hello from you"
export const askReply = (ask, hi) => gcall('ask_reply', { ask, hi, today: localDay() });
// Buddy week (two people, 7 days): ask, answer, stop, "I did the dare", and a quick line to the other one
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const buddyAsk = (group, member, dare) => gcall('buddy_ask', { group, member, dare, today: localDay() });
export const buddyReply = (buddy, yes) => gcall('buddy_reply', { buddy, yes, today: localDay() });
export const buddyOff = (buddy) => gcall('buddy_off', { buddy, today: localDay() });
export const buddyDone = (buddy) => gcall('buddy_done', { buddy, today: localDay() });
export const buddySay = (buddy, note) => gcall('buddy_say', { buddy, note, today: localDay() });
// Together today: plans people can join
export const planAdd = (group, plan) => gcall('plan_add', { group, ...plan });
export const planReply = (group, plan, yes) => gcall('plan_reply', { group, plan, yes });
export const planOff = (group, plan, text) => gcall('plan_off', { group, plan, text });
// Removes everything about this phone from the Sheet and the Drive backup
export const deleteMe = () => gcall('delete_me');
export const setAvatar = (avatar) => gcall('set_avatar', { avatar });
export const photoPost = (groups, image, caption, extra = {}) => gcall('photo_post', { groups, image, caption, today: localDay(), ...extra });
// Our recipes
export const recipeList = (group) => gcall('recipe_list', { group });
export const recipeGet = (group, recipe) => gcall('recipe_get', { group, recipe });
export const recipeSave = (group, rec, recipe = '') => gcall('recipe_save', { group, recipe, ...rec });
export const recipeLove = (group, recipe, on) => gcall('recipe_love', { group, recipe, on });
export const recipeOff = (group, recipe) => gcall('recipe_off', { group, recipe });
export const photoGet = (photo, group) => gcall('photo_get', { photo, group });
export const photoReact = (photo, group, emoji) => gcall('photo_react', { photo, group, emoji });
export const photoComment = (photo, group, text) => gcall('photo_comment', { photo, group, text });
export const photoDelete = (photo) => gcall('photo_delete', { photo });
// Free or Pro comes along with my groups, and is forgotten again when the server doesn't mention it
const keepPro = async (p) => { await db.put('kv', p || null, 'pro'); return p || null; };
export async function groupMine() { const j = await gcall('group_mine'); await keepPro(j.pro); return j; }
export const proStatus = async (fresh) => keepPro((await gcall('pro_status', { fresh: !!fresh })).pro);
export const proStart = (plan, pin_hash) => gcall('pro_start', { plan, pin_hash });
export const proManage = (pin_hash) => gcall('pro_manage', { pin_hash });
// Report and block. Hidden until the Sheet script knows them
const knowsSafety = (j) => { try { localStorage.setItem('safety', j.safety ? '1' : ''); } catch { /* none */ } };
export const reportSend = (group, kind, item, reason, block) => gcall('report_send', { group, kind, item, reason, block });
export const blockOn = (group, kind, item) => gcall('block_on', { group, kind, item });
export const blockOff = (id) => gcall('block_off', { id });
export const blockList = () => gcall('block_list');
// Group chat: text and photos, seen only by that group
export async function chatList(group) { const j = await gcall('chat_list', { group }); if (j.live) topics[group] = j.live; knowsSafety(j); try { localStorage.setItem('replies', j.replies ? '1' : ''); if (j.media_days) localStorage.setItem('mediaDays', j.media_days); } catch { /* none */ } await db.put('kv', { at: Date.now(), messages: j.messages || [] }, 'chat:' + group); return j.messages || []; }
// reply = the key of the message this one answers, photo = the same photo in What's new
export const chatSend = (group, text, media = '', { reply, photo } = {}) => gcall('chat_send', { group, text, media, ...(reply ? { reply } : {}), ...(photo ? { photo } : {}) });
export const chatReact = (group, key, emoji, on) => gcall('chat_react', { group, key, emoji, on });
export const canReply = () => { try { return localStorage.getItem('replies') === '1'; } catch { return false; } }; // the server knows replies, and emojis on messages
export const chatPhoto = (group, key) => gcall('chat_photo', { group, key });
export const chatDelete = (group, key) => gcall('chat_delete', { group, key });
