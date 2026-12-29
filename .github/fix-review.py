# -*- coding: utf-8 -*-
import sys, pathlib

def edit(path, pairs):
    p = pathlib.Path(path)
    s = p.read_text(encoding='utf-8')
    changed = False
    for old, new in pairs:
        if new and new in s:
            continue
        if s.count(old) != 1:
            sys.exit('%s: anchor count=%d' % (path, s.count(old)))
        s = s.replace(old, new)
        changed = True
    if changed:
        p.write_text(s, encoding='utf-8')
        print('patched', path)
    else:
        print('already', path)

OLD_Q = '              {current.visit_name} \u00b7 {clock12(current.time)} \u00b7 \u0641\u064a \u0627\u0644\u0643\u0634\u0641\n            </div>\n            <div className="row" style={{ gap: 10 }}>\n              <Button variant="ghost" block onClick={completeCurrent} disabled={busy}>\u062a\u0645\u062a \u0627\u0644\u0632\u064a\u0627\u0631\u0629</Button>\n              <button\n                onClick={callNext}\n                style={{\n                  flex: 1, height: 54, borderRadius: 18, border: \'1px solid rgba(255,255,255,0.6)\',\n                  color: \'#fff\', fontWeight: 800, background: \'rgba(255,255,255,0.12)\',\n                }}\n              >\n                <span style={{ whiteSpace: \'nowrap\' }}>\u0627\u0644\u062a\u0627\u0644\u064a{next ? `: ${ar(positions.get(next.id) ?? 2)}` : \'\'}</span>\n              </button>\n            </div>'

NEW_Q = '              {current.visit_name} \u00b7 {clock12(current.time)} \u00b7 {inRoom ? \'\u0641\u064a \u0627\u0644\u0643\u0634\u0641\' : \'\u0641\u064a \u0627\u0644\u0627\u0646\u062a\u0638\u0627\u0631 \u2014 \u0644\u0633\u0647 \u0645\u0627 \u062f\u062e\u0644\u062a\u0634\'}\n            </div>\n            <div className="row" style={{ gap: 10 }}>\n              {inRoom ? (\n                <>\n                  <Button variant="ghost" block onClick={completeCurrent} disabled={busy}>\u062a\u0645\u062a \u0627\u0644\u0632\u064a\u0627\u0631\u0629</Button>\n                  <button\n                    onClick={callNext}\n                    style={{\n                      flex: 1, height: 54, borderRadius: 18, border: \'1px solid rgba(255,255,255,0.6)\',\n                      color: \'#fff\', fontWeight: 800, background: \'rgba(255,255,255,0.12)\',\n                    }}\n                  >\n                    <span style={{ whiteSpace: \'nowrap\' }}>\u0627\u0644\u062a\u0627\u0644\u064a{next ? `: ${ar(positions.get(next.id) ?? 2)}` : \'\'}</span>\n                  </button>\n                </>\n              ) : (\n                <Button variant="ghost" block onClick={callNext} disabled={busy}>\u0627\u0628\u062f\u0623 \u0627\u0644\u0632\u064a\u0627\u0631\u0629</Button>\n              )}\n            </div>'

edit('src/pages/team.tsx', [(
    "  const day = days <= 0 ? '\u0627\u0644\u064a\u0648\u0645' : days === 1 ? '\u0623\u0645\u0633' : shortDate(iso);",
    "  const day = days <= 0 ? '\u0627\u0644\u064a\u0648\u0645' : days === 1 ? '\u0623\u0645\u0633' : shortDate(iso.slice(0, 10));",
)])

edit('src/ui/components.tsx', [(
    "            <button className=\"ag-ic\" onClick={() => (backTo ? (location.hash = backTo) : history.back())} aria-label=\"\u0631\u062c\u0648\u0639\">",
    "            <button className=\"ag-ic\" onClick={() => goBack(backTo)} aria-label=\"\u0631\u062c\u0648\u0639\">",
), (
    "import { Icon, type IconName } from './icons';",
    "import { Icon, type IconName } from './icons';\nimport { goBack } from '../router';",
)])

edit('src/pages/agenda.tsx', [(
    "  async function completeCurrent() {\n    if (!current) return;\n    setBusy(true);\n    await bookingsRepo.complete(current.id);",
    "  async function completeCurrent() {\n    if (!current || current.status !== 'in_room') return;\n    setBusy(true);\n    await bookingsRepo.complete(current.id);",
), (OLD_Q, NEW_Q)])
