# -*- coding: utf-8 -*-
# Tablet/desktop: the page fills the screen width; same look, same element sizes
import sys, pathlib

p = pathlib.Path('src/styles.css')
s = p.read_text(encoding='utf-8')
old = "  .app { max-width: 100%; }\n  .hdr { padding: 18px 32px 24px; }\n  .screen { padding: 0 32px 36px; max-width: 1360px; margin: 0 auto; }"
new = "  .app { max-width: 100%; width: calc(100% / var(--ui-scale)); }\n  .hdr { padding: 18px 32px 24px; }\n  .screen { padding: 0 32px 36px; max-width: none; margin: 0; }"
if new in s:
    print('already patched')
    sys.exit(0)
if s.count(old) != 1:
    sys.exit('anchor count=%d' % s.count(old))
p.write_text(s.replace(old, new), encoding='utf-8')
print('width patched')
