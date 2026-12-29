import { useEffect, useMemo, useState } from 'react';
import { dayBookings, type Booking } from '../lib/sheet';
import type { ClinicInfo } from '../App';

/** One date, one call: today's bookings carry everything the home screen shows. */
function todayISO(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

const STATUS: Record<Booking['status'], { label: string; cls: string }> = {
  pending: { label: 'بانتظار', cls: 'plum' },
  booked: { label: 'مؤكد', cls: 'rose' },
  arrived: { label: 'وصلت', cls: 'rose' },
  in_room: { label: 'في الغرفة', cls: 'rose' },
  done: { label: 'تمت', cls: 'green' },
  cancelled: { label: 'ملغي', cls: 'grey' },
  no_show: { label: 'لم تحضر', cls: 'red' },
};

export default function Home({ clinic }: { clinic: ClinicInfo | null }) {
  const date = todayISO();
  const [rows, setRows] = useState<Booking[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setRows(null);
    setError('');
    dayBookings(date)
      .then((result) => {
        if (alive) setRows(result.bookings ?? []);
      })
      .catch((failure: Error) => {
        if (alive) setError(failure.message || 'مش قادر أقرأ حجوزات النهاردة.');
      });
    return () => {
      alive = false;
    };
  }, [date]);

  const stats = useMemo(() => {
    const list = rows ?? [];
    const counted = list.filter((row) => row.status !== 'cancelled');
    return {
      total: counted.length,
      arrived: list.filter((row) => row.status === 'arrived' || row.status === 'in_room').length,
      done: list.filter((row) => row.status === 'done').length,
      missed: list.filter((row) => row.status === 'no_show').length,
      waiting: list.filter((row) => row.status === 'pending').length,
    };
  }, [rows]);

  const label = new Date(`${date}T00:00:00`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="panel soft row">
        <div>
          <div className="who-name">النهاردة — {label}</div>
          <div className="meta">
            {clinic?.doctor_name ?? ''}
            {clinic?.exam_minutes ? ` · مدة الكشف ${clinic.exam_minutes} دقيقة` : ''}
          </div>
        </div>
      </div>

      {error && <div className="panel"><div className="err-line">{error}</div></div>}

      <div className="cards">
        <div className="stat hot"><div className="n">{rows ? stats.total : '—'}</div><div className="l">حجوزات النهاردة</div></div>
        <div className="stat"><div className="n">{rows ? stats.arrived : '—'}</div><div className="l">وصلوا</div></div>
        <div className="stat"><div className="n">{rows ? stats.done : '—'}</div><div className="l">تمت</div></div>
        <div className="stat"><div className="n">{rows ? stats.missed : '—'}</div><div className="l">لم تحضر</div></div>
      </div>

      <div className="panel">
        <div className="row" style={{ marginBottom: 10 }}>
          <div className="who-name">مواعيد النهاردة</div>
          {rows && stats.waiting > 0 && <span className="chip plum">{stats.waiting} بانتظار التأكيد</span>}
        </div>
        {!rows && !error && (
          <div className="list">
            <div className="skel" style={{ width: '80%' }} />
            <div className="skel" style={{ width: '65%' }} />
            <div className="skel" style={{ width: '72%' }} />
          </div>
        )}
        {rows && rows.length === 0 && <div className="meta">مفيش حجوزات النهاردة.</div>}
        <div className="list">
          {(rows ?? []).map((row) => {
            const status = STATUS[row.status] ?? { label: row.status, cls: 'grey' };
            return (
              <div className="panel soft row" key={row.id}>
                <div>
                  <div className="who-name">
                    {row.for_name || row.patient_name || '—'} · {row.ref}
                  </div>
                  <div className="meta">
                    {row.time} · {row.visit_type_name ?? '—'}
                    {row.price != null ? ` · ${row.price} ج` : ''}
                    {row.source === 'guest' || row.source === 'patient' ? ' · من الموقع' : ''}
                  </div>
                </div>
                <span className={`chip ${status.cls}`}>{status.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
