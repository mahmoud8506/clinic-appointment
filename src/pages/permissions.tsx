import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { permissionsRepo } from '../data/repo';
import {
  LOCKED_PAGE, PAGES, PERM_ROLES,
  type PageId, type Perm, type PermAction, type PermRole,
} from '../lib/permissions';
import { Button, Card, Header, SectionTitle, Toggle } from '../ui/components';
import { Icon } from '../ui/icons';

/** The four switches the doctor asked for, in his words. */
const COLUMNS: Array<{ id: PermAction; label: string }> = [
  { id: 'view', label: 'عرض' },
  { id: 'hide', label: 'إخفاء' },
  { id: 'add', label: 'إضافة' },
  { id: 'edit', label: 'تعديل' },
];

export function PermissionsPage() {
  const { session, refreshPermissions } = useApp();
  const myRole: PermRole = session.role === 'secretary' ? 'secretary' : 'doctor';
  const [role, setRole] = useState<PermRole>(myRole);
  const [perms, setPerms] = useState<Record<PageId, Perm> | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setPerms(await permissionsRepo.forRole(role)), [role]);
  useEffect(() => { load(); }, [load]);

  async function flip(page: PageId, action: PermAction, on: boolean) {
    if (busy) return;
    setBusy(true);
    const patch: Partial<Perm> = { [action]: on ? 1 : 0 };
    // عرض and إخفاء are two sides of one switch: a hidden page is gone from the
    // menu and its URL does not open.
    if (action === 'view' && on) patch.hide = 0;
    if (action === 'hide' && on) patch.view = 0;
    await permissionsRepo.set(role, page, patch);
    await load();
    if (role === myRole) await refreshPermissions();
    setBusy(false);
  }

  return (
    <div>
      <Header title="الصلاحيات" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <div className="seg" style={{ justifyContent: 'flex-start', marginBottom: 12 }}>
          {PERM_ROLES.map((item) => (
            <button
              key={item.id}
              className={`seg-item ${role === item.id ? 'active' : ''}`}
              onClick={() => setRole(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <Card className="tight" style={{ padding: 10 }}>
          <div className="perm-row perm-head">
            <span className="perm-name">الصفحة</span>
            {COLUMNS.map((column) => (
              <span className="perm-col" key={column.id}>{column.label}</span>
            ))}
          </div>
          {perms
            ? PAGES.map((page) => {
              const row = perms[page.id];
              const locked = role === 'doctor' && page.id === LOCKED_PAGE;
              return (
                <div className={`perm-row ${row.view === 1 && row.hide === 0 ? '' : 'off'}`} key={page.id}>
                  <span className="perm-name">
                    <span className="bold small">{page.label}</span>
                    {page.note ? <span className="muted tiny" style={{ display: 'block' }}>{page.note}</span> : null}
                    {locked ? <span className="muted tiny" style={{ display: 'block' }}>مفتوحة دائماً للطبيب</span> : null}
                  </span>
                  {COLUMNS.map((column) => (
                    <span className="perm-col" key={column.id} style={locked ? { opacity: 0.4 } : undefined}>
                      <span className="perm-toggle">
                        <Toggle on={row[column.id] === 1} onChange={(value) => { if (!locked) flip(page.id, column.id, value); }} />
                      </span>
                    </span>
                  ))}
                </div>
              );
            })
            : <div className="muted center" style={{ padding: 16 }}>جارٍ التحميل…</div>}
        </Card>

        <div className="notice" style={{ marginTop: 12 }}>
          <Icon name="lock" size={16} />
          صفحة «إخفاء» شغالة: الصفحة تختفي من القوائم والاختصارات، والرابط بتاعها ما يفتحش. الأسعار والبنود ليها سطر لوحده، فتقدر تسيبها للطبيب بس أو تفتحها للسكرتيرة في أي وقت.
        </div>

        <SectionTitle meta={role === 'doctor' ? 'الطبيب' : 'السكرتيرة'}>إرجاع الافتراضي</SectionTitle>
        <Button variant="ghost" block onClick={async () => {
          await permissionsRepo.reset(role);
          await load();
          if (role === myRole) await refreshPermissions();
        }}>إرجاع صلاحيات {role === 'doctor' ? 'الطبيب' : 'السكرتيرة'} زي الأول</Button>
      </div>
    </div>
  );
}
