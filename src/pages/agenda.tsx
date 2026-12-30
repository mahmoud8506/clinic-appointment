import { useCallback, useEffect, useRef, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { auditRepo, bookingsRepo, patientsRepo, queuePositions, slotsRepo, statsRepo, visitTypesRepo, waitingRepo, type WaitingRow } from '../data/repo';
import { buildCardCanvas, cardStatus, shareCard } from '../ui/patient-card';
import { DayActionsRow } from '../ui/day-actions';
import { fillMessage } from '../lib/message';
import { COUNTER_ORDER, STATUS_LABEL, type BookingRow, type BookingStatus } from '../data/types';
import { navigate } from '../router';
import { Button, Card, Chip, Header, RefBadge, SectionTitle, Sheet, Stat, StatusChip, useToast, Field } from '../ui/components';
import { Icon } from '../ui/icons';
import { openWhatsApp } from '../lib/whatsapp-open';
import { DayStrip, MonthGrid, shiftMonth, startOfWeek } from '../ui/day-strip';
import { ar, addDays, clock12, countNoun, longDate, MONTHS, parseISO, shortDate, todayISO, WEEKDAYS } from '../lib/format';

export function TodayPage() {
  const { can, canSeeMoney, clinic, session } = useApp();
  const only = new URLSearchParams(location.hash.split('?')[1] ?? '').get('only');
  const [filter, setFilter] = useState<'all' | 'soon' | BookingStatus>(
    only === 'arrived' || only === 'waiting' ? 'arrived'
      : only === 'soon' ? 'soon'
      : only === 'in_room' ? 'in_room'
      : only === 'done' ? 'done'
      : only === 'pending' ? 'pending'
      : only === 'booked' ? 'booked'
      : 'all');
  const soonStatuses: BookingStatus[] = ['booked', 'pending'];
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [stats, setStats] = useState<{ all: number; arrived: number; waiting: number; revenue: number; visits: number; byStatus: Record<string, number> }>({ all: 0, arrived: 0, waiting: 0, revenue: 0, visits: 0, byStatus: {} });
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [monthOpen, setMonthOpen] = useState(false);
  // تعديل/حذف موعد: قائمة إجراءات على الكارت، ونموذج تعديل، وتأكيد حذف
  const [actions, setActions] = useState<BookingRow | null>(null);
  const [edit, setEdit] = useState<BookingRow | null>(null);
  const [askDelete, setAskDelete] = useState<BookingRow | null>(null);
  const [types, setTypes] = useState<Array<{ id: number; name: string; minutes: number }>>([]);
  const [editType, setEditType] = useState(0);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editSlots, setEditSlots] = useState<Array<{ time: string; booked: number; capacity: number; full: boolean }>>([]);
  const [editMonthOpen, setEditMonthOpen] = useState(false);
  // ترتيب الدور جوه مجموعة «وصلت العيادة»: نفس مسار الحفظ اللي في قائمة الانتظار
  const [arrDrag, setArrDrag] = useState<number | null>(null);
  const [arrOrder, setArrOrder] = useState<number[] | null>(null);
  const arrOrderRef = useRef<number[]>([]);
  const arrRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [editCounts, setEditCounts] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  // تذكير مواعيد بكرة: الرسالة بتتفتح في واتساب وهو اللي يبعتها
  const [tomorrowRows, setTomorrowRows] = useState<BookingRow[]>([]);
  const [remindOpen, setRemindOpen] = useState(false);
  const canEdit = can('today', 'edit');
  const toast = useToast();

  const load = useCallback(async () => {
    setBookings(await bookingsRepo.byDate(date));
    setStats(await statsRepo.day(date));
  }, [date]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const first = `${date.slice(0, 7)}-01`;
    const last = new Date(parseISO(first).getFullYear(), parseISO(first).getMonth() + 1, 0).getDate();
    bookingsRepo.countsBetween(first, addDays(first, last - 1)).then(setCounts);
  }, [date, bookings.length]);

  useEffect(() => {
    visitTypesRepo.list().then((rows) => setTypes(rows.map((row) => ({ id: row.id, name: row.name, minutes: row.minutes }))));
  }, []);

  useEffect(() => {
    bookingsRepo.byDate(addDays(today, 1)).then((rows) => setTomorrowRows(rows.filter((row) => row.status !== 'cancelled')));
  }, [today, bookings.length]);

  /** نص التذكير من القالب اللي في «الحجز والتواصل»، بنفس رموز {الاسم} و{الوقت}. */
  function messageData(row: BookingRow) {
    return {
      patient: row.patient_name,
      clinic: clinic.name || 'العيادة',
      doctor: `${clinic.doctor_title} ${clinic.doctor_name}`.trim(),
      phone: clinic.phone || '',
      date: longDate(row.date),
      time: clock12(row.time),
      visit: row.visit_name,
      ref: row.ref,
    };
  }

  function reminderMessage(row: BookingRow): string {
    return fillMessage(clinic.whatsapp_reminder || '', messageData(row));
  }

  function startArrDrag(event: React.PointerEvent<HTMLButtonElement>, id: number) {
    event.preventDefault();
    event.stopPropagation();
    const ids = arrivedIds.slice();
    arrOrderRef.current = ids;
    setArrOrder(ids);
    setArrDrag(id);
  }

  useEffect(() => {
    if (arrDrag === null) return;
    const move = (event: PointerEvent) => {
      const current = arrOrderRef.current;
      const from = current.indexOf(arrDrag);
      if (from < 0) return;
      let to = from;
      current.forEach((id, index) => {
        const element = arrRefs.current[id];
        if (!element) return;
        const box = element.getBoundingClientRect();
        if (event.clientY >= box.top && event.clientY <= box.bottom) to = index;
      });
      if (to === from) return;
      const nextOrder = [...current];
      nextOrder.splice(from, 1);
      nextOrder.splice(to, 0, arrDrag);
      arrOrderRef.current = nextOrder;
      setArrOrder(nextOrder);
    };
    const drop = async () => {
      const ids = arrOrderRef.current;
      const inRoomRow = bookings.find((row) => row.status === 'in_room');
      setArrDrag(null);
      setArrOrder(null);
      try {
        await bookingsRepo.reorderQueue(date, [...(inRoomRow ? [inRoomRow.id] : []), ...ids], session?.name);
        toast('تم ترتيب الدور');
      } catch (err) {
        toast((err as Error).message);
      }
      await load();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop);
    };
  }, [arrDrag, date, bookings, session?.name, toast, load]);

  /** تأكيد الحجز: بيتبعت نص التأكيد وكارت الحجز في واتساب، والحجز يبقى «محجوز». */
  async function confirmBooking(row: BookingRow) {
    if (!row.patient_phone) { toast('مفيش رقم موبايل للمريضة — ضيفيه من ملفها الأول'); return; }
    const message = fillMessage(clinic.whatsapp_template || '', messageData(row));
    // التأكيد بيتحفظ الأول، والكارت والرسالة بيتبنوا بعده بالحالة الجديدة
    await bookingsRepo.setStatus(row.id, 'booked');
    const fresh = (await bookingsRepo.get(row.id)) ?? { ...row, status: 'booked' as BookingRow['status'] };
    try {
      const patient = await patientsRepo.get(fresh.patient_id);
      if (patient) {
        const canvas = await buildCardCanvas(clinic, patient, {
          visit_name: fresh.visit_name, date: fresh.date, time: fresh.time, ref: fresh.ref,
          status: cardStatus(fresh.status),
        });
        await shareCard(canvas, patient, message, fresh.patient_phone);
      } else {
        openWhatsApp(fresh.patient_phone, message);
      }
    } catch {
      openWhatsApp(fresh.patient_phone, message);
    }
    await auditRepo.add(session?.name || 'staff', 'تأكيد حجز', 'booking', String(row.id), row.patient_name);
    toast('الحجز اتأكد');
    await load();
  }

  async function sendReminder(row: BookingRow) {
    const message = reminderMessage(row);
    if (!message.trim()) { toast('اكتب رسالة التذكير من «الحجز والتواصل» الأول'); return; }
    openWhatsApp(row.patient_phone ?? '', message);
    await auditRepo.add(session?.name || 'staff', 'إرسال تذكير واتساب', 'booking', String(row.id), `${row.patient_name} · ${row.date}`);
    toast('الرسالة اتفتحت في واتساب');
  }

  useEffect(() => {
    if (!edit) return;
    slotsRepo.forDate(editDate, editType).then((result) => {
      setEditSlots(result.slots);
      if (!result.slots.some((slot) => slot.time === editTime)) setEditTime(result.slots.find((slot) => !slot.full)?.time ?? '');
    });
  }, [edit, editDate, editType]);

  function openEdit(booking: BookingRow) {
    setActions(null);
    setEdit(booking);
    setEditType(Number(booking.visit_type_id));
    setEditDate(booking.date);
    setEditTime(booking.time);
    setEditNotes(booking.notes ?? '');
  }

  // شريط الأيام في شيت التعديل: نفس شريط الحجز، والأيام اللي فيها مواعيد بنقطة
  useEffect(() => {
    if (!edit) return;
    const first = `${editDate.slice(0, 7)}-01`;
    const last = new Date(parseISO(first).getFullYear(), parseISO(first).getMonth() + 1, 0).getDate();
    bookingsRepo.countsBetween(first, addDays(first, last - 1)).then(setEditCounts);
  }, [edit, editDate]);

  async function saveEdit() {
    if (!edit) return;
    setSaving(true);
    try {
      await bookingsRepo.reschedule(edit.id, editDate, editTime, 'staff', { visit_type_id: editType, notes: editNotes });
      toast('تم تعديل الموعد');
      setEdit(null);
      await load();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!askDelete) return;
    setSaving(true);
    try {
      await bookingsRepo.remove(askDelete.id, 'staff');
      toast('تم حذف الموعد');
      setAskDelete(null);
      await load();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  /** الخطوة الجاية في الدور: حضور ← دخول الكشف ← خلصت. */
  function nextStep(booking: BookingRow): { label: string; tone: string } | null {
    if (booking.status === 'pending' || booking.status === 'booked') return { label: 'حضور', tone: 'green' };
    if (booking.status === 'arrived') return { label: 'دخول الكشف', tone: 'blue' };
    if (booking.status === 'in_room') return { label: 'خلصت', tone: 'grey' };
    return null;
  }

  async function advance(booking: BookingRow) {
    try {
      if (booking.status === 'pending' || booking.status === 'booked') {
        const number = await bookingsRepo.arrive(booking.id);
        toast(`تم تسجيل الحضور · دور ${ar(number)}`);
      } else if (booking.status === 'arrived') {
        // اللي في الكشف بيخلص أول ما اللي بعده يدخل — نفس قاعدة قائمة الانتظار
        const inRoom = bookings.find((row) => row.status === 'in_room');
        if (inRoom) await bookingsRepo.complete(inRoom.id);
        await bookingsRepo.moveToRoom(booking.id);
        toast(inRoom ? 'دخلت الكشف، واللي كان قبله خلص' : 'دخلت الكشف');
      } else if (booking.status === 'in_room') {
        await bookingsRepo.complete(booking.id);
        toast('خلصت الزيارة');
      }
      await load();
    } catch (err) {
      toast((err as Error).message);
    }
  }

  async function arrive(id: number) {
    const number = await bookingsRepo.arrive(id);
    toast(`تم تسجيل الحضور · دور ${ar(number)}`);
    await load();
  }

  // One set drives the counters, the chips and the list: what he counts is what he sees.
  // كل حجز داخل في العدّاد بتاع حالته، فمجموع الحالات = إجمالي اليوم بالظبط
  const scoped = bookings;
  // رقم الدور اللي بيتعرض = ترتيب الطابور الحالي، نفس الرقم اللي في قائمة الانتظار
  const bookingPositions = queuePositions(bookings);
  const GROUP_ORDER: BookingStatus[] = ['pending', 'booked', 'arrived', 'in_room', 'done', 'cancelled'];
  const positions = queuePositions(bookings);
  const arrivedRows = bookings.filter((row) => row.status === 'arrived');
  const arrivedIds = (arrOrder ?? [...arrivedRows]
    .sort((a, b) => (positions.get(a.id) ?? 99) - (positions.get(b.id) ?? 99))
    .map((row) => row.id));
  const shown = filter === 'all'
    ? [...bookings].sort((a, b) => {
        const rank = (status: string) => {
          const key = status === 'confirmed' ? 'booked' : status === 'no_show' ? 'cancelled' : status;
          const at = GROUP_ORDER.indexOf(key as BookingStatus);
          return at < 0 ? GROUP_ORDER.length : at;
        };
        const d = rank(a.status) - rank(b.status);
        if (d !== 0) return d;
        // جوه «وصلت العيادة» الترتيب هو ترتيب الدور، مش الوقت
        if (rank(a.status) === GROUP_ORDER.indexOf('arrived')) {
          const ai = arrivedIds.indexOf(a.id);
          const bi = arrivedIds.indexOf(b.id);
          if (ai !== bi) return ai - bi;
        }
        return a.time < b.time ? -1 : 1;
      })
    : filter === 'soon'
      ? bookings.filter((booking) => soonStatuses.includes(booking.status))
      : bookings.filter((booking) => booking.status === filter);
  const arrivedCount = scoped.filter((booking) => ['arrived', 'in_room', 'done'].includes(booking.status)).length;
  const waitingCount = scoped.filter((booking) => ['arrived', 'in_room'].includes(booking.status)).length;
  // حالات قديمة في قواعد بيانات قديمة تتترجم للحالات الستة
  const norm = (status: string): BookingStatus =>
    status === 'confirmed' ? 'booked' : status === 'no_show' ? 'cancelled' : (status as BookingStatus);
  const statusCounts: Partial<Record<BookingStatus, number>> = {};
  for (const booking of scoped) {
    const key = norm(booking.status);
    statusCounts[key] = (statusCounts[key] ?? 0) + 1;
  }
  // الشريط: أربع خلايا بس، ومجموعهم = اليوم كله. و«اليوم N» عنوان فوقهم مش خانة.
  // الخلايا الأربعة: قيد التنفيذ، محجوز، وصلت العيادة، خلصت — و«في الكشف» مكانه قائمة الانتظار
  const pendingCount = statusCounts.pending ?? 0;
  const bookedCount = statusCounts.booked ?? 0;
  const arrivedCell = statusCounts.arrived ?? 0;
  const doneCell = statusCounts.done ?? 0;
  const inRoomCell = statusCounts.in_room ?? 0;
  const dayTotal = pendingCount + bookedCount + arrivedCell + inRoomCell + doneCell;
  const strip: Array<{ key: string; label: string; value: number; filter: 'all' | 'soon' | BookingStatus }> = [
    { key: 'pending', label: 'قيد التنفيذ', value: pendingCount, filter: 'pending' },
    { key: 'booked', label: 'محجوز', value: bookedCount, filter: 'booked' },
    { key: 'arrived', label: STATUS_LABEL.arrived, value: arrivedCell, filter: 'arrived' },
    { key: 'in_room', label: STATUS_LABEL.in_room, value: inRoomCell, filter: 'in_room' },
    { key: 'done', label: STATUS_LABEL.done, value: doneCell, filter: 'done' },
  ];
  // قائمة الانتظار: اليوم مليان → تتسجل هنا وتاخد أول ميعاد يفضى
  const [waiting, setWaiting] = useState<WaitingRow[]>([]);
  const [wName, setWName] = useState('');
  const [wPhone, setWPhone] = useState('');
  const [wNote, setWNote] = useState('');

  const loadWaiting = useCallback(async () => {
    setWaiting(await waitingRepo.list());
  }, []);

  useEffect(() => { loadWaiting().catch(() => undefined); }, [loadWaiting]);

  async function addWaiting() {
    if (!wName.trim()) { toast('اكتب اسم المريضة'); return; }
    await waitingRepo.add({ name: wName, phone: wPhone, note: wNote });
    setWName(''); setWPhone(''); setWNote('');
    toast('اتضافت لقائمة الانتظار');
    await loadWaiting();
  }

  /** أول ميعاد فاضي في اليوم ده: بنحجزها بيه على طول. */
  async function assignWaiting(row: WaitingRow) {
    if (!row.phone.trim()) { toast('ضيف رقم موبايلها الأول عشان ينفع نحجز'); return; }
    const types = await visitTypesRepo.list();
    const typeId = row.visit_type_id ?? types[0]?.id;
    if (!typeId) { toast('ضيف نوع زيارة من الإعدادات الأول'); return; }
    const day = await slotsRepo.forDate(date, typeId);
    const slot = day.slots.find((item) => !item.full);
    if (!slot) { toast('مفيش ميعاد فاضي في اليوم ده — جرّب يوم تاني'); return; }
    try {
      const existing = await patientsRepo.byPhone(row.phone.trim());
      const patientId = existing?.id ?? await patientsRepo.create({ name: row.name, phone: row.phone.trim() });
      const bookingId = await bookingsRepo.create({
        patient_id: patientId, visit_type_id: typeId, date, time: slot.time,
        notes: row.note, source: 'waiting', status: 'booked',
      });
      await waitingRepo.markBooked(row.id, bookingId);
      toast(`اتحجزت ${clock12(slot.time)}`);
      await loadWaiting();
      await load();
    } catch (error) {
      toast(error instanceof Error ? error.message : 'مش قادر أحجز');
    }
  }

  return (
    <div>
      <Header
        title={date === today ? 'مواعيد اليوم' : `مواعيد ${WEEKDAYS[parseISO(date).getDay()]}`}
        subtitle={`${longDate(date)}${clinic?.name ? ` · ${clinic.name}` : ''}`}
        onBack
        backTo="/dashboard"
        link={<button className="ag-ic" onClick={() => setMonthOpen(true)} aria-label="عرض الشهر"><Icon name="calendar" size={18} /></button>}
        actions={<HeaderActions />}
      />

      <div className="screen">
        <DayStrip
          date={date}
          weekStart={weekStart}
          counts={counts}
          onPick={setDate}
          onShiftWeek={(days) => setWeekStart(addDays(weekStart, days))}
          onShiftMonth={(delta) => { const next = shiftMonth(date, delta); setDate(next); setWeekStart(startOfWeek(next)); }}
          onMonthOpen={() => setMonthOpen(true)}
        />

        {/* سطر اليوم: نفس المكوّن اللي في الرئيسية */}
        <DayActionsRow date={date} total={dayTotal} />
        <div style={{ marginTop: 10 }}>
          <button className="btn-plain bold" onClick={() => navigate('/close')} style={{ color: 'var(--plum)' }}>
            <Icon name="alert" size={15} /> تقفيل اليوم — عدد الحضور والغياب والإيراد
          </button>
        </div>
        <div className="ag-stats-row five">
          {strip.map((cell) => (
            <button
              key={cell.key}
              className={`ag-stat ${filter === cell.filter ? 'active' : ''}`}
              onClick={() => setFilter(cell.filter)}
            >
              <b>{ar(cell.value)}</b><span>{cell.label}</span>
            </button>
          ))}
        </div>


        {/* «تذكير بكرة» في سطر لوحده تحت العدادات، عريض وواضح */}
        {tomorrowRows.length ? (
          <button className="remind-row" onClick={() => setRemindOpen(true)}>
            <Icon name="whatsapp" size={17} />
            <span>تذكير مواعيد بكرة ({ar(tomorrowRows.length)})</span>
          </button>
        ) : null}

        <div className="ag-list">
          {shown.map((booking, index) => {
            const arrived = ['arrived', 'in_room', 'done'].includes(booking.status);
            const prevStatus = index > 0 ? norm(shown[index - 1].status) : null;
            const startsGroup = filter === 'all' && norm(booking.status) !== prevStatus;
            return (
              <div key={booking.id}>
              {startsGroup ? (
                <SectionTitle meta={`${ar(shown.filter((row) => norm(row.status) === norm(booking.status)).length)}`}>
                  {STATUS_LABEL[norm(booking.status)]}
                </SectionTitle>
              ) : null}
              <div
                className={`ag-card st-${booking.status}${arrDrag === booking.id ? ' q-drag' : ''}`}
                ref={(element) => { arrRefs.current[booking.id] = element; }}
              >
                <div className="ag-row">
                <div className="ag-side">
                  <b>{clock12(booking.time)}</b>
                  {bookingPositions.has(booking.id) ? <span className="ag-q">دور {ar(bookingPositions.get(booking.id)!)}</span> : null}
                </div>
                <button className="ag-body" onClick={() => setActions(booking)}>
                  {/* الاسم اللي الزيارة له: فرد من العيلة لو الحجز باسمه، وتحته صاحبة الملف */}
                  <div className="ag-name">{booking.for_name || booking.patient_name}</div>
                  <div className="ag-type">
                    {booking.visit_name}
                    {booking.for_name ? ` · لـ: ${booking.patient_name}` : ''}
                  </div>
                  <div className="ag-tags">
                    {/* الغياب: علامة حمرا على الكارت تبان من بعيد في لستة اليوم */}
                    {booking.status === 'no_show' ? (
                      <span className="ag-miss" title="عدّى ساعتين من غير حضور">
                        <Icon name="alert" size={16} />
                      </span>
                    ) : null}
                    <StatusChip status={booking.status} />
                    <RefBadge value={booking.ref} />
                  </div>
                </button>
                {nextStep(booking) ? (
                  <button className={`ag-arrive ${nextStep(booking)!.tone}`} onClick={() => advance(booking)}>
                    {nextStep(booking)!.label}
                  </button>
                ) : null}
                {/* طلب لسه قيد التنفيذ: أيقونة واتس تفتح بيزنس برسالة التأكيد وكارت الحجز */}
                {booking.status === 'arrived' && canEdit ? (
                  <button className="ag-grip" onPointerDown={(event) => startArrDrag(event, booking.id)} aria-label="تغيير الدور">
                    <Icon name="grip" size={16} />
                  </button>
                ) : null}
                {booking.status === 'pending' && canEdit ? (
                  <button className="ag-wa" onClick={() => confirmBooking(booking)} aria-label="تأكيد الحجز وإرسال الكارت">
                    <Icon name="whatsapp" size={17} />
                  </button>
                ) : null}
                {/* السهم وحده بيفتح ملف المريضة — باقي الكارت مابيعملش حاجة */}
                <div className="ag-tools">
                  <button className="ag-open" onClick={() => navigate(`/patient/${booking.patient_id}`)} aria-label="فتح ملف المريضة">
                    <Icon name="back" size={16} />
                  </button>
                </div>
                </div>
              </div>
              </div>
            );
          })}
          {shown.length === 0 ? (
            <Card className="center muted">
              {filter === 'all' || filter === 'soon'
                ? 'لا توجد حجوزات في هذا اليوم'
                : `لا توجد حجوزات ${STATUS_LABEL[filter as BookingStatus]} في هذا اليوم`}
            </Card>
          ) : null}
        </div>

        <Sheet open={Boolean(actions)} onClose={() => setActions(null)} title={actions ? `الحجز ${actions.ref}` : ''}>
          <div className="stack">
            <div className="muted small">{actions?.patient_name} · {actions?.visit_name}</div>
            <Button variant="ghost" block onClick={() => { if (actions) { navigate(`/patient/${actions.patient_id}`); setActions(null); } }}>فتح ملف المريضة</Button>
            <Button variant="soft" block onClick={() => { if (actions) { navigate(`/pass/${actions.id}`); setActions(null); } }}>
              <Icon name="download" size={16} />كارت الحجز — مشاركة الصورة
            </Button>
            <Button variant="ghost" block onClick={async () => {
              if (!actions) return;
              const row = actions;
              setActions(null);
              const message = (clinic.whatsapp_reminder || '')
                .split('{الاسم}').join(row.patient_name)
                .split('{اليوم}').join(longDate(row.date))
                .split('{الوقت}').join(clock12(row.time))
                .split('{الساعة}').join(clock12(row.time))
                .split('{الرقم}').join(row.ref);
              if (!message.trim()) { toast('اكتب رسالة التذكير من «الحجز والتواصل» الأول'); return; }
              openWhatsApp(row.patient_phone ?? '', message);
            }}><Icon name="whatsapp" size={16} />إرسال تذكير</Button>
            {canEdit ? <Button block onClick={() => actions && openEdit(actions)}>تعديل الموعد</Button> : null}
            {canEdit ? <Button variant="ghost" block onClick={() => { if (actions) { setAskDelete(actions); setActions(null); } }}>حذف الموعد</Button> : null}
          </div>
        </Sheet>

        <Sheet open={Boolean(edit)} onClose={() => setEdit(null)} title="تعديل الموعد">
          <div className="stack">
            <div className="muted small">{edit?.patient_name}</div>
            <div>
              <div className="muted small" style={{ marginBottom: 6 }}>نوع الزيارة</div>
              <div className="wrap" style={{ justifyContent: 'flex-start' }}>
                {types.map((type) => (
                  <button key={type.id} className={`slot ${editType === type.id ? 'active' : ''}`} onClick={() => setEditType(type.id)}>{type.name}</button>
                ))}
              </div>
            </div>
            <div>
              <div className="muted small" style={{ marginBottom: 6 }}>اليوم</div>
              <DayStrip
                date={editDate}
                weekStart={startOfWeek(editDate)}
                counts={editCounts}
                onPick={setEditDate}
                onShiftWeek={(days) => setEditDate(addDays(editDate, days))}
                onShiftMonth={(delta) => setEditDate(shiftMonth(editDate, delta))}
                onMonthOpen={() => setEditMonthOpen(true)}
              />
            </div>
            <div>
              <div className="muted small" style={{ marginBottom: 6 }}>الوقت</div>
              <div className="wrap" style={{ justifyContent: 'flex-start' }}>
                {editSlots.filter((slot) => !slot.full || slot.time === editTime).map((slot) => (
                  <button key={slot.time} className={`slot ${editTime === slot.time ? 'active' : ''}`} onClick={() => setEditTime(slot.time)}>{clock12(slot.time)}</button>
                ))}
              </div>
            </div>
            <Field label="ملاحظات (اختياري)" value={editNotes} onChange={setEditNotes} placeholder="مثال: أول زيارة" />
            <Button block onClick={saveEdit} disabled={saving || !editTime}>{saving ? 'جارٍ الحفظ…' : 'حفظ التعديل'}</Button>
          </div>
        </Sheet>

        <Sheet open={editMonthOpen} onClose={() => setEditMonthOpen(false)} title="اختاري يوماً">
          <MonthGrid value={editDate} onPick={(day) => { setEditDate(day); setEditMonthOpen(false); }} />
        </Sheet>

        <Sheet open={remindOpen} onClose={() => setRemindOpen(false)} title="تذكير مواعيد بكرة">
          <div className="stack">
            <div className="muted small">
              {longDate(addDays(today, 1))} · {ar(tomorrowRows.length)} موعد. الرسالة بتتفتح في واتساب وانت اللي تبعتها.
            </div>
            {tomorrowRows.map((row) => (
              <div key={row.id} className="row-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                <div>
                  <div className="bold small">{row.patient_name}</div>
                  <div className="muted tiny">{clock12(row.time)} · {row.visit_name}</div>
                </div>
                <button className="btn-plain bold" onClick={() => sendReminder(row)}>إرسال</button>
              </div>
            ))}
            {tomorrowRows.length === 0 ? <div className="muted small center">مفيش مواعيد بكرة</div> : null}
          </div>
        </Sheet>

        <Sheet open={Boolean(askDelete)} onClose={() => setAskDelete(null)} title="حذف الموعد">
          <div className="stack">
            <div className="muted small">
              {askDelete ? `${askDelete.patient_name} · ${askDelete.date} ${clock12(askDelete.time)} · ${askDelete.ref}` : ''}
            </div>
            <div className="notice"><Icon name="alert" size={16} />الحذف بيشيل الموعد ويفضّي الوقت. الزيارة لو اتسجلت بتفضل في ملف المريضة.</div>
            <Button block onClick={confirmDelete} disabled={saving}>{saving ? 'جارٍ الحذف…' : 'احذف الموعد'}</Button>
            <Button variant="ghost" block onClick={() => setAskDelete(null)}>رجوع</Button>
          </div>
        </Sheet>

        <Sheet open={monthOpen} onClose={() => setMonthOpen(false)} title="اختر يوماً">
          <MonthGrid value={date} onPick={(day) => { setDate(day); setWeekStart(startOfWeek(day)); setMonthOpen(false); }} />
        </Sheet>

        <SectionTitle meta={waiting.length ? `${ar(waiting.length)} في الانتظار` : 'اليوم مليان؟ سجّلها هنا'}>قائمة الانتظار</SectionTitle>
        <Card>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 140px' }}>
              <Field label="اسم المريضة" value={wName} onChange={setWName} placeholder="الاسم" />
            </div>
            <div style={{ flex: '1 1 140px' }}>
              <Field label="الموبايل" value={wPhone} onChange={(value) => setWPhone(value.replace(/[^\d+]/g, ''))} placeholder="01xxxxxxxxx" inputMode="tel" />
            </div>
          </div>
          <div style={{ marginTop: 8 }}>
            <Field label="ملاحظة (اختياري)" value={wNote} onChange={setWNote} placeholder="مثال: تفضل الصبح" />
          </div>
          <div style={{ marginTop: 10 }}>
            <Button variant="ghost" block onClick={addWaiting}>ضيف لقائمة الانتظار</Button>
          </div>
        </Card>
        {waiting.length ? (
          <div className="stack" style={{ marginTop: 8 }}>
            {waiting.map((row) => (
              <Card key={row.id}>
                <div className="row-between">
                  <div>
                    <div className="bold">{row.name}</div>
                    <div className="muted small">{row.phone || 'من غير رقم'}{row.note ? ` · ${row.note}` : ''}</div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button className="chip chip-green" onClick={() => assignWaiting(row)}>أول ميعاد فاضي</button>
                    <button className="chip chip-muted" onClick={async () => { await waitingRepo.remove(row.id); await loadWaiting(); }}>شيل</button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : null}

        {!canSeeMoney ? (
          <div className="notice" style={{ marginTop: 14 }}>
            <Icon name="lock" size={16} />
            حساب السكرتيرة يعرض أجندة اليوم فقط، بدون أسعار أو إجماليات.
          </div>
        ) : null}
      </div>

</div>
  );
}

export function QueuePage() {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [busy, setBusy] = useState(false);
  /** ترتيب المسودة أثناء السحب: بيتحفظ لما الإيد تتشال. */
  const [order, setOrder] = useState<number[] | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const orderRef = useRef<number[]>([]);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const today = todayISO();
  const toast = useToast();
  const { session } = useApp();

  const load = useCallback(async () => setRows(await bookingsRepo.queueOf(today)), [today]);
  useEffect(() => { load(); }, [load]);

  const inRoom = rows.find((row) => row.status === 'in_room');
  const waiting = rows.filter((row) => row.status === 'arrived');
  const positions = queuePositions(rows);
  const current = inRoom ?? waiting[0];
  const next = waiting.find((row) => row.id !== current?.id);

  const shownOrder = order ?? waiting.map((row) => row.id);
  const byId = new Map(waiting.map((row) => [row.id, row]));
  const orderedWaiting = shownOrder.map((id) => byId.get(id)).filter(Boolean) as BookingRow[];
  /** الرقم في القائمة بعد أي سحب: اللي في الكشف رقمه 1، والباقي وراه بالترتيب. */
  const numberFor = (id: number) => (inRoom ? 2 : 1) + shownOrder.indexOf(id);

  async function completeCurrent() {
    // «تمت الزيارة» لللي في الكشف بس — اللي لسه مستنية دورها ما تتقفلش بالغلط
    if (!current || current.status !== 'in_room') return;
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

  function startDrag(event: React.PointerEvent<HTMLButtonElement>, id: number) {
    event.preventDefault();
    event.stopPropagation();
    const nextOrder = waiting.map((row) => row.id);
    orderRef.current = nextOrder;
    setOrder(nextOrder);
    setDragId(id);
  }

  useEffect(() => {
    if (dragId === null) return;
    const move = (event: PointerEvent) => {
      const current = orderRef.current;
      const from = current.indexOf(dragId);
      if (from < 0) return;
      let to = from;
      current.forEach((id, index) => {
        const element = rowRefs.current[id];
        if (!element) return;
        const box = element.getBoundingClientRect();
        if (event.clientY >= box.top && event.clientY <= box.bottom) to = index;
      });
      if (to === from) return;
      const nextOrder = [...current];
      nextOrder.splice(from, 1);
      nextOrder.splice(to, 0, dragId);
      orderRef.current = nextOrder;
      setOrder(nextOrder);
    };
    const drop = async () => {
      const ids = orderRef.current;
      setDragId(null);
      setOrder(null);
      try {
        await bookingsRepo.reorderQueue(today, [...(inRoom ? [inRoom.id] : []), ...ids], session.name);
        toast('تم ترتيب الطابور');
      } catch (err) {
        toast((err as Error).message);
      }
      await load();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', drop);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', drop);
    };
  }, [dragId, today, inRoom, session.name, toast, load]);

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
              }}>{ar(positions.get(current.id) ?? 1)}</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>{current.patient_name}</div>
            <div style={{ opacity: 0.9, marginBottom: 14 }}>
              {current.visit_name} · {clock12(current.time)} · {inRoom ? 'في الكشف' : 'في الانتظار — لسه ما دخلتش'}
            </div>
            <div className="row" style={{ gap: 10 }}>
              {inRoom ? (
                <>
                  <Button variant="ghost" block onClick={completeCurrent} disabled={busy}>تمت الزيارة</Button>
                  <button
                    onClick={callNext}
                    style={{
                      flex: 1, height: 54, borderRadius: 18, border: '1px solid rgba(255,255,255,0.6)',
                      color: '#fff', fontWeight: 800, background: 'rgba(255,255,255,0.12)',
                    }}
                  >
                    <span style={{ whiteSpace: 'nowrap' }}>التالي{next ? `: ${ar(positions.get(next.id) ?? 2)}` : ''}</span>
                  </button>
                </>
              ) : (
                <Button variant="ghost" block onClick={callNext} disabled={busy}>ابدأ الزيارة</Button>
              )}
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

        <SectionTitle meta="اسحب من المقبض ترتيبها زي ما تحب">التالي في الدور</SectionTitle>
        <div className="stack">
          {orderedWaiting.map((row) => (
            <div
              key={row.id}
              ref={(element) => { rowRefs.current[row.id] = element; }}
              className={`card tight q-row${dragId === row.id ? ' q-drag' : ''}`}
            >
              <div className="row-between">
                <span className="row" style={{ gap: 10 }}>
                  <button
                    className="q-handle"
                    aria-label={`اسحب ${row.patient_name}`}
                    onPointerDown={(event) => startDrag(event, row.id)}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Icon name="grip" size={20} />
                  </button>
                  <span style={{
                    minWidth: 54, height: 40, borderRadius: 14, display: 'grid', placeItems: 'center', fontWeight: 800,
                    background: 'var(--plum-bg)', color: 'var(--plum)', padding: '0 8px',
                  }}>دور {ar(numberFor(row.id))}</span>
                  <span onClick={() => navigate(`/patient/${row.patient_id}`)}>
                    <span className="bold" style={{ display: 'block' }}>{row.patient_name}</span>
                    <span className="muted small">{row.visit_name} · حضرت {clock12(row.time)}</span>
                  </span>
                </span>
                <Chip tone="plum">في الانتظار</Chip>
              </div>
            </div>
          ))}
          {rows.length === 0 ? <Card className="center muted">لم يسجل أحد حضوره بعد</Card> : null}
          {rows.length > 0 && !current ? <Card className="center muted">لا يوجد أحد في الانتظار</Card> : null}
        </div>
      </div>
    </div>
  );
}
