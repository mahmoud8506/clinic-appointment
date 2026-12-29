import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, paymentsRepo, visitsRepo } from '../data/repo';
import { Card, Header, SectionTitle } from '../ui/components';
import { Icon } from '../ui/icons';
import { ar, longDate, money, todayISO } from '../lib/format';

/**
 * تقفيل اليوم: بالأرقام العربية اللي بيقفل بيها الدكتور يومه —
 * عدد الحضور، عدد الغياب، والإيراد اللي اتقبض فعلًا.
 */
export function ClosePage() {
  const { clinic, canSeeMoney } = useApp();
  const today = todayISO();
  const [rows, setRows] = useState<{ attended: number; absent: number; cancelled: number; total: number }>({ attended: 0, absent: 0, cancelled: 0, total: 0 });
  const [collected, setCollected] = useState(0);
  const [billed, setBilled] = useState(0);
  const [visits, setVisits] = useState(0);

  const load = useCallback(async () => {
    const day = await bookingsRepo.byDate(today);
    const attended = day.filter((row) => ['arrived', 'in_room', 'done'].includes(row.status)).length;
    const cancelled = day.filter((row) => row.status === 'cancelled').length;
    // الغياب: حجز النهاردة اللي عدّى ميعاده وهو لسه ما حضرش
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const absent = day.filter((row) => {
      if (!['pending', 'booked'].includes(row.status)) return false;
      const [h, m] = row.time.split(':').map(Number);
      return h * 60 + m < nowMinutes;
    }).length;
    setRows({ attended, absent, cancelled, total: day.length });
    setCollected(await paymentsRepo.collectedBetween(today, today));
    const visitsToday = await visitsRepo.inRange(today, today);
    setVisits(visitsToday.length);
    setBilled(visitsToday.reduce((sum, visit) => sum + Number(visit.price ?? 0), 0));
  }, [today]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <Header title="تقفيل اليوم" subtitle={`${longDate(today)}${clinic?.name ? ` · ${clinic.name}` : ''}`} onBack backTo="/today" actions={<HeaderActions />} />
      <div className="screen">
        <div className="stack" style={{ marginTop: 4 }}>
          <Card className="tight">
            <div className="row-between">
              <span className="muted small bold">عدد الحضور</span>
              <span className="bold" style={{ fontSize: 24, color: 'var(--green)' }}>{ar(rows.attended)}</span>
            </div>
            <div className="muted tiny" style={{ marginTop: 4 }}>اللي وصلوا العيادة النهاردة، دخلوا الكشف أو خلصوا.</div>
          </Card>

          <Card className="tight">
            <div className="row-between">
              <span className="muted small bold">عدد الغياب</span>
              <span className="bold" style={{ fontSize: 24, color: 'var(--rose)' }}>{ar(rows.absent)}</span>
            </div>
            <div className="muted tiny" style={{ marginTop: 4 }}>حجز عدّى ميعاده والليلة ما حضرتش.</div>
          </Card>

          {canSeeMoney ? (
            <Card className="tight">
              <div className="row-between">
                <span className="muted small bold">الإيراد</span>
                <span className="bold" style={{ fontSize: 24, color: 'var(--plum)' }}>{money(collected)}</span>
              </div>
              <div className="muted tiny" style={{ marginTop: 4 }}>اللي اتقبض النهاردة فعلًا · المطلوب على الزيارات {money(billed)}</div>
            </Card>
          ) : null}
        </div>

        <SectionTitle meta={`${ar(rows.total)} حجز`}>ملخص اليوم</SectionTitle>
        <Card className="tight">
          <div className="kv"><span className="k">الحجوزات</span><span className="v bold">{ar(rows.total)}</span></div>
          <div className="kv"><span className="k">زيارات مكتملة</span><span className="v bold">{ar(visits)}</span></div>
          <div className="kv"><span className="k">ملغية</span><span className="v bold">{ar(rows.cancelled)}</span></div>
          {canSeeMoney ? (
            <>
              <div className="kv"><span className="k">المحصّل</span><span className="v bold" style={{ color: 'var(--green)' }}>{money(collected)}</span></div>
              <div className="kv"><span className="k">الباقي على الزيارات</span><span className="v bold" style={{ color: billed - collected > 0 ? 'var(--rose)' : 'var(--green)' }}>{money(Math.max(0, billed - collected))}</span></div>
            </>
          ) : null}
        </Card>

        <div className="muted tiny center" style={{ marginTop: 14 }}>
          <Icon name="alert" size={14} /> الأرقام دي بتتحدث مع كل حضور ودفعة، فافتحها آخر اليوم قبل ما تقفل.
        </div>
      </div>
    </div>
  );
}
