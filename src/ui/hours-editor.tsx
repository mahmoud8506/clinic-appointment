import type { WorkHours } from '../data/types';
import { WEEKDAYS, clock12 } from '../lib/format';
import { Toggle } from './components';

const ORDER = [6, 0, 1, 2, 3, 4, 5]; // السبت … الجمعة

/** مشاكل اليوم الواحد: فترة ناقصة، أو نهاية قبل البداية، أو يوم مفتوح من غير أي فترة. */
export function hoursIssue(day: WorkHours): string | null {
  if (!day.is_open) return null;
  const p1 = Boolean(day.p1_from) || Boolean(day.p1_to);
  const p2 = Boolean(day.p2_from) || Boolean(day.p2_to);
  const p1Full = Boolean(day.p1_from && day.p1_to);
  const p2Full = Boolean(day.p2_from && day.p2_to);
  if (p1 && !p1Full) return 'الفترة الصباحية ناقصة';
  if (p2 && !p2Full) return 'الفترة المسائية ناقصة';
  if (p1Full && String(day.p1_to) <= String(day.p1_from)) return 'نهاية الفترة الصباحية لازم تكون بعد بدايتها';
  if (p2Full && String(day.p2_to) <= String(day.p2_from)) return 'نهاية الفترة المسائية لازم تكون بعد بدايتها';
  if (p1Full && p2Full && String(day.p2_from) < String(day.p1_to)) return 'الفترة المسائية بتتقاطع مع الصباحية';
  if (!p1Full && !p2Full) return 'حدد فترة واحدة على الأقل';
  return null;
}

export function hoursProblems(value: WorkHours[]): Array<{ dow: number; issue: string }> {
  return value
    .map((day) => ({ dow: day.dow, issue: hoursIssue(day) }))
    .filter((row): row is { dow: number; issue: string } => Boolean(row.issue));
}

export function HoursEditor({ value, onChange, onCommit }: { value: WorkHours[]; onChange: (next: WorkHours[]) => void; onCommit?: (day: WorkHours) => void }) {
  function patch(dow: number, change: Partial<WorkHours>) {
    const next = value.map((day) => (day.dow === dow ? { ...day, ...change } : day));
    onChange(next);
    // كل تغيير بيتحفظ في وقته، واليوم اللي فيه مشكلة بيتساب معلَّم ومش بيتحفظ
    const changed = next.find((day) => day.dow === dow);
    if (changed && onCommit && !hoursIssue(changed)) onCommit(changed);
  }

  return (
    <div className="stack">
      {ORDER.map((dow) => {
        const day = value.find((item) => item.dow === dow);
        if (!day) return null;
        const open = Boolean(day.is_open);
        const issue = hoursIssue(day);
        return (
          <div key={dow} className="card tight" style={issue ? { borderColor: '#e8b4c6', background: '#fff9fb' } : undefined}>
            <div className="row-between">
              <div className="row" style={{ gap: 12 }}>
                <Toggle on={open} onChange={(next) => patch(dow, { is_open: next ? 1 : 0 })} />
                <span className="bold">{WEEKDAYS[dow]}</span>
              </div>
              {open ? (
                <div className="row" style={{ gap: 6 }}>
                  <TimeChip value={day.p1_from} onChange={(v) => patch(dow, { p1_from: v })} />
                  <TimeChip value={day.p1_to} onChange={(v) => patch(dow, { p1_to: v })} />
                </div>
              ) : (
                <span className="muted small">مغلق</span>
              )}
            </div>
            {open ? (
              <div className="row-between" style={{ marginTop: 8 }}>
                <span className="muted tiny">الفترة المسائية</span>
                <div className="row" style={{ gap: 6 }}>
                  <TimeChip value={day.p2_from} onChange={(v) => patch(dow, { p2_from: v })} />
                  <TimeChip value={day.p2_to} onChange={(v) => patch(dow, { p2_to: v })} />
                </div>
              </div>
            ) : null}
            {issue ? <div className="tiny" style={{ color: 'var(--rose)', marginTop: 8, fontWeight: 700 }}>{issue}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

function TimeChip({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  return (
    <label
      style={{
        position: 'relative',
        background: value ? 'var(--plum-bg)' : '#f7f1f4',
        color: value ? 'var(--plum)' : 'var(--muted)',
        borderRadius: 12, padding: '7px 12px', fontSize: 12.5, fontWeight: 700,
        display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 84, justifyContent: 'center',
      }}
    >
      <span>{value ? clock12(value) : '— : —'}</span>
      <input
        type="time"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, border: 'none', background: 'transparent' }}
      />
    </label>
  );
}

export function periodLabel(from: string | null, to: string | null): string {
  if (!from || !to) return '—';
  return `${clock12(from)} — ${clock12(to)}`;
}
