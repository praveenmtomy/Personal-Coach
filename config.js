// Coach settings for this copy of the app.
// SYNC_URL: the Google Apps Script web app URL that backs up data to the coach's Google Sheet.
// Leave empty to keep everything on the phone only.
export const SYNC_URL = 'https://script.google.com/macros/s/AKfycbxK1Mzr3pZFe_o-sBQNST1mlWrnXbKxU3fqHYrKH4Mr2oWgKKAB4VvQzAXu9gCgTHzPGg/exec';
// LIVE: { url, key } of the cloud version's live channel. null = check for new messages every few seconds, as the Google Sheet needs.
export const LIVE = null;
// BACKUP_URL: a second address for the same cloud server, used by itself when the first is blocked (see net.js). null = none.
export const BACKUP_URL = null;
