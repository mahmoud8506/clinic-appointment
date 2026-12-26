import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, statsRepo } from '../data/repo';
import { COUNTER_ORDER, STATUS_LABEL, type BookingRow } from '../data/types';
import { navigate } from '../router';
import { Button, Card, Chip, Header, RefBadge, SectionTitle, Sheet, Stat, StatusChip, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { ar, addDays, clock12, longDate, MONTHS, parseISO, shortDate, todayISO, WEEKDAYS } from '../lib/format';

export function TodayPage() {
  const { canSeeMoney, session } = useApp();
  const only = new URLSearchParams(location.hash.split('?')[1] ?? '').get('only');
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [stats, setStats] = useState<{ all: number; arrived: number; waiting: number; revenue: number; visits: number; byStatus: Record<string, number> }>({ all: 0, arrived: 0, waiting: 0, revenue: 0, visits: 0, byStatus: {} });
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [monthOpen, setMonthOpen] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    setBookings(await bookingsRepo.byDate(date));
    setStats(await statsRepo.day(date));
  }, [date]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    bookingsRepo.countsBetween(weekStart, addDays(weekStart, 6)).then(setCounts);
  }, [weekStart, bookings.length]);

  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  async function arrive(id: number) {
    const number = await bookingsRepo.arrive(id);
    toast(`تم تسجيل الحضور · دور ${ar(number)}`);
    await load();
  }

  return (
    <div>
      <Header
        title={date === today ? 'مواعيد اليوم' : `مواعيد ${WEEKDAYS[parseISO(date).getDay()]}`}
        onBack
        backTo="/dashboard"
        actions={<><button className="icon-btn plain" onClick={() => navigate('/scan')} aria-label="مسح الكود"><Icon name="scan" size={18} /></button><button className="icon-btn plain" onClick={() => navigate('/queue')} aria-label="قائمة الانتظار"><Icon name="qr" size={18} /></button><HeaderActions /></>}
      />
      <div className="screen fab-space">
        <div className="row-between" style={{ marginBottom: 10 }}>
          <div className="row" style={{ gap: 6 }}>
            <button className="icon-btn plain" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="الأسبوع التالي">
              <Icon name="forward" size={18} />
            </button>
            <button className="icon-btn plain" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="الأسبوع السابق">
              <Icon name="back" size={18} />
            </button>
          </div>
          <button className="btn-plain" onClick={() => setMonthOpen(true)}>عرض الشهر</button>
        </div>

        <div className="daystrip">
          {week.map((day) => {
            const isToday = day === today;
            const active = day === date;
            return (
              <button
                key={day}
                className={`daychip ${active ? 'active' : ''} ${isToday && !active ? 'today' : ''}`}
                onClick={() => setDate(day)}
              >
                <span className="daychip-name">{WEEKDAYS[parseISO(day).getDay()]}</span>
                <span className="daychip-date">{ar(parseISO(day).getDate())}</span>
                <span className="daychip-count">{ar(counts[day] ?? 0)}</span>
              </button>
            );
          })}
        </div>

        <div className="row-between" style={{ margin: '12px 0' }}>
          <Chip tone="rose">{date === today ? 'اليوم' : shortDate(date)}</Chip>
          <span className="bold">{longDate(date)}</span>
        </div>

        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
          <Stat value={ar(stats.all)} label="الكل" />
          {COUNTER_ORDER.filter((status) => (stats.byStatus[status] ?? 0) > 0).map((status) => (
            <Stat key={status} value={ar(stats.byStatus[status] ?? 0)} label={STATUS_LABEL[status]} />
          ))}
        </div>

        <SectionTitle
          meta={only ? 'قائمة مفلترة — ارجع لـ«مواعيد اليوم» للكل' : 'اضغط الاسم لفتح الملف'}
          action={<button className="icon-btn plain" aria-label="قائمة الانتظار" title="قائمة الانتظار" onClick={() => navigate('/queue')}><Icon name="clipboard" size={18} /></button>}
        >
          {only === 'arrived' ? 'اللي وصلوا العيادة' : only === 'waiting' ? 'اللي في الانتظار' : date === today ? 'حجوزات اليوم' : `حجوزات ${shortDate(date)}`}
        </SectionTitle>
        <div className="stack">
          {bookings.filter((booking) => {
            if (only === 'arrived') return ['arrived', 'in_room', 'done'].includes(booking.status);
            if (only === 'waiting') return ['arrived', 'in_room'].includes(booking.status);
            return true;
          }).map((booking) => {
            const arrived = ['arrived', 'in_room', 'done'].includes(booking.status);
            return (
              <Card key={booking.id} className="tight">
                <div style={{ display: 'grid', gap: 8 }}>
                  <button style={{ textAlign: 'start', minWidth: 0, width: '100%' }} onClick={() => navigate(`/patient/${booking.patient_id}`)}>
                    <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <span className="bold" style={{ fontSize: 15.5 }}>{booking.patient_name}</span>
                      <RefBadge value={booking.ref} />
                    </div>
                    <div className="muted small">{booking.visit_name} · {clock12(booking.time)}</div>
                    <div className="row" style={{ gap: 6, marginTop: 4, justifyContent: 'flex-start' }}>
                      <StatusChip status={booking.status} />
                      {booking.queue_no ? (
                        <span className="bold small" style={{ color: 'var(--green)' }}>دور {ar(booking.queue_no)}</span>
                      ) : null}
                    </div>
                  </button>
                  {arrived ? null : (
                    <Button variant="primary" block className="btn-sm" onClick={() => arrive(booking.id)}>تأكيد حضور</Button>
                  )}
                </div>
              </Card>
            );
          })}
          {bookings.length === 0 ? <Card className="center muted">{date === today ? 'لا توجد حجوزات اليوم' : 'لا توجد حجوزات في هذا اليوم'}</Card> : null}
        </div>



        <Sheet open={monthOpen} onClose={() => setMonthOpen(false)} title="اختر يوماً">
          <MonthGrid value={date} onPick={(day) => { setDate(day); setWeekStart(startOfWeek(day)); setMonthOpen(false); }} />
        </Sheet>

        {!canSeeMoney ? (
          <div className="notice" style={{ marginTop: 14 }}>
            <Icon name="lock" size={16} />
            حساب السكرتيرة يعرض أجندة اليوم فقط، بدون أسعار أو إجماليات.
          </div>
        ) : null}

      </div>

      <button className="fab fab-scan" onClick={() => navigate('/scan')}>
        <Icon name="qr" size={18} /> مسح الكود
      </button>
      <button className="fab" onClick={() => navigate('/booking')}>
        <Icon name="plus" size={18} /> حجز موعد
      </button>
    </div>
  );
}

