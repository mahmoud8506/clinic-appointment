import { useCallback, useEffect, useMemo, useState } from 'react';
import { clinics, dayBookings, invalidate, upsert, type Booking } from '../lib/sheet';
import { dayLabel } from '../lib/format';
import { DEFAULT_CONFIRM, DEFAULT_REMINDER, fillMessage, openWhatsApp } from '../lib/wa';

function iso(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
function addDays(date: string, days: number): string {
  const next = new Date(`${date}T00:00:00`);
  next.setDate(next.getDate() + days);
  return iso(next);
}

const STATUS: Record<Booking['status'], { label: string; cls: string }> = {
  pending: { label: 'بانتظار التأكيد', cls: 'plum' },
  booked: { label: 'مؤكد', cls: 'rose' },
  arrived: { label: 'وصلت', cls: 'rose' },
  in_room: { label: 'في الغرفة', cls: 'rose' },
  done: { label: 'تمت', cls: 'green' },
  cancelled: { label: 'ملغي', cls: 'grey' },
  no_show: { label: 'لم تحضر', cls: 'red' },
};

/** What a booking can move to from where it is — the same steps the APK offers. */
const NEXT: Partial<Record<Booking['status'], Array<{ to: Booking['status']; label: string }>>> = {
  pending: [{ to: 'booked', label: 'تأكيد' }, { to: 'cancelled', label: 'إلغاء' }],
  booked: [{ to: 'arrived', label: 'وصلت' }, { to: 'no_show', label: 'لم تحضر' }, { to: 'cancelled', label: 'إلغاء' }],
  arrived: [{ to: 'in_room', label: 'دخلت' }],
  in_room: [{ to: 'done', label: 'تمت' }],
};

export default function Appointments() {
  const [date, setDate] = useState(() => iso(new Date()));
  const [week, setWeek] = useState(false);
  const [rows, setRows] = useState<Record<string, Booking[]>>({});
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [clinic, setClinic] = useState<{ name: string; doctor_name: string; whatsapp_template?: string; whatsapp_reminder?: string } | null>(null);

  useEffect(() => {
    clinics().then((list) => setClinic((list[0] as typeof clinic) ?? null)).catch(() => undefined);
  }, []);

  const days = useMemo(() => {
    if (!week) return [date];
    const start = new Date(`${date}T00:00:00`);
    return Array.from({ length: 7 }, (_, index) => iso(new Date(start.getTime() + index * 86400000)));
  }, [date, week]);

  const load = useCallback(async (list: string[]) => {
    setError('');
    const missing = list.filter((day) => !(day in rows));
    if (!missing.length) return;
    try {
      const results = await Promise.all(missing.map((day) => dayBookings(day)));
      setRows((current) => {
        const next = { ...current };
        missing.forEach((day, index) => {
          next[day] = results[index].bookings ?? [];
        });
        return next;
      });
    } catch (failure) {
      setError((failure as Error).message || 'مش قادر أقرأ المواعيد.');
    }
  }, [rows]);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  const move = async (booking: Booking, to: Booking['status']) => {
    setBusyId(booking.id);
    setError('');
    try {
      await upsert('bookings', booking.id, { status: to }, booking._rev);
      invalidate('day:');
      if (to === 'booked' && booking.phone) {
        const template = clinic?.whatsapp_template || DEFAULT_CONFIRM;
        openWhatsApp(booking.phone, fillMessage(template, {
          patient: booking.patient_name || booking.for_name || '',
          clinic: clinic?.name || '',
          doctor: clinic?.doctor_name || '',
          date: label(booking.date),
          time: booking.time,
          visit: booking.visit_type_name || '',
          ref: booking.ref,
        }));
      }
      setRows((current) => {
        const next: Record<string, Booking[]> = {};
        for (const [day, list] of Object.entries(current)) {
          next[day] = list.map((row) => (row.id === booking.id ? { ...row, status: to } : row));
        }
        return next;
      });
    } catch (failure) {
      const code = (failure as { code?: string }).code;
      setError(code === 'conflict' ? 'الحجز اتغير من مكان تاني — أعد تحميل الصفحة.' : (failure as Error).message || 'مش قادر أحفظ.');
    } finally {
      setBusyId(null);
    }
  };

  const label = (day: string) => dayLabel(day);

  return (
    <>
      <div className="panel row">
        <div className="row" style={{ gap: 8 }}>
          <button className="btn ghost sm" onClick={() => setDate(addDays(date, week ? -7 : -1))}>السابق</button>
          <button className={`btn sm ${week ? 'ghost' : ''}`} onClick={() => setWeek(false)}>يوم</button>
          <button className={`btn sm ${week ? '' : 'ghost'}`} onClick={() => setWeek(true)}>أسبوع</button>
          <button className="btn ghost sm" onClick={() => setDate(addDays(date, week ? 7 : 1))}>التالي</button>
        </div>
        <div>
          <div className="who-name">{week ? `أسبوع من ${label(date)}` : label(date)}</div>
          <div className="meta">{week ? '7 أيام' : 'يوم واحد'} · بيتقرأ من الشيت عند الفتح</div>
        </div>
      </div>

      {error && <div className="panel"><div className="err-line">{error}</div></div>}

      {days.map((day) => {
        const list = rows[day];
        return (
          <div className="panel" key={day}>
            <div className="row" style={{ marginBottom: 8 }}>
              <div className="who-name">{label(day)}</div>
              {list && <span className="chip grey">{list.filter((row) => row.status !== 'cancelled').length} حجز</span>}
            </div>
            {!list && (
              <div className="list">
                <div className="skel" style={{ width: '78%' }} />
                <div className="skel" style={{ width: '62%' }} />
              </div>
            )}
            {list && list.length === 0 && <div className="meta">مفيش حجوزات.</div>}
            <div className="list">
              {(list ?? []).map((row) => {
                const status = STATUS[row.status] ?? { label: row.status, cls: 'grey' };
                const actions = NEXT[row.status] ?? [];
                return (
                  <div className="panel soft" key={row.id}>
                    <div className="row">
                      <div>
                        <div className="who-name">
                          {row.time} · {row.for_name || row.patient_name || '—'}
                        </div>
                        <div className="meta">
                          {row.ref} · {row.visit_type_name ?? '—'}
                          {row.price != null ? ` · ${row.price} ج` : ''}
                          {row.source === 'guest' || row.source === 'patient' ? ' · من الموقع' : ''}
                          {row.phone ? ` · ${row.phone}` : ''}
                        </div>
                      </div>
                      <span className={`chip ${status.cls}`}>{status.label}</span>
                      {(row.status === 'booked' || row.status === 'pending') && row.phone ? (
                        <button
                          className="btn ghost sm"
                          onClick={() => openWhatsApp(row.phone as string, fillMessage(clinic?.whatsapp_reminder || DEFAULT_REMINDER, {
                            patient: row.patient_name || row.for_name || '',
                            clinic: clinic?.name || '',
                            doctor: clinic?.doctor_name || '',
                            date: label(row.date),
                            time: row.time,
                            visit: row.visit_type_name || '',
                            ref: row.ref,
                          }))}
                        >
                          تذكير
                        </button>
                      ) : null}
                    </div>
                    {actions.length > 0 && (
                      <div className="row" style={{ justifyContent: 'flex-start', gap: 6, marginTop: 8 }}>
                        {actions.map((action) => (
                          <button
                            key={action.to}
                            className={`btn sm ${action.to === 'cancelled' || action.to === 'no_show' ? 'ghost' : ''}`}
                            disabled={busyId === row.id}
                            onClick={() => void move(row, action.to)}
                          >
                            {action.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
