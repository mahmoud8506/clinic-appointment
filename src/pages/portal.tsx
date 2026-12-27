import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { bookingsRepo, formatPhone, patientsRepo, queuePositions, slotsRepo, usersRepo } from '../data/repo';
import { STATUS_LABEL, type BookingRow, type Patient } from '../data/types';
import { navigate } from '../router';
import { Button, Card, Field, Header, SectionTitle, Sheet, StatusChip, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { PatientCardView } from '../ui/patient-card';
import { addDays, ar, clock12, longDate, countAr, minutesOf, nowClock, shortDate, todayISO } from '../lib/format';
import { DayStrip, MonthGrid, shiftMonth, startOfWeek } from '../ui/day-strip';

export function PortalPage() {
  const { session, clinic } = useApp();
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [reminder, setReminder] = useState('');
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    if (!session.patientId) return;
    setRows(await bookingsRepo.forPatient(session.patientId));
    setPatient((await patientsRepo.get(session.patientId)) ?? null);
  }, [session.patientId]);

  useEffect(() => { load(); }, [load]);

  const todayISOValue = todayISO();
  // القادم = أول موعد لم يأتِ بعد؛ التاريخ اللي عدّى ما يظهرش أبداً كموعد قادم.
  const upcoming = rows
    .filter((row) => ['pending', 'booked', 'arrived', 'in_room'].includes(row.status) && row.date >= todayISOValue)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const next = upcoming[0];
  const today = todayISO();
  // رقم الدور اللي بتشوفه المريضة = ترتيب الطابور الحالي (نفس الرقم في قائمة الانتظار)
  const [queuePos, setQueuePos] = useState<number | null>(null);
  useEffect(() => {
    (async () => {
      if (!next || next.date !== today) { setQueuePos(null); return; }
      const rows = await bookingsRepo.queueOf(today);
      setQueuePos(queuePositions(rows).get(next.id) ?? null);
    })();
  }, [next?.id, next?.date, next?.status, today]);

  // تنبيه قبل الموعد بساعتين — بيظهر والتطبيق مفتوح، وبيبعت إشعار لو المتصفح سامح.
  useEffect(() => {
    if (!next || next.date !== today) { setReminder(''); return; }
    const left = minutesOf(next.time) - minutesOf(nowClock());
    if (left <= 0 || left > 120) { setReminder(''); return; }
    const line = `موعدك ${clock12(next.time)} — فاضل ${ar(left)} دقيقة`;
    setReminder(line);
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('تذكير بموعدك', { body: line });
    }
  }, [next?.id, next?.time, next?.date, today]);

  async function arrived() {
    if (!next) return;
    const number = await bookingsRepo.arrive(next.id);
    toast(`تم تسجيل حضورك · دورك ${ar(number)}`);
    await load();
  }

  return (
    <div>
      <Header title="حسابي" actions={<HeaderActions />} />
      <div className="screen">
        <div style={{ padding: '4px 2px 16px' }}>
          <div style={{ fontSize: 24, fontWeight: 800 }}>أهلاً {session.name.split(' ')[0]}</div>
          <div className="muted">{clinic.name.trim() ? clinic.name : ''}</div>
        </div>

        {next ? (
          <div style={{
            background: 'linear-gradient(150deg, #c2185b 0%, #a81450 60%, #8d1145 100%)',
            borderRadius: 26, padding: 20, color: '#fff', boxShadow: '0 16px 30px rgba(194,24,91,0.26)',
          }}>
            <div className="row-between">
              <span style={{ opacity: 0.9, fontWeight: 700 }}>موعدك القادم</span>
              <span className="chip" dir="ltr" style={{ background: 'rgba(255,255,255,0.2)', color: '#fff' }}>{next.ref}</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>{next.visit_name}</div>
            <div style={{ opacity: 0.92, marginBottom: 14 }}>{longDate(next.date)} · {clock12(next.time)}</div>
            {queuePos ? <div style={{ marginBottom: 10, fontWeight: 800 }}>دورك {ar(queuePos)}</div> : null}
            <Button variant="ghost" block onClick={() => navigate(`/pass/${next.id}`)}>كارت الحجز</Button>
            {next.date === today && !next.queue_no ? (
              <div style={{ marginTop: 8 }}>
                <Button block onClick={arrived}>وصلت العيادة</Button>
              </div>
            ) : null}
            <div className="row" style={{ gap: 8, marginTop: 8 }}>
              <Button variant="ghost" block className="btn-sm" onClick={() => setMoveOpen(true)}>تعديل الموعد</Button>
              <button className="icon-btn danger" onClick={() => setDeleteOpen(true)} aria-label="حذف الموعد">
                <Icon name="trash" size={17} />
              </button>
            </div>
          </div>
        ) : (
          <Card className="center">
            <div className="bold">لا يوجد موعد قادم</div>
            <div className="muted small">احجزي موعدك من الزر تحت</div>
          </Card>
        )}

        {reminder ? (
          <div className="notice" style={{ marginTop: 12 }}>
            <Icon name="bell" size={16} />
            {reminder} — التذكير متظبط.
          </div>
        ) : null}

        <div style={{ marginTop: 14 }}>
          <Button block onClick={() => navigate('/booking')}><Icon name="plus" size={16} />حجز موعد جديد</Button>
        </div>

        <SectionTitle meta={countAr(rows.length, 'موعد واحد', 'موعدان', 'مواعيد', 'موعداً')}>كل مواعيدي</SectionTitle>
        <div className="stack">
          {rows.map((row) => (
            <Card key={row.id} className="tight" onClick={() => navigate(`/pass/${row.id}`)}>
              <div className="row-between">
                <div>
                  <div className="bold">{row.visit_name}</div>
                  <div className="muted small">{longDate(row.date)} · {clock12(row.time)}</div>
                </div>
                <StatusChip status={row.status} />
              </div>
            </Card>
          ))}
          {rows.length === 0 ? <Card className="center muted">لا توجد مواعيد بعد</Card> : null}
        </div>

        {/* الكارت للحجز الحالي بس — لما الزيارة تخلص بيختفي من صفحتها */}
        {next ? (
          <>
            <SectionTitle>كارت الحجز</SectionTitle>
            <Card>
              {patient ? <PatientCardView
                clinic={clinic}
                patient={patient}
                next={{
                  visit_name: next.visit_name,
                  date: next.date,
                  time: next.time,
                  ref: next.ref,
                  status: STATUS_LABEL[next.status],
                }}
              /> : null}
            </Card>
          </>
        ) : null}

        <div style={{ marginTop: 16 }}>
          <Button variant="ghost" block onClick={() => setPasswordOpen(true)}>تغيير كلمة السر</Button>
        </div>
        <div className="center" style={{ marginTop: 18 }}>
          {clinic.address.trim() ? (
            <div className="muted tiny" style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="pin" size={14} />
              {clinic.address}
            </div>
          ) : null}
          {clinic.phone.trim() ? (
            <div className="muted tiny" style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="phone" size={14} />
              <span dir="ltr">{formatPhone(clinic.phone)}</span>
            </div>
          ) : null}
        </div>
      </div>

      <Sheet open={deleteOpen} onClose={() => setDeleteOpen(false)} title="حذف الموعد">
        <div className="stack">
          <div className="muted small">{next ? `${next.visit_name} · ${longDate(next.date)} · ${clock12(next.time)} · ${next.ref}` : ''}</div>
          <div className="notice"><Icon name="alert" size={16} />الحذف بيلغي الحجز ويفضّي الوقت لحد تاني.</div>
          <Button block onClick={async () => {
            if (!next) return;
            await bookingsRepo.cancel(next.id);
            setDeleteOpen(false);
            toast('تم حذف الموعد');
            await load();
          }}>احذفي الموعد</Button>
          <Button variant="ghost" block onClick={() => setDeleteOpen(false)}>رجوع</Button>
        </div>
      </Sheet>

      <Sheet open={moveOpen} onClose={() => setMoveOpen(false)} title="تعديل الموعد">
        {next ? <MoveBooking booking={next} onDone={async () => { setMoveOpen(false); await load(); }} /> : null}
      </Sheet>

      <Sheet open={passwordOpen} onClose={() => setPasswordOpen(false)} title="تغيير كلمة السر">
        <ChangePassword onSaved={() => { setPasswordOpen(false); toast('تم تغيير كلمة السر'); }} />
      </Sheet>
    </div>
  );
}

