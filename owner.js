// Cloud version only: the page for the person who looks after FitBurrow (reports first, then who uses the app).
// The server checks who is asking, and their PIN, every time. For everyone else the button never shows.
import * as account from './account.js';
import { ownerCall } from './sync.js';
const ago = (t) => { const d = Math.floor((Date.now() - Date.parse(t)) / 864e5); return d < 1 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
export async function ownerSheet({ sheet, esc, toast }) {
  const call = async (action, o) => ownerCall(action, { pin_hash: (await account.get())?.pin_hash || '', ...o });
  sheet('<div class="sheet-head"><h2>Look after FitBurrow</h2><button class="btn small" data-close>Close</button></div><div id="ow-rep"><p class="kv">Loading…</p></div><div id="ow-ppl"></div>');
  const box = () => document.getElementById('ow-rep'), fail = (e) => { if (box()) box().innerHTML = `<p class="err">${esc(e.message)}</p>`; };
  async function reports() {
    const { waiting, report: r } = await call('admin_reports'); if (!box()) return;
    if (!r) { box().innerHTML = '<div class="note"><p><b>No reports are waiting 🎉</b></p></div>'; return; }
    box().innerHTML = `<div class="note"><p><b>${waiting > 1 ? `${waiting} reports waiting` : '1 report waiting'}</b></p><p>${esc(r.reason)}: ${esc(r.about)} in ${esc(r.group)}<br><small class="kv">Reported by ${esc(r.from || 'someone who has left')}</small></p>
      ${r.text ? `<p class="ow-text">${esc(r.text)}</p>` : ''}<div id="ow-pic"></div>
      <button class="btn wide" data-ow="ok">Nothing wrong, leave it</button><button class="btn wide" data-ow="down">Take it down</button><button class="btn danger wide" data-ow="stop">Take it down and switch off groups for ${esc(r.about)}</button></div>`;
    if (/^data:(image\/jpeg|video\/(mp4|webm));base64,/.test(r.media)) { const el = document.createElement(r.media.startsWith('data:video') ? 'video' : 'img'); el.src = r.media; el.className = 'ow-media'; if (el.tagName === 'VIDEO') { el.controls = true; el.playsInline = true; } else el.alt = 'What was reported'; document.getElementById('ow-pic').append(el); }
    box().querySelectorAll('[data-ow]').forEach((x) => x.addEventListener('click', async () => {
      if (x.dataset.ow === 'stop' && x.dataset.sure !== '1') { x.dataset.sure = '1'; x.textContent = 'Tap again to switch off their groups'; return; }
      box().querySelectorAll('button').forEach((y) => { y.disabled = true; });
      try { await call('admin_decide', { report: r.id, what: x.dataset.ow }); toast(x.dataset.ow === 'ok' ? 'Left as it is' : 'Done'); await reports(); } catch (e) { fail(e); }
    }));
  }
  try {
    await reports(); const u = await call('admin_users'), el = document.getElementById('ow-ppl'); if (!el) return;
    const week = u.people.filter((x) => Date.now() - Date.parse(x.last) < 7 * 864e5).length;
    el.innerHTML = `<h2>People</h2><p class="kv">${u.people.length} people, ${week} active in the last 7 days, ${u.groups} groups</p>${u.space ? `<p class="kv">Free space used: photos ${Math.ceil(u.space.files / 1e7)}% of 1 GB, everything else ${Math.ceil(u.space.db / 5e6)}% of 500 MB</p>` : ''}${u.people.map((x) => `<div class="ow-p"><b>${esc(x.name)}</b><small class="kv">${esc(x.groups || 'No group')} · last here ${ago(x.last)} · ${x.week} active ${x.week === 1 ? 'day' : 'days'} this week${x.user ? ` · signs in as <b>${esc(x.user)}</b>` : x.signin ? '' : ' · no sign-in yet'}</small>${x.user ? `<button class="btn small" data-pin="${esc(x.user)}">Forgot PIN</button>` : ''}</div>`).join('')}`;
    el.querySelectorAll('[data-pin]').forEach((x) => x.addEventListener('click', async () => {
      const user = x.dataset.pin, row = x.parentElement; x.disabled = true;
      try {
        const c = (await call('admin_pin', { user })).code, code = c.slice(0, 4) + ' ' + c.slice(4), msg = `Your FitBurrow reset code is ${code}. Your sign-in name is ${user}. In FitBurrow tap Sign in, then "Forgot your PIN?", then "I have a code". It works once, for 24 hours. Don't share it with anyone.`;
        x.remove(); row.insertAdjacentHTML('beforeend', `<div class="note"><p>Reset code for <b>${esc(user)}</b></p><p class="ow-code">${code}</p><p class="kv">Only send it if you're sure it's really them. Whoever has this code can open their account. It works once, for 24 hours.</p><button class="btn primary small">${navigator.share ? 'Send the code' : 'Copy the message'}</button></div>`);
        row.querySelector('.note .btn').addEventListener('click', () => (navigator.share ? navigator.share({ text: msg }).catch(() => {}) : navigator.clipboard.writeText(msg).then(() => toast('Copied'), () => toast('Could not copy. Type the code instead'))));
      } catch (e) { x.disabled = false; toast(e.message); }
    }));
  } catch (e) { fail(e); }
}
