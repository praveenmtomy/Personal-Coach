# FitBurrow in the cloud (test copy, NOT live)

The live app still uses the Google Sheet script. Nothing here is used by the app until `SYNC_URL` in `config.js` is changed, and that needs Tomy's OK.

- `functions/api/logic.js` is made from `backend/google-sheet-sync.gs`, so there is one set of rules. After any change to the .gs run `node tools/cloud/build.mjs`.
- `functions/api/core.js` gives those rules a real database: it reads only the rows a request needs, runs the rules, and saves what changed in one go. If two requests change the same row, the second starts again.
- `migrations/` has the tables (private: phones can only talk to the server) and the server's functions. New columns or tabs in the .gs also need a new migration in an existing database.
- Secrets are in Supabase's vault, never in this repository. When the real data moves, PEPPER and the PUSH keys have to come along, or PINs and notifications stop working.
- Tests: `tools/cloud/parity.test.mjs` runs the same people through both versions and compares every answer; `tools/cloud/push.test.mjs` checks the notifications.
- The owner's page (reports and people) opens from Settings for the phone ids in `fb.props` key `admins`, and asks the server to check their PIN each time.
- Copying the Sheet: `tools/cloud/copy-to-cloud.gs`, run by Tomy, only after Tomy's yes. It works for an hour after `import_key` (32+ characters) and `import_until` (milliseconds) are put in `fb.props`, and it empties the database first.
- `config.js` on the live app keeps `LIVE = null` and the Google address.

## Second address
`net.js` in the app uses `BACKUP_URL` by itself when the first address is dead and the second one answers, and goes back later. It never repeats a request while the first address still answers. In the test version Netlify passes `/api` on to the same server (`_redirects`). Live chat has no second address: the app then asks every few seconds.

## Nightly copies
- `functions/api/backup.js`, started by the `fb-backup` cron job at 18:40 UTC. Tables go to the private storage bucket `backups` under the day, each photo once under `blobs/`. Every copy is read back before it counts (`fb_ops.backups`). 14 nights are kept, 5 when the bucket passes 700 MB.
- Putting one back: set `import_key` and `import_until` in `fb.props` as for copying the Sheet, then POST `/restore?day=YYYY-MM-DD` with the key in the `x-import` header. It checks the copy first and also copies what is there now (`kept` in the answer), so it can be undone. Nobody should be using the app meanwhile.
- The copies are in the same Supabase project, and the keys in the vault are not in them. Before going live, a second copy outside Supabase is needed.
- Test: `tools/cloud/backup.test.mjs`.

## Test version of the app
`node tools/cloud/build-test.mjs <empty folder>` makes a copy of the app that uses this database and is marked TEST everywhere. Host it at an address of its own, never under the live app's address: data on a phone belongs to the address. Made-up people only.