/** تأجيل الموعد: نفس رقم الحجز، يوم ووقت جديدين من المواعيد المتاحة. */
function MoveBooking({ booking, onDone }: { booking: BookingRow; onDone: () => Promise<void> }) {
  const [days, setDays] = useState<Array<{ date: string; free: number; total: number }>>([]);
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<Array<{ time: string; full: boolean }>>([]);
  const [time, setTime] = useState('');
  const [error, setError] = useState('');
  const [monthOpen, setMonthOpen] = useState(false);
  const toast = useToast();

  useEffect(() => {
    slotsRepo.nextOpenDays(5, booking.visit_type_id).then((list) => { setDays(list); setDate(list[0]?.date ?? ''); });
  }, [booking.visit_type_id]);
  useEffect(() => {
    if (!date) return;
    slotsRepo.forDate(date, booking.visit_type_id).then((result) => {
      setSlots(result.slots);
      setTime(result.slots.find((slot) => !slot.full)?.time ?? '');
    });
  }, [date, booking.visit_type_id]);

  return (
    <div className="stack">
      <DayStrip
        date={date}
        weekStart={startOfWeek(date)}
        counts={Object.fromEntries(days.filter((day) => day.free > 0).map((day) => [day.date, 1]))}
        onPick={setDate}
        onShiftWeek={(step) => setDate(addDays(date, step))}
        onShiftMonth={(delta) => setDate(shiftMonth(date, delta))}
        onMonthOpen={() => setMonthOpen(true)}
      />
      <div className="wrap">
        {slots.map((slot) => (
          <button
            key={slot.time}
            className={`slot ${time === slot.time ? 'active' : ''} ${slot.full ? 'blocked' : ''}`}
            disabled={slot.full}
            onClick={() => setTime(slot.time)}
          >
            {clock12(slot.time)}
          </button>
        ))}
      </div>
      <Sheet open={monthOpen} onClose={() => setMonthOpen(false)} title="اختاري يوماً">
        <MonthGrid value={date} onPick={(day) => { setDate(day); setMonthOpen(false); }} />
      </Sheet>
      {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
      <Button block disabled={!date || !time} onClick={async () => {
        setError('');
        try {
          await bookingsRepo.reschedule(booking.id, date, time, 'patient', { pending: true });
          toast('تم تأجيل الموعد');
          await onDone();
        } catch (err) { setError((err as Error).message); }
      }}>تأكيد التأجيل</Button>
    </div>
  );
}

function ChangePassword({ onSaved }: { onSaved: () => void }) {
  const { session } = useApp();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  return (
    <div className="stack">
      <Field label="كلمة السر الجديدة" value={value} onChange={setValue} type="password" eye placeholder="٤ أرقام أو أكثر" />
      {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
      <Button block onClick={async () => {
        if (value.length < 4) { setError('كلمة السر ٤ أرقام أو أكثر'); return; }
        await usersRepo.setPassword(session.userId, value);
        onSaved();
      }}>حفظ</Button>
    </div>
  );
}
