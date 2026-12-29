/* Copies the FitBurrow Sheet to the cloud database. NOT to be run before Tomy has said yes to copying real data.
   Lives in its own file in the Apps Script project, next to the main script, which it doesn't change. It only reads the Sheet.
   The data goes straight from Google to the database. KEY works for one hour. */
const CLOUD_URL = 'PASTE_URL', CLOUD_KEY = 'PASTE_KEY';
function copyToCloud() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone(), props = PropertiesService.getScriptProperties();
  const send = (o) => { const r = UrlFetchApp.fetch(CLOUD_URL + '/import', { method: 'post', contentType: 'application/json', headers: { 'x-import': CLOUD_KEY }, payload: JSON.stringify(o), muteHttpExceptions: true }), j = JSON.parse(r.getContentText()); if (!j.ok) throw new Error(j.error || 'The copy stopped'); return j.counts; };
  const times = ['updated', 'asked', 'added'], numbers = ['steps', 'exercise_min', 'at', 'off', 'fails', 'locked_until'];
  const lock = LockService.getScriptLock(); lock.waitLock(30000); // nothing changes halfway through
  try {
    send({ start: true }); const want = {};
    Object.keys(TABS).forEach((t) => {
      const sh = ss.getSheetByName(t); if (!sh || sh.getLastRow() < 2) return;
      const v = sh.getDataRange().getValues(), h = v.shift().map(String), ids = {};
      const rows = v.map((r) => { const o = {}; TABS[t].forEach((c) => { const i = h.indexOf(c), x = i < 0 ? '' : r[i];
        const time = times.indexOf(c) >= 0, num = numbers.indexOf(c) >= 0 || (t === 'health' && c === 'workouts');
        o[c] = time ? (x instanceof Date ? x.toISOString() : null) : num ? (x === '' || isNaN(Number(x)) ? null : Number(x)) : x instanceof Date ? Utilities.formatDate(x, tz, c === 'sent' || c === 'consent_at' ? "yyyy-MM-dd'T'HH:mm:ssXXX" : 'yyyy-MM-dd') : String(x).replace(/^'/, ''); }); return o; })
        .filter((o) => o.id && !ids[o.id] && (ids[o.id] = true));
      want[t] = rows.length; for (let i = 0; i < rows.length; i += 200) send({ table: t, rows: rows.slice(i, i + 200) });
    });
    const b = ss.getSheetByName('blobs'), keys = {};
    if (b && b.getLastRow() > 1) b.getDataRange().getValues().slice(1).filter((r) => r[0]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1])).forEach((r) => { keys[r[0]] = true; send({ blob: { key: String(r[0]), text: String(r[2]).replace(/^'/, '') } }); });
    want.blobs = Object.keys(keys).length;
    send({ secrets: { PEPPER: props.getProperty('PEPPER') || '', PUSH_PUBLIC: props.getProperty('PUSH_PUBLIC') || '', PUSH_PRIVATE: props.getProperty('PUSH_PRIVATE') || '' } });
    const got = send({ finish: true }), wrong = Object.keys(want).filter((t) => want[t] !== got[t]);
    console.log(wrong.length ? 'NOT THE SAME: ' + wrong.map((t) => t + ' ' + want[t] + ' / ' + got[t]).join(', ') : 'Everything is across: ' + Object.keys(want).map((t) => t + ' ' + want[t]).join(', '));
  } finally { lock.releaseLock(); }
}
