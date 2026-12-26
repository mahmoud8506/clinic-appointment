import type { WorkHours } from '../data/types';
import { WEEKDAYS, clock12 } from '../lib/format';
import { Toggle } from './components';

const ORDER = [6, 0, 1, 2, 3, 4, 5]; // السبت … الجمعة

export function HoursEditor({ value, onChange }: { value: WorkHours[]; onChange: (next: WorkHours[]) => void }) {
  function patch(dow: number, change: Partial<WorkHours>) {
    onChange(value.map((day) => (day.dow === dow ? { ...day, ...change } : day)));
  }

  return (
    <div className="stack">
      {ORDER.map((dow) => {
        const day = value.find((item) => item.dow === dow);
        if (!day) return null;
        const open = Boolean(day.is_open);
        return (
          <div key={dow} className="card tight">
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
        background: value ? 'var(--plum-bg)' : '#f7f1f4',
        color: value ? 'var(--plum)' : 'var(--muted)',
        position: 'relative',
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
