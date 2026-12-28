// Voice to text for chat and notes.
// Where the browser's own speech recognition is dependable (Chrome and Samsung Internet on Android, Chrome and Edge on computers)
// the mic button listens in the app. On iPhone it is not dependable in Home Screen apps (WebKit bug 321436), so there the button
// opens the text box and points to the microphone on the iPhone keyboard. The app itself never records or keeps the sound.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/i.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const native = () => !!window.Capacitor?.isNativePlatform?.();
const Rec = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const phone = () => IOS || /Android/i.test(UA);
// 'talk' = listens in the app, 'keyboard' = use the keyboard's own microphone, '' = nothing to offer
export const mode = () => (!IOS && !native() && !/Firefox/i.test(UA) && Rec() ? 'talk' : phone() ? 'keyboard' : '');

const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';
// send = after checking the words they can be sent straight away; otherwise they go into the text box
export const micBtn = (send) => (mode() ? `<button type="button" class="mic" data-mic="${send ? 'send' : 'note'}" aria-label="Talk instead of typing">${ICON}</button>` : '');

let live = null;
export function stop() { if (!live) return; const l = live; live = null; clearTimeout(l.t); try { l.rec?.abort(); } catch { /* already ended */ } l.panel.remove(); l.host.classList.remove('talking'); }
const agreed = () => { try { return localStorage.getItem('voiceOk') === '1'; } catch { return false; } };
const setText = (input, text) => { input.value = text.slice(0, input.maxLength > 0 ? input.maxLength : undefined); input.dispatchEvent(new Event('input', { bubbles: true })); };

function open(btn) {
  stop();
  const host = btn.closest('form.cm-f, .tnote-own'), input = host.querySelector('input:not([type=file]), textarea'), send = btn.dataset.mic === 'send';
  if (mode() === 'keyboard') {
    host.parentElement.querySelector('.mic-tip')?.remove();
    const tip = document.createElement('p'); tip.className = 'mic-tip'; tip.setAttribute('role', 'status');
    tip.textContent = IOS ? 'Tap the microphone at the bottom of your keyboard, then talk.' : 'Tap the microphone on your keyboard, then talk.';
    host.before(tip); input.addEventListener('blur', () => setTimeout(() => tip.remove(), 300), { once: true });
    input.focus(); return;
  }
  const panel = document.createElement('div'); panel.className = 'talk'; host.after(panel); host.classList.add('talking');
  live = { panel, host, input, send, rec: null, t: 0 };
  if (agreed()) listen(); else ask();
  panel.scrollIntoView({ block: 'nearest' });
}
const btns = (list) => `<div class="talk-b">${list.map(([k, l, c = '']) => `<button type="button" class="btn ${c}" data-talk="${k}">${esc(l)}</button>`).join('')}</div>`;
function ask() {
  live.panel.innerHTML = `<b>Talk instead of typing</b><p>Your browser turns your voice into words. To do that it may send the sound to its maker, such as Google for Chrome. FitBurrow never records or keeps it. You check the words before anything is sent.</p>${btns([['no', 'Not now'], ['ok', 'OK, let me talk', 'primary']])}`;
}
function fail(msg) { if (!live) return; clearTimeout(live.t); live.panel.innerHTML = `<b role="alert">${esc(msg)}</b>${btns([['type', 'Type it'], ['again', 'Try again', 'primary']])}`; }
const WHY = { 'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings.', 'service-not-allowed': 'Voice isn\'t available in this browser.', 'audio-capture': 'No microphone was found.', network: 'Voice needs the internet. Check your connection.', 'no-speech': 'I didn\'t hear anything.', 'language-not-supported': 'Voice doesn\'t support your language here.' };
function listen() {
  const l = live; clearTimeout(l.t); try { l.rec?.abort(); } catch { /* none */ }
  if (!navigator.onLine) return fail(WHY.network);
  const rec = l.rec = new (Rec())(); let text = '', heard = false, over = false;
  rec.lang = navigator.language || 'en-AU'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  l.panel.innerHTML = `<b role="status">Getting ready…</b><p class="talk-t" aria-live="polite"></p>${btns([['done', 'I\'m done talking', 'primary']])}`;
  const mine = () => live === l && l.rec === rec;
  const finish = () => { if (over || !mine()) return; over = true; clearTimeout(l.t); if (text.trim()) review(text.trim()); else fail(WHY['no-speech']); };
  l.finish = () => { try { rec.stop(); } catch { /* none */ } clearTimeout(l.t); l.t = setTimeout(finish, 1500); };
  rec.onaudiostart = rec.onstart = () => { if (!mine() || over) return; heard = true; l.panel.querySelector('b').textContent = 'Listening. Just talk.'; };
  rec.onresult = (e) => { if (!mine() || over) return; heard = true; text = [...e.results].map((r) => r[0].transcript).join(' ').replace(/\s+/g, ' '); l.panel.querySelector('.talk-t').textContent = text; };
  rec.onerror = (e) => { if (!mine() || over) return; if (text.trim() || e.error === 'aborted') return finish(); over = true; fail(WHY[e.error] || 'Voice didn\'t work this time.'); };
  rec.onend = finish;
  // some browsers accept start() and then never answer (long enough to answer the permission question)
  l.t = setTimeout(() => { if (mine() && !heard && !over) { over = true; try { rec.abort(); } catch { /* none */ } fail('Voice isn\'t answering on this phone.'); } }, 20000);
  try { rec.start(); } catch { over = true; fail('Voice didn\'t start.'); }
}
function review(text) {
  const { input, send } = live, had = input.value.trim(), all = [had, text[0].toUpperCase() + text.slice(1)].filter(Boolean).join(' ');
  if (!send) { stop(); setText(input, all); input.dispatchEvent(new Event('change', { bubbles: true })); return; }
  live.text = all;
  live.panel.innerHTML = `<b>You said</b><p class="talk-t">${esc(all)}</p>${btns([['again', 'Try again'], ['type', 'Fix a word'], ['send', 'Send', 'primary']])}`;
}
document.addEventListener('click', (e) => {
  const m = e.target.closest?.('[data-mic]'); if (m) return open(m);
  const b = e.target.closest?.('[data-talk]'); if (!b || !live) return;
  const k = b.dataset.talk, { input, host, text } = live;
  if (k === 'ok') { try { localStorage.setItem('voiceOk', '1'); } catch { /* asks again next time */ } listen(); }
  else if (k === 'no') stop();
  else if (k === 'done') { b.disabled = true; live.finish(); }
  else if (k === 'again') listen();
  else if (k === 'type') { stop(); if (text) setText(input, text); input.focus(); }
  else if (k === 'send') { stop(); setText(input, text); host.requestSubmit(); }
});
// leaving the app stops listening
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
