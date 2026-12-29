# FitBurrow in the cloud (test copy, NOT live)

The live app still uses the Google Sheet script. Nothing here is used by the app until `SYNC_URL` in `config.js` is changed, and that needs Tomy's OK.

- `functions/api/logic.js` is made from `backend/google-sheet-sync.gs`, so there is one set of rules. After any change to the .gs run `node tools/cloud/build.mjs`.
- `functions/api/core.js` gives those rules a real database: it reads only the rows a request needs, runs the rules, and saves what changed in one go. If two requests change the same row, the second starts again.
- `migrations/` has the tables (private: phones can only talk to the server) and the server's functions. New columns or tabs in the .gs also need a new migration in an existing database.
- Secrets are in Supabase's vault, never in this repository. When the real data moves, PEPPER and the PUSH keys have to come along, or PINs and notifications stop working.
- Tests: `tools/cloud/parity.test.mjs` runs the same people through both versions and compares every answer; `tools/cloud/push.test.mjs` checks the notifications.
