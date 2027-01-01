#!/usr/bin/env python3
"""Bump the app version and refresh the offline file list in sw.js.
Usage: python3 tools/release.py 5"""
import hashlib, os, re, sys
import demos
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v = sys.argv[1]
demos.split()
skip = {'.git', 'supabase', 'tools', 'README.md', '.nojekyll', 'sw.js'}
files = []
for d, dirs, fs in os.walk(root):
    dirs[:] = [x for x in dirs if x not in skip]
    for f in fs:
        rel = os.path.relpath(os.path.join(d, f), root)
        if rel.split(os.sep)[0] in skip or f.endswith('.map'): continue
        files.append(rel.replace(os.sep, '/'))
files.sort()
p = os.path.join(root, 'sw.js'); s = open(p).read()
s = re.sub(r"const VERSION = '[^']*';", f"const VERSION = 'pc-{v}';", s)
s = re.sub(r"const FILES = \[[^\]]*\];", "const FILES = " + repr(['./'] + files).replace("'", "'") + ";", s)
h = hashlib.sha256()
for f in files:
    if f.startswith('vendor/'): h.update(f.encode() + open(os.path.join(root, f), 'rb').read())
s = re.sub(r"const VENDOR = '[^']*';", f"const VENDOR = 'vendor-{h.hexdigest()[:8]}';", s)
open(p, 'w').write(s)
for f, pat, rep in [('app.js', r"APP_VERSION = '[^']*'", f"APP_VERSION = '{v}'"), ('index.html', r'\?v=\d+', f'?v={v}')]:
    fp = os.path.join(root, f); t = open(fp).read(); open(fp, 'w').write(re.sub(pat, rep, t))
print(len(files), 'files, version', v)