export function QueuePage() {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [busy, setBusy] = useState(false);
  const today = todayISO();
  const toast = useToast();

  const load = useCallback(async () => setRows(await bookingsRepo.queueOf(today)), [today]);
  useEffect(() => { load(); }, [load]);

  const inRoom = rows.find((row) => row.status === 'in_room');
  const waiting = rows.filter((row) => row.status === 'arrived');
  const current = inRoom ?? waiting[0];
  const next = waiting.find((row) => row.id !== current?.id);

  async function completeCurrent() {
    if (!current) return;
    setBusy(true);
    await bookingsRepo.complete(current.id);
    const following = await bookingsRepo.callNext(today);
    if (following) await bookingsRepo.moveToRoom(following.id);
    setBusy(false);
    toast('تمت الزيارة');
    await load();
  }

  /** «التالي»: اللي في الحجرة يخلص، واللي بعده يدخل مكانه — واحد بس في الحجرة. */
  async function callNext() {
    if (current && current.status === 'in_room') {
      await bookingsRepo.complete(current.id);
    }
    const following = await bookingsRepo.callNext(today);
    if (!following) {
      await load();
      toast(current ? `خلصت زيارة ${current.patient_name}` : 'لا يوجد أحد في الانتظار');
      return;
    }
    await bookingsRepo.moveToRoom(following.id);
    await load();
    toast(`دخل ${following.patient_name}`);
  }

  return (
    <div>
      <Header title="قائمة الانتظار" subtitle={longDate(today)} onBack backTo="/today" actions={<HeaderActions />} />
      <div className="screen">
        <div className="row" style={{ gap: 8, marginBottom: 12, justifyContent: 'flex-start' }}>
          <Chip tone="rose">{ar(inRoom ? 1 : 0)} في الحجرة</Chip>
          <Chip tone="plum">{ar(waiting.length)} في الانتظار</Chip>
        </div>

        {current ? (
          <div style={{
            background: 'linear-gradient(150deg, #c2185b 0%, #a81450 60%, #8d1145 100%)',
            borderRadius: 26, padding: 18, color: '#fff', boxShadow: '0 16px 30px rgba(194,24,91,0.28)',
          }}>
            <div className="row-between">
              <span style={{ opacity: 0.85, fontWeight: 700 }}>الدور الحالي</span>
              <span style={{
                width: 46, height: 46, borderRadius: 16, background: 'rgba(255,255,255,0.22)',
                display: 'grid', placeItems: 'center', fontSize: 20, fontWeight: 800,
              }}>{ar(current.queue_no ?? 1)}</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>{current.patient_name}</div>
            <div style={{ opacity: 0.9, marginBottom: 14 }}>
              {current.visit_name} · {clock12(current.time)} · في الحجرة
            </div>
            <div className="row" style={{ gap: 10 }}>
              <Button variant="ghost" block onClick={completeCurrent} disabled={busy}>تمت الزيارة</Button>
              <button
                onClick={callNext}
                style={{
                  flex: 1, height: 54, borderRadius: 18, border: '1px solid rgba(255,255,255,0.6)',
                  color: '#fff', fontWeight: 800, background: 'rgba(255,255,255,0.12)',
                }}
              >
                <span style={{ whiteSpace: 'nowrap' }}>التالي{next?.queue_no ? `: ${ar(next.queue_no)}` : ''}</span>
              </button>
            </div>
          </div>
        ) : (
          <Card className="center">
            <div className="bold">لا يوجد أحد في الحجرة</div>
            <div className="muted small">سجّل الحضور من صفحة مواعيد اليوم</div>
            <div style={{ marginTop: 10 }}>
              <Button variant="ghost" onClick={() => navigate('/today')}>مواعيد اليوم</Button>
            </div>
          </Card>
        )}

        <SectionTitle meta="بالترتيب حسب الحضور">التالي في الدور</SectionTitle>
        <div className="stack">
          {waiting.filter((row) => row.id !== current?.id).map((row) => (
            <Card key={row.id} className="tight" onClick={() => navigate(`/patient/${row.patient_id}`)}>
              <div className="row-between">
                <span className="row" style={{ gap: 10 }}>
                  <span style={{
                    minWidth: 54, height: 40, borderRadius: 14, display: 'grid', placeItems: 'center', fontWeight: 800,
                    background: 'var(--plum-bg)', color: 'var(--plum)', padding: '0 8px',
                  }}>دور {row.queue_no ? ar(row.queue_no) : '—'}</span>
                  <span>
                    <span className="bold" style={{ display: 'block' }}>{row.patient_name}</span>
                    <span className="muted small">{row.visit_name} · حضرت {clock12(row.time)}</span>
                  </span>
                </span>
                <Chip tone="plum">في الانتظار</Chip>
              </div>
            </Card>
          ))}
          {rows.length === 0 ? <Card className="center muted">لم يسجل أحد حضوره بعد</Card> : null}
          {rows.length > 0 && !current ? <Card className="center muted">لا يوجد أحد في الانتظار</Card> : null}
        </div>
      </div>
    </div>
  );
}

