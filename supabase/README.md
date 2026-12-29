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

## Test version of the app
`node tools/cloud/build-test.mjs <empty folder>` makes a copy of the app that uses this database and is marked TEST everywhere. Host it at an address of its own, never under the live app's address: data on a phone belongs to the address. Made-up people only.
