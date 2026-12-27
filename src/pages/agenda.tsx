import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, statsRepo } from '../data/repo';
import { COUNTER_ORDER, STATUS_LABEL, type BookingRow, type BookingStatus } from '../data/types';
import { navigate } from '../router';
import { Button, Card, Chip, Header, RefBadge, SectionTitle, Sheet, Stat, StatusChip, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { ar, addDays, clock12, countNoun, longDate, MONTHS, parseISO, shortDate, todayISO, WEEKDAYS } from '../lib/format';

export function TodayPage() {
  const { canSeeMoney, clinic, session } = useApp();
  const only = new URLSearchParams(location.hash.split('?')[1] ?? '').get('only');
  const [filter, setFilter] = useState<'all' | BookingStatus>(only === 'arrived' || only === 'waiting' ? 'arrived' : 'all');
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

  // One set drives the counters, the chips and the list: what he counts is what he sees.
  // الزيارة اللي خلصت مابتتحسبش في الأرقام ولا في الفلاتر — بتفضل في القائمة بس
  const scoped = bookings.filter((booking) => booking.status !== 'done');
  const shown = filter === 'all' ? bookings : bookings.filter((booking) => booking.status === filter);
  const arrivedCount = scoped.filter((booking) => ['arrived', 'in_room', 'done'].includes(booking.status)).length;
  const waitingCount = scoped.filter((booking) => ['arrived', 'in_room'].includes(booking.status)).length;
  const statusCounts: Partial<Record<BookingStatus, number>> = {};
  for (const booking of scoped) statusCounts[booking.status] = (statusCounts[booking.status] ?? 0) + 1;
  const chips: Array<{ key: 'all' | BookingStatus; label: string; count: number }> = [
    { key: 'all', label: 'الكل', count: scoped.length },
    ...COUNTER_ORDER.filter((status) => (statusCounts[status] ?? 0) > 0)
      .map((status) => ({ key: status as 'all' | BookingStatus, label: STATUS_LABEL[status], count: statusCounts[status] ?? 0 })),
  ];

  return (
    <div>
      <Header
        title={date === today ? 'مواعيد اليوم' : `مواعيد ${WEEKDAYS[parseISO(date).getDay()]}`}
        subtitle={`${longDate(date)}${clinic?.name ? ` · ${clinic.name}` : ''}`}
        onBack
        backTo="/dashboard"
        link={<button className="ag-ic" onClick={() => setMonthOpen(true)} aria-label="عرض الشهر"><Icon name="calendar" size={18} /></button>}
        actions={<><button className="icon-btn plain" onClick={() => navigate('/patients')} aria-label="بحث"><Icon name="search" size={18} /></button><HeaderActions /></>}
      />

      <div className="screen fab-space">
        <div className="ag-month">
          <button className="ag-arrow" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="الأسبوع التالي"><Icon name="back" size={16} /></button>
          <button className="btn-plain bold" onClick={() => setMonthOpen(true)}>
            {MONTHS[parseISO(date).getMonth()]} {ar(parseISO(date).getFullYear())}
          </button>
          <button className="ag-arrow" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="الأسبوع السابق"><Icon name="forward" size={16} /></button>
        </div>

        <div className="ag-days">
          {week.map((day) => {
            const active = day === date;
            const isToday = day === today;
            return (
              <button key={day} className={`ag-day ${active ? 'active' : ''} ${isToday && !active ? 'today' : ''}`} onClick={() => setDate(day)}>
                <span className="ag-day-name">{WEEKDAYS[parseISO(day).getDay()]}</span>
                <span className="ag-day-num">{ar(parseISO(day).getDate())}</span>
                <span className="ag-day-count">{countNoun(counts[day] ?? 0, 'موعد', 'موعدين', 'مواعيد', 'موعد')}</span>
              </button>
            );
          })}
        </div>

        {/* نفس الأربعة اللي في لوحة الإدارة، وتحتها شرايب لباقي الحالات الموجودة */}
        <div className="grid2" style={{ marginTop: 14, marginBottom: 8 }}>
          <div className="stat">
            <div className="stat-value">{ar(scoped.length)}</div>
            <div className="stat-label">مواعيد اليوم</div>
          </div>
          <div className="stat">
            <div className="stat-value">{ar(scoped.filter((b) => b.status === 'arrived').length)}</div>
            <div className="stat-label">وصلوا العيادة</div>
          </div>
          <div className="stat">
            <div className="stat-value">{ar(scoped.filter((b) => ['arrived', 'in_room'].includes(b.status)).length)}</div>
            <div className="stat-label">في الانتظار</div>
          </div>
          <div className="stat">
            <div className="stat-value">{ar(scoped.filter((b) => b.status === 'pending').length)}</div>
            <div className="stat-label">قيد التنفيذ</div>
          </div>
        </div>

        {chips.filter((chip) => !['all', 'pending', 'arrived', 'in_room'].includes(chip.key)).length ? (
          <div className="wrap" style={{ justifyContent: 'flex-start', marginBottom: 6 }}>
            {chips
              .filter((chip) => !['all', 'pending', 'arrived', 'in_room'].includes(chip.key))
              .map((chip) => (
                <button key={chip.key} className="chip chip-plum tiny" onClick={() => setFilter(chip.key)}>
                  {chip.label} {ar(chip.count)}
                </button>
              ))}
          </div>
        ) : null}

        <div className="ag-filters">
          {chips.map((chip) => (
            <button key={chip.key} className={`ag-f ${filter === chip.key ? 'active' : ''}`} onClick={() => setFilter(chip.key)}>
              {chip.label}
            </button>
          ))}
        </div>

        <div className="sect ag-sect">
          <button className="qic qic-lg" aria-label="قائمة الانتظار" title="قائمة الانتظار" onClick={() => navigate('/queue')}>
            <Icon name="clipboard" size={18} />
          </button>
          <button className="qic qic-lg" aria-label="حجز موعد جديد" title="حجز موعد جديد" onClick={() => navigate('/booking')}>
            <Icon name="plus" size={18} />
          </button>
        </div>

        <div className="ag-list">
          {shown.map((booking) => {
            const arrived = ['arrived', 'in_room', 'done'].includes(booking.status);
            return (
              <div key={booking.id} className={`ag-card st-${booking.status}`}>
                <div className="ag-row">
                <div className="ag-side">
                  <b>{clock12(booking.time)}</b>
                  {booking.queue_no ? <span className="ag-q">دور {ar(booking.queue_no)}</span> : null}
                </div>
                <div className="ag-body">
                  <div className="ag-name">{booking.patient_name}</div>
                  <div className="ag-type">{booking.visit_name}</div>
                  <div className="ag-tags">
                    <StatusChip status={booking.status} />
                    <RefBadge value={booking.ref} />
                  </div>
                </div>
                {arrived ? null : (
                  <button className="ag-arrive" onClick={() => arrive(booking.id)}>حضور</button>
                )}
                {/* السهم وحده بيفتح ملف المريضة — باقي الكارت مابيعملش حاجة */}
                <button className="ag-open" onClick={() => navigate(`/patient/${booking.patient_id}`)} aria-label="فتح ملف المريضة">
                  <Icon name="back" size={16} />
                </button>
                <button className="ag-scan" onClick={() => navigate('/scan')} aria-label="مسح الكود" title="مسح الكود">
                  <Icon name="qr" size={14} />
                </button>
                </div>
              </div>
            );
          })}
          {shown.length === 0 ? (
            <Card className="center muted">
              {filter === 'all'
                ? (date === today ? 'لا توجد حجوزات اليوم' : 'لا توجد حجوزات في هذا اليوم')
                : `لا يوجد أحد بحالة «${STATUS_LABEL[filter as BookingStatus]}» في هذا اليوم`}
            </Card>
          ) : null}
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

  /** «التالي»: اللي في الكشف يخلص، واللي بعده يدخل مكانه — واحد بس في الكشف. */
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
          <Chip tone="rose">{ar(inRoom ? 1 : 0)} في الكشف</Chip>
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
              {current.visit_name} · {clock12(current.time)} · في الكشف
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
            <div className="bold">لا يوجد أحد في الكشف</div>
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
