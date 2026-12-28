# -*- coding: utf-8 -*-
# Booking ref pill: flush with the left edge of the card header
import sys, pathlib

p = pathlib.Path('src/ui/patient-card.tsx')
s = p.read_text(encoding='utf-8')
if 'const pillX = 0;' in s:
    print('already patched')
else:
    a = '    const pillX = 56;'
    if s.count(a) != 1:
        sys.exit('pill anchor count=%d' % s.count(a))
    s = s.replace(a, '    const pillX = 0;')
    b = 'const textLeft = refPillWidth ? 56 + refPillWidth + 28 : 64;'
    if s.count(b) != 1:
        sys.exit('textLeft anchor count=%d' % s.count(b))
    s = s.replace(b, 'const textLeft = refPillWidth ? refPillWidth + 28 : 64;')
    p.write_text(s, encoding='utf-8')
    print('patient-card.tsx patched')
