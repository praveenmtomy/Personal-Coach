// Coach settings for this copy of the app.
// SYNC_URL: the server that keeps backups and groups (supabase/README.md). Leave empty to keep everything on the phone only.
// Before v98 this was the Google Sheet script. That address passes everything on to this one, so older versions of the app keep working.
// The setting at the end runs the server in Sydney, next to the database: otherwise it runs near the person, and every step of a request crosses the ocean.
export const SYNC_URL = 'https://dqengrfthwaatfsvstpy.supabase.co/functions/v1/live?forceFunctionRegion=ap-southeast-2';
// LIVE: { url, key } of the live channel for chat. The key is meant to be public. null = check for new messages every few seconds, as the Google Sheet needs.
export const LIVE = { url: 'wss://dqengrfthwaatfsvstpy.supabase.co/realtime/v1/websocket', key: 'sb_publishable_o46PMTXCio2oa0Fx6dZBjg_LBzF25T9' };
// BACKUP_URL: a second address for the same server, used by itself when the first is blocked (see net.js). null = none.
export const BACKUP_URL = 'https://spontaneous-starlight-cbcef9.netlify.app/api';
// WATCH_LINK: the shared "FitBurrow Watch" iPhone Shortcut (an icloud.com/shortcuts link). Empty = only the person who looks after FitBurrow sees the new set-up; everyone else reads that it is being tested.
export const WATCH_LINK = '';