/** Saturday is the first day of the clinic week. */
function startOfWeek(iso: string): string {
  const dow = parseISO(iso).getDay();
  return addDays(iso, -((dow + 1) % 7));
}

function MonthGrid({ value, onPick }: { value: string; onPick: (day: string) => void }) {
  const [anchor, setAnchor] = useState(() => value.slice(0, 7));
  const [marks, setMarks] = useState<Record<string, number>>({});
  const first = `${anchor}-01`;
  const daysInMonth = new Date(parseISO(first).getFullYear(), parseISO(first).getMonth() + 1, 0).getDate();
  const lead = (parseISO(first).getDay() + 1) % 7;
  const cells: Array<string | null> = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => addDays(first, i)),
  ];

  useEffect(() => {
    bookingsRepo.countsBetween(first, addDays(first, daysInMonth - 1)).then(setMarks);
  }, [first, daysInMonth]);

  const label = `${MONTHS[parseISO(first).getMonth()]} ${ar(parseISO(first).getFullYear())}`;

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <button className="icon-btn plain" onClick={() => setAnchor(shiftMonth(anchor, 1))} aria-label="الشهر التالي"><Icon name="forward" size={18} /></button>
        <span className="bold">{label}</span>
        <button className="icon-btn plain" onClick={() => setAnchor(shiftMonth(anchor, -1))} aria-label="الشهر السابق"><Icon name="back" size={18} /></button>
      </div>
      <div className="monthgrid">
        {['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'].map((letter, i) => (
          <span key={i} className="muted tiny center">{letter}</span>
        ))}
        {cells.map((day, i) => (
          <button
            key={day ?? `x${i}`}
            className={`monthcell ${day === value ? 'active' : ''} ${marks[day ?? ''] ? 'has' : ''}`}
            disabled={!day}
            onClick={() => day && onPick(day)}
          >
            {day ? ar(parseISO(day).getDate()) : ''}
          </button>
        ))}
      </div>
    </div>
  );
}

function shiftMonth(anchor: string, delta: number): string {
  const [y, m] = anchor.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
