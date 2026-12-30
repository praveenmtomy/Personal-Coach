# FitBurrow in the cloud

## The switch, in this order
1. The backup route: `tools/cloud/route/` as a zip on the Netlify project (it also ends the test version). `/api` there must answer `fitburrow`.
2. `import_key` (32+ characters) and `import_until` (milliseconds) in `fb.props`. Tomy pastes the .gs with that key as `MOVE_KEY` (never in this repository) and deploys a new version.
3. Tomy: Sheet menu Fitkin > Move to the new database. It keeps records aside meanwhile, copies, counts both sides, and passes every request on from then on. If anything is wrong, nothing changes.
4. Merge v98 or later: the app then talks to the function `live` directly. (`api` was the test's address and refuses everyone once real data is in.)

Going back: first release the app with the Google address in `config.js`, give phones a day or two to update, then menu Fitkin > Move back to this Sheet. Nothing is lost that way. If Supabase itself is gone, the menu offers last night's copy. Test of all of this: `tools/cloud/move.test.mjs`.

- `functions/api/logic.js` is made from `backend/google-sheet-sync.gs`, so there is one set of rules. After any change to the .gs run `node tools/cloud/build.mjs`.
- `functions/api/core.js` gives those rules a real database: it reads only the rows a request needs, runs the rules, and saves what changed in one go. If two requests change the same row, the second starts again.
- `migrations/` has the tables (private: phones can only talk to the server) and the server's functions. New columns or tabs in the .gs also need a new migration in an existing database.
- Secrets are in Supabase's vault, never in this repository. When the real data moves, PEPPER and the PUSH keys have to come along, or PINs and notifications stop working.
- Tests: `tools/cloud/parity.test.mjs` runs the same people through both versions and compares every answer; `tools/cloud/push.test.mjs` checks the notifications.
- The owner's page (reports and people) opens from Settings for the phone ids in `fb.props` key `admins`, and asks the server to check their PIN each time.
- Limits against misuse (per address and in total, per day): `functions/api/limits.js` and `fb_ops.hits`.
- After a merge that changes `functions/`, deploy the functions `live` and `api` again at the new commit.

## Free and Pro (built, switched off)
All of it does nothing until `fb.props` has `PRO_MODE` = `on`: no limits, no Pro screens, no payments.
- People per group and prices: the one line `const PRO` in `backend/google-sheet-sync.gs` (then `node tools/cloud/build.mjs`). Stripe needs no products or prices set up; it is told the price each time. People who already pay keep the price they started with.
- Free: 5 people in the first group someone starts, 2 in the second (themselves included). Joining is always free. With Pro: as many groups as they want. Pro belongs to the person who starts a group. Groups made while it was off have no new limit, but do count as one of the two free ones. When Pro ends nobody is taken out.
- `functions/api/pay.js` talks to Stripe. In the vault: `fb_STRIPE_KEY` (a test key, `sk_test_` or `rk_test_`) and `fb_STRIPE_HOOK` (the signing secret of a webhook to `<function address>/stripe` with `checkout.session.completed` and `customer.subscription.*`). A key for real money is refused until `fb_PAY_LIVE` is `1`. Never use the Stripe account of another business.
- Order for a release: migration `20261231000012_pro.sql` first, then the functions, then the app. The Sheet's own script has to be pasted again before Pro is switched on, or the nightly copy in the Sheet leaves out who has Pro.
- Try it on the separate project "FitBurrow TEST" (`tools/cloud/build-test.mjs` makes the app for it), not on the real one: `PRO_MODE` is for everyone at once. There, `fb_APP_URL` in the vault is the test page's address, so Stripe sends people back to it and not to the real app.
- Tests: `tools/cloud/pro.test.mjs` (rules and payments), `tools/cloud/pro-flow.test.mjs` (the app), both with a pretend Stripe (`fake-stripe.mjs`).

## Second address
`net.js` in the app uses `BACKUP_URL` by itself when the first address is dead and the second one answers, and goes back later. It never repeats a request while the first address still answers. In the test version Netlify passes `/api` on to the same server (`_redirects`). Live chat has no second address: the app then asks every few seconds.

## Nightly copies
- `functions/api/backup.js`, started by the `fb-backup` cron job at 18:40 UTC. Tables go to the private storage bucket `backups` under the day, each photo once under `blobs/`. Every copy is read back before it counts (`fb_ops.backups`). 14 nights are kept, 5 when the bucket passes 700 MB.
- Putting one back: set `import_key` and `import_until` in `fb.props` as for copying the Sheet, then POST `/restore?day=YYYY-MM-DD` with the key in the `x-import` header. It checks the copy first and also copies what is there now (`kept` in the answer), so it can be undone. Nobody should be using the app meanwhile.
- A second copy goes to the Google Sheet every night (`cloudCopy` in the .gs, through `/export`). The keys needed to read PINs and send notifications stay in that script's properties.
- Test: `tools/cloud/backup.test.mjs`.

## Test version of the app
`node tools/cloud/build-test.mjs <empty folder>` makes a copy of the app that uses this database and is marked TEST everywhere. Host it at an address of its own, never under the live app's address: data on a phone belongs to the address. Made-up people only.
