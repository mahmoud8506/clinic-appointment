import { useEffect, useMemo, useState } from 'react';
import { HeaderActions } from '../App';
import { bookingsRepo } from '../data/repo';
import type { BookingRow, BookingStatus } from '../data/types';
import { ar, clock12, longDate, shortDate, todayISO } from '../lib/format';
import { navigate } from '../router';
import { Card, Chip, Header, SectionTitle } from '../ui/components';

/**
 * «مواعيد العيادة القادمة»: كل حجوزات العيادة من النهاردة لأدام، بالحالة،
 * مقسّمة يوم بيوم. صفحة عرض بس — مفيش تعديل ولا حذف من هنا.
 */
export function UpcomingPage() {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [only, setOnly] = useState<'all' | BookingStatus>('all');
  const today = todayISO();

  useEffect(() => { bookingsRepo.upcoming(60).then(setRows); }, []);

  const shown = useMemo(() => (only === 'all' ? rows : rows.filter((row) => row.status === only)), [rows, only]);
  const groups = useMemo(() => {
    const map = new Map<string, BookingRow[]>();
    for (const row of shown) {
      const list = map.get(row.date) ?? [];
      list.push(row);
      map.set(row.date, list);
    }
    return [...map.entries()];
  }, [shown]);

  const filters: Array<{ key: 'all' | BookingStatus; label: string }> = [
    { key: 'all', label: 'الكل' },
    { key: 'booked', label: 'محجوز' },
    { key: 'pending', label: 'قيد التنفيذ' },
  ];

  return (
    <div>
      <Header
        title="مواعيد العيادة القادمة"
        subtitle={`${longDate(today)} · ${ar(rows.length)} موعداً قادماً`}
        onBack
        backTo="/dashboard"
        actions={<HeaderActions />}
      />
      <div className="screen">
        <div className="row" style={{ gap: 8, marginBottom: 6, justifyContent: 'flex-start' }}>
          {filters.map((item) => (
            <button
              key={item.key}
              className={`slot ${only === item.key ? 'active' : ''}`}
              onClick={() => setOnly(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {groups.length === 0 ? (
          <div style={{ marginTop: 12 }}>
            <Card className="center muted">لا توجد مواعيد قادمة</Card>
          </div>
        ) : null}

        {groups.map(([date, list]) => (
          <div key={date}>
            <SectionTitle meta={`${ar(list.length)} ${list.length === 1 ? 'موعد' : 'مواعيد'}`}>
              {date === today ? 'النهاردة' : longDate(date)}
            </SectionTitle>
            <div className="stack">
              {list.map((row) => (
                <Card key={row.id} className="tight" onClick={() => navigate(`/patient/${row.patient_id}`)}>
                  <div className="row-between">
                    <span className="row" style={{ gap: 10 }}>
                      <b style={{ minWidth: 58 }}>{clock12(row.time)}</b>
                      <span>
                        <span className="bold" style={{ display: 'block' }}>{row.patient_name}</span>
                        {/* سطر واحد بس: النوع ورقم الحجز — السعر مش هنا عشان السطر ما يتكسرش */}
                        <span className="muted small" style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {row.visit_name} · {row.ref}
                        </span>
                      </span>
                    </span>
                    <Chip tone={row.status === 'pending' ? 'plum' : row.status === 'arrived' || row.status === 'in_room' ? 'rose' : 'plum'}>
                      {row.status === 'pending' ? 'قيد التنفيذ' : row.status === 'arrived' ? 'وصلت العيادة' : row.status === 'in_room' ? 'في الكشف' : 'محجوز'}
                    </Chip>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ))}
        <div style={{ height: 16 }} />
      </div>
    </div>
  );
}
