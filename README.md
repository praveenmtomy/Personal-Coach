# Fitkin

A simple personal-trainer web app for the phone. Install it to the home screen and it works like an app.

- **Today**: the session for the day, animated demos and cues for every exercise, and set logging (kg and reps).
- **Record a set**: films the set inside the app with the phone camera, draws a live skeleton, counts reps, and gives a quick form read (tempo, depth, torso lean, slowdown). Pose tracking runs on the phone with MediaPipe; nothing is uploaded.
- **Progress**: morning weight and weekly waist, 7-day average, % lost toward 10% and 15% goals, weekly table.
- **Videos**: every recorded set with its summary, and a Share button to send the clip for a full form check.

All data (logs, sessions, videos) is stored only on the device, in the browser (IndexedDB). Settings has backup and restore.

## Run locally
Any static server works, e.g. `python3 -m http.server`, then open http://localhost:8000. The camera needs HTTPS or localhost.

## Change the program
Edit `plan.js`: exercises, cues, rep-counting settings, and the weekly schedule. Demos are SVGs in `demos/<exercise-id>.svg`.
To release: `python3 tools/release.py <next number>` (bumps the version and refreshes the offline file list), then push.

## Third-party
`vendor/mediapipe/` holds MediaPipe Tasks Vision 1.2.3 and the Pose Landmarker lite model, Apache-2.0, © Google.

New versions: the open app looks for one when it comes back to the front and every 20 minutes (`update.js`), then shows "New version ready". It waits during a workout, a rest timer, typing or an open sheet.

Workout reminders: `remind.js` in the app, "Workout reminders" in the Google script. Test with `node tools/remind.test.mjs`.

## Coach backup to Google Sheets (optional)
1. Create a Google Sheet, open Extensions → Apps Script, paste `backend/google-sheet-sync.gs`, save.
2. Deploy → New deployment → type Web app, Execute as Me, Who has access Anyone. Copy the URL.
3. Put the URL in `config.js` as `SYNC_URL` and release. Each person must tick the backup box (Settings, or when saving a sign-in) before anything is sent; videos never leave the phone.

## Apple Watch
`watch.js` is the set-up screen, `tools/watch/make.py` makes the iPhone Shortcut "FitBurrow Watch" (it has to be signed on a Mac). The Shortcut sends `{ type: 'watch', code, date, workout | steps | minutes }`, which `supabase/functions/api/core.js` turns into the day's `health` record. A day's numbers only ever grow. While `WATCH_LINK` in `config.js` is empty, only the owner sees the new set-up. Test: `node tools/watch.test.mjs`.
