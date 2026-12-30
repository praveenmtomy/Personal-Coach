// Makes the test version of the app: same code, pointed at the cloud test database, and marked TEST everywhere.
// node tools/cloud/build-test.mjs <empty folder>      Host the folder at an address of its own. NEVER under praveenmtomy.github.io: the live app's data on the phone belongs to that address.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module';
const root = new URL('../../', import.meta.url).pathname, out = path.resolve(process.argv[2] || ''), HOST = 'dqengrfthwaatfsvstpy.supabase.co', KEY = 'sb_publishable_o46PMTXCio2oa0Fx6dZBjg_LBzF25T9'; // both are public by design
if (!process.argv[2] || (fs.existsSync(out) && fs.readdirSync(out).length)) throw new Error('Give an empty folder');
// vendor/ (the camera check, one file of 14 MB) is left out: simple hosts can choke on files over 10 MB
const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).trim().split('\n').filter((f) => !/^(native|tools|supabase|backend|vendor|\.github)\/|^\.|^README/.test(f));
for (const f of files) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.copyFileSync(path.join(root, f), path.join(out, f)); }
const edit = (f, ...subs) => { const p = path.join(out, f); let t = fs.readFileSync(p, 'utf8'); for (const [a, b] of subs) { if (t.split(a).length < 2) throw new Error(`${f}: "${a}" not found`); t = t.replaceAll(a, b); } fs.writeFileSync(p, t); };
fs.writeFileSync(path.join(out, 'config.js'), `// TEST VERSION. Made by tools/cloud/build-test.mjs\nexport const SYNC_URL = 'https://${HOST}/functions/v1/api';\nexport const LIVE = { url: 'wss://${HOST}/realtime/v1/websocket', key: '${KEY}' };\nexport const BACKUP_URL = location.origin + '/api';\n`);
// the second address, for where supabase.co is blocked: Netlify passes /api on to the same server
fs.writeFileSync(path.join(out, '_redirects'), `/api https://${HOST}/functions/v1/api 200!\n`);
// a different name for what is kept on the phone too, in case it is ever hosted next to the live app
const dbName = fs.readFileSync(path.join(root, 'db.js'), 'utf8').match(/DB = '([^']+)'/)[1]; edit('db.js', [`DB = '${dbName}'`, `DB = '${dbName}-test'`]);
const list = [...files].filter((f) => f !== 'sw.js').sort();
edit('sw.js', [`indexedDB.open('${dbName}')`, `indexedDB.open('${dbName}-test')`]); edit('sw.js', ['if (u.origin !== location.origin) return;', "if (u.origin !== location.origin || u.pathname === '/api') return; // never keep the server's answers"]); { const p = path.join(out, 'sw.js'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/const FILES = \[[^\]]*\];/, `const FILES = ${JSON.stringify(['./', ...list])};`)); }
edit('app.js', ['async function renameNote() {\n', "async function renameNote() {\n  return ''; // test version: never ask anyone to remove their app\n"], ['praveenmtomy.github.io/Personal-Coach', 'this page']);
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
edit('manifest.webmanifest', ['"name": "FitBurrow"', '"name": "FitBurrow TEST"'], ['"short_name": "FitBurrow"', '"short_name": "Burrow TEST"']);
edit('index.html', ['<title>FitBurrow</title>', '<title>FitBurrow TEST</title>\n<meta name="robots" content="noindex, nofollow">'], ['content="FitBurrow"', 'content="Burrow TEST"'], ['<h1 id="title">', '<b class="test-tag">TEST</b><h1 id="title">'],
  ['<main id="view"', '<p class="test-note">Test version. Please use a made-up name and made-up answers. Your real FitBurrow is not affected.</p>\n<main id="view"']);
fs.appendFileSync(path.join(out, 'styles.css'), '\n.test-tag{background:#b3261e;color:#fff;border-radius:6px;padding:2px 7px;font-size:13px;letter-spacing:.04em;margin-right:8px;flex:none}.test-note{background:#b3261e;color:#fff;margin:0;padding:8px 16px;font-size:14px;line-height:1.35;text-align:center}\n');
const { chromium } = createRequire('/')('playwright'), b = await chromium.launch(); // a red TEST band on every icon
for (const f of list.filter((x) => /^icons\/.*\.png$/.test(x))) {
  const p = path.join(out, f), buf = fs.readFileSync(p), w = buf.readUInt32BE(16), pg = await b.newPage({ viewport: { width: w, height: w } }), low = f.includes('maskable') ? 20 : 0;
  await pg.setContent(`<body style="margin:0;background:none"><img src="data:image/png;base64,${buf.toString('base64')}" style="width:${w}px;display:block"><div style="position:absolute;left:0;right:0;bottom:${low}%;height:30%;background:#b3261e;color:#fff;font:900 ${w * .24}px/${w * .3}px Arial;text-align:center">TEST</div>`);
  await pg.screenshot({ path: p, omitBackground: true }); await pg.close();
}
await b.close(); console.log(files.length, 'files in', out);
