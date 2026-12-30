// Connect Apple Watch. A web app can't read a Watch itself, so an iPhone Shortcut called "FitBurrow Watch" (tools/watch/make.py) sends the day:
// it runs when a Watch workout ends, and from the buttons here. From here it gets the word "test", so it sends the steps but doesn't count a workout.
import { WATCH_LINK } from './config.js';
import * as sync from './sync.js';
import * as db from './db.js';
const RUN = 'shortcuts://run-shortcut?name=FitBurrow%20Watch&input=text&text=test';
const nice = (n) => Number(n || 0).toLocaleString();
const NO_STEPS = 'Connected, but your iPhone shared no steps. Open iPhone Settings, Privacy & Security, Health, Shortcuts, and turn on Steps. Then send it again.'; // "No Samples Found" in Shortcuts
let off = null;
export async function watchSheet({ sheet, esc, android, today, dayName, day0 }) {
  if (android) return sheet(`<div class="sheet-head"><h2>Watches on Android</h2><button class="btn small" data-close>Close</button></div>
    <p>FitBurrow can't read Samsung, Pixel, Garmin or other watches on Android yet.</p>
    <p>One tap does the same job. After a walk, run or game, tap it on <b>Home</b>. Your room lights up for your group, just like a friend's with an Apple Watch.</p>
    <button class="btn primary wide" data-close>Got it</button>`);
  const owner = sync.isOwner();
  if (!WATCH_LINK && !owner) return sheet(`<div class="sheet-head"><h2>Apple Watch</h2><button class="btn small" data-close>Close</button></div>
    <p><b>An easier way to connect is being tested.</b> It will show up here when it's ready.</p>
    <p>Until then, tap your walk, run or game on <b>Home</b>. One tap, and it counts for your streak and your groups.</p>
    <button class="btn primary wide" data-close>Got it</button>`);
  let asked = false, note = '';
  const code = sync.myId(), box = () => document.getElementById('wt');
  const steps = () => `<p>Train with your Watch as usual. FitBurrow marks the day for you, and your group sees it.</p>
    ${owner && !WATCH_LINK ? '<div class="note"><b>Only you see this.</b> Friends get it once the shared link is in the app.</div>' : ''}
    <ol class="wt-s">
      <li><b>Get the Shortcut</b><p>${WATCH_LINK ? 'Your code is copied for you. When your iPhone asks for it, hold your finger on the box and tap <b>Paste</b>.' : 'Copy your code, then add the FitBurrow Watch Shortcut and paste the code when it asks.'}</p>
        ${WATCH_LINK ? `<a class="btn primary wide" id="wt-get" href="${esc(WATCH_LINK)}" target="_blank" rel="noopener">Get the Shortcut</a><button class="linkish" id="wt-copy">Copy my code again</button>` : '<button class="btn primary wide" id="wt-copy">Copy my code</button>'}</li>
      <li><b>Send a test</b><p>Tap <b>Allow</b> each time your iPhone asks. If it asks how far back it may look, pick <b>Past 30 Days</b>. Then come back here.</p><a class="btn wide" id="wt-test" href="${RUN}">Send a test</a></li>
      <li><b>Switch it on</b>${WATCH_LINK ? '<p>In the Shortcuts app, open <b>FitBurrow Watch</b> and tap <b>Edit</b>, then <b>Automation</b>. Turn it on, with <b>Confirm Before Run</b> off. A shared Shortcut always arrives switched off.</p>' : '<p>In the Shortcuts app, open <b>FitBurrow Watch</b> and tap <b>Edit</b>, then <b>Automation</b>. Pick <b>Workout</b> ("When I start a workout"), change it to when a workout <b>ends</b>, and turn <b>Confirm Before Run</b> off.</p>'}
        <p>So it also works while your iPhone is locked: tap the <b>ⓘ</b> button, then <b>Privacy</b>, and turn on <b>Allow Running When Locked</b>.</p>
        <details><summary>No Automation there? Your iPhone is on iOS 26 or older</summary><ol class="steps-ol"><li>In Shortcuts, tap <b>Automation</b>, then <b>+</b>.</li><li>Pick <b>Apple Watch Workout</b>.</li><li>Tick <b>Ends</b>. Leave the type on any workout.</li><li>Pick <b>Run Immediately</b>, then <b>Next</b>.</li><li>Pick <b>FitBurrow Watch</b>.</li></ol></details></li>
    </ol>`;
  const works = (h) => { const now = h.date === today(), at = h.updated ? new Date(h.updated).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
    return `<div class="note wt-ok"><b class="wt-t">${now ? 'It works' : 'Connected'}</b><p class="kv">Last sent ${esc(dayName(h.date, today()).toLowerCase())}${at ? ' at ' + esc(at) : ''}</p>
      <div class="wt-n"><span><b>${nice(h.steps)}</b>steps</span><span><b>${h.workouts > 0 ? 'Yes' : 'Not yet'}</b>Watch workout</span></div></div>
      <a class="btn wide" id="wt-test" href="${RUN}">Send my numbers now</a>
      <p class="kv">After a Watch workout this happens by itself. On other days, tap here before bed if you're in a steps challenge.</p>`; };
  const draw = async () => {
    if (!box()) return; const days = (await db.get('kv', 'health').catch(() => null))?.days || [];
    const h = days.filter((d) => d.date >= day0(14) && (d.steps > 0 || d.workouts > 0)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (!box()) return;
    box().innerHTML = `${note ? `<p class="note" role="status">${esc(note)}</p>` : ''}${h ? `${works(h)}<details class="wt-d"><summary class="btn wide">Set it up again</summary>${steps()}</details>` : steps()}
      <p class="kv"><b>What FitBurrow keeps:</b> your steps, and that you finished a workout. Never your heart rate, weight or route. To stop, delete <b>FitBurrow Watch</b> in the Shortcuts app.</p>`;
    document.getElementById('wt-get')?.addEventListener('click', copy); document.getElementById('wt-copy')?.addEventListener('click', copy);
    document.getElementById('wt-test').addEventListener('click', () => { asked = true; });
  };
  const copy = async (e) => { const b = e.currentTarget, c = document.getElementById('wt-copy'); try { await navigator.clipboard.writeText(code); if (c) c.textContent = 'Code copied ✓'; } catch { if (b === c) c.textContent = code; } }; // no clipboard: show the code itself
  const look = async () => {
    if (document.hidden || !box()) return; const sent = asked; asked = false;
    for (let i = 0; i < (sent ? 4 : 1); i++) { // the Shortcut may still be sending when the person comes back
      if (i) await new Promise((r) => setTimeout(r, 2000));
      try { const d = (await sync.health()).find((x) => x.date === today()); note = !sent || (d && d.steps > 0 && Date.now() - d.updated < 5 * 60e3) ? '' : d && Date.now() - d.updated < 5 * 60e3 ? NO_STEPS : 'Nothing has arrived yet. Check that the code is pasted and that you tapped Allow, then send it again.'; } catch { note = sent ? 'No connection just now. Try again in a moment.' : ''; }
      if (!note) break;
    }
    await draw();
  };
  sheet('<div class="sheet-head"><h2>Apple Watch</h2><button class="btn small" data-close>Close</button></div><div id="wt"></div>');
  off?.(); document.addEventListener('visibilitychange', look); off = () => document.removeEventListener('visibilitychange', look);
  await draw(); await look();
}
