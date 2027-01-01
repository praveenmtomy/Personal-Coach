#!/usr/bin/env python3
"""Keep a Day and a Night copy of every demo: demos/<id>.svg and demos/dark/<id>.svg.
A demo arrives with its night colours in a prefers-color-scheme block. Phones follow their own setting there, not the
app's Day / Night choice, and the figure then nearly disappears. So the block is taken out and the app picks the file.
release.py runs this; safe to run again."""
import os, re
DEMOS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'demos')
BLOCK = re.compile(r'@media\s*\(prefers-color-scheme:\s*dark\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}\n?')

def split():
    os.makedirs(os.path.join(DEMOS, 'dark'), exist_ok=True); n = 0
    for f in sorted(os.listdir(DEMOS)):
        if not f.endswith('.svg'): continue
        p = os.path.join(DEMOS, f); s = open(p, encoding='utf-8').read(); night = os.path.join(DEMOS, 'dark', f)
        if BLOCK.search(s):
            open(night, 'w', encoding='utf-8').write(BLOCK.sub(lambda m: m[1].strip() + '\n', s))
            open(p, 'w', encoding='utf-8').write(BLOCK.sub('', s)); n += 1
        elif not os.path.exists(night): raise SystemExit(f'{f} has no night colours')
    return n

if __name__ == '__main__': print(split(), 'demos split')
