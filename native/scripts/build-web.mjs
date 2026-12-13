#!/usr/bin/env node
// Copies the Fitkin web app (the folder above native/) into native/www for the iOS and Android apps.
// The website stays the one source of the screens: run this before every native build and the apps
// get every new feature. Nothing in the website's own files is changed.
//
// A few small changes are made to the copy only (PATCHES below). Each must match exactly once:
// if the website code moves on and a patch no longer fits, this script stops with a clear message
// instead of quietly building a broken app.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const native = join(here, '..');
const root = join(native, '..');
const www = join(native, 'www');

// The public website, used for invite links (the app itself runs from files on the phone)
const WEB_URL = 'https://praveenmtomy.github.io/Personal-Coach/';
// Website files the apps don't need
const SKIP = new Set(['.git', '.github', 'native', 'tools', 'backend', 'README.md', '.nojekyll', '.gitignore']);

const PATCHES = [
  // invite links must point at the website, not at the app's own internal address
  ['sync.js', "location.origin + location.pathname + '?join='", `'${WEB_URL}?join='`],
  // native helpers: shim.js runs before anything else, bridge.js after the app has started
  ['index.html', '<meta charset="utf-8">', '<meta charset="utf-8">\n<script src="native/shim.js"></script>'],
  ['index.html', '</body>', '<script type="module" src="native/bridge.js"></script>\n</body>'],
];

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });
for (const name of readdirSync(root)) {
  if (SKIP.has(name)) continue;
  cpSync(join(root, name), join(www, name), { recursive: true });
}
for (const [file, from, to] of PATCHES) {
  const p = join(www, file), s = readFileSync(p, 'utf8'), n = s.split(from).length - 1;
  if (n !== 1) {
    console.error(`\nbuild-web: the web app changed and a native patch no longer fits.\n  file: ${file}\n  looking for: ${from}\n  found ${n} times (needs exactly 1).\nUpdate PATCHES in native/scripts/build-web.mjs.\n`);
    process.exit(1);
  }
  writeFileSync(p, s.replace(from, to));
}
cpSync(join(native, 'web'), join(www, 'native'), { recursive: true });
// Health Connect shows this when someone taps "Privacy policy" in its permission screen
cpSync(join(native, 'store/privacy.html'), join(www, 'privacypolicy.html'));

// Push notifications switch on per platform only once the Firebase file for it has been added
const push = {
  android: existsSync(join(native, 'android/app/google-services.json')),
  ios: existsSync(join(native, 'ios/App/App/GoogleService-Info.plist')),
};
const version = (readFileSync(join(root, 'app.js'), 'utf8').match(/APP_VERSION = '([^']*)'/) || [])[1] || '?';
writeFileSync(join(www, 'native/config.js'), `// Written by native/scripts/build-web.mjs\nexport default ${JSON.stringify({ push, webUrl: WEB_URL, webVersion: version }, null, 2)};\n`);
console.log(`build-web: copied web app v${version} into native/www (push: android ${push.android ? 'on' : 'off'}, ios ${push.ios ? 'on' : 'off'})`);
