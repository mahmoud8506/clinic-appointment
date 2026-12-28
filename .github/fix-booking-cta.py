# -*- coding: utf-8 -*-
# Booking summary bar + confirm button: sticky on wide screens, with room under the button
import sys, pathlib

root = pathlib.Path('.')
p = root / 'src/pages/booking.tsx'
s = p.read_text(encoding='utf-8')
if 'booking-cta' in s:
    print('booking.tsx already patched')
else:
    old = '''        <Card className="tight" style={{ marginTop: 12 }}>
          <div className="row" style={{ textAlign: 'center' }}>'''
    new = '''        <div className="booking-cta">
        <Card className="tight" style={{ marginTop: 12 }}>
          <div className="row" style={{ textAlign: 'center' }}>'''
    if s.count(old) != 1:
        sys.exit('anchor1 count=%d' % s.count(old))
    s = s.replace(old, new)
    marker = '\u0627\u0644\u062d\u062c\u0632 \u064a\u0627\u062e\u062f \u0631\u0642\u0645 \u062f\u0648\u0631'
    i = s.find(marker)
    if i < 0:
        sys.exit('anchor2 not found')
    j = s.find('</div>', i)
    if j < 0:
        sys.exit('anchor2 close not found')
    j += len('</div>')
    s = s[:j] + '\n        </div>' + s[j:]
    p.write_text(s, encoding='utf-8')
    print('booking.tsx patched')

c = root / 'src/styles.css'
t = c.read_text(encoding='utf-8')
if 'booking-cta' in t:
    print('styles.css already patched')
else:
    anchor = '/* \u0634\u0631\u064a\u0637 \u0627\u0644\u0625\u062c\u0631\u0627\u0621\u0627\u062a \u0627\u0644\u062b\u0627\u0628\u062a'
    i = t.find(anchor)
    if i < 0 or t.count(anchor) != 1:
        sys.exit('css anchor count=%d' % t.count(anchor))
    block = (
        '/* \u0645\u0644\u062e\u0635 \u0627\u0644\u062d\u062c\u0632 \u0648\u0632\u0631 \u0627\u0644\u062a\u0623\u0643\u064a\u062f: \u0639\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0627\u062a \u0627\u0644\u0639\u0631\u064a\u0636\u0629 \u0628\u064a\u062b\u0628\u062a\u0648\u0627 \u062a\u062d\u062a\u060c \u0648\u0645\u0633\u0627\u062d\u0629 \u0641\u0627\u0636\u064a\u0629 \u062a\u062d\u062a \u0627\u0644\u0632\u0631\n'
        '   \u0639\u0634\u0627\u0646 \u0627\u0644\u0634\u0631\u064a\u0637 \u0645\u0627 \u064a\u0642\u0639\u062f\u0634 \u062a\u062d\u062a \u0627\u0644\u062a\u062f\u0631\u0651\u062c \u0627\u0644\u062b\u0627\u0628\u062a \u0622\u062e\u0631 \u0627\u0644\u0635\u0641\u062d\u0629 \u0648\u0644\u0627 \u064a\u062a\u0642\u0635 */\n'
        '.booking-cta { padding-bottom: 8px; }\n'
        '@media (min-width: 720px) {\n'
        '  .booking-cta {\n'
        '    position: sticky; bottom: 0; z-index: 20;\n'
        '    background: linear-gradient(180deg, rgba(246, 233, 239, 0) 0%, var(--page-bg, #f6e9ef) 26%);\n'
        '    padding-bottom: calc(14px + env(safe-area-inset-bottom));\n'
        '    padding-top: 18px;\n'
        '  }\n'
        '}\n\n'
    )
    t = t[:i] + block + t[i:]
    c.write_text(t, encoding='utf-8')
    print('styles.css patched')
