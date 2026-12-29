import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useAppOptional } from '../App';
import { bookingsRepo, clinicRepo, familyRepo, patientsRepo, patientsRepoExtra, slotsRepo, usersRepo, visitTypesRepo, whatsapp } from '../data/repo';
import { STATUS_LABEL, type BookingRow, type Clinic, type Patient, type PatientRow, type VisitType } from '../data/types';
import { navigate } from '../router';
import { Button, Card, Field, Header, QrImage, SectionTitle, StatusChip, useToast, Sheet } from '../ui/components';
import { Icon } from '../ui/icons';
import { formatPhone } from '../data/repo';
import { BookingEditorSheet } from '../ui/booking-editor';
import { PatientCardView, buildCardCanvas, cardStatus, downloadCard } from '../ui/patient-card';
import { MoveBooking } from './portal';
import { fillMessage } from '../lib/message';
import { ar, addDays, clock12, longDate, money, parseISO, shortDate, toLatin, todayISO } from '../lib/format';
import { openWhatsApp } from '../lib/whatsapp-open';
import { DayStrip, MonthGrid, shiftMonth, startOfWeek } from '../ui/day-strip';

export function BookingPage({ guest = false, patient = 0 }: { guest?: boolean; patient?: number }) {
  const app = useAppOptional();
  const session = app?.session ?? null;
  const isPatient = session?.role === 'patient';
  const [patientId, setPatientId] = useState<number | null>(isPatient ? session.patientId : null);
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [lookup, setLookup] = useState('');
  const [miss, setMiss] = useState(false);
  const [types, setTypes] = useState<VisitType[]>([]);
  const [typeId, setTypeId] = useState<number | null>(null);
  const [days, setDays] = useState<Array<{ date: string; free: number; total: number }>>([]);
  // أقرب موعد متاح: أول يوم فيه وقت فاضي، وأول وقت فاضي فيه
  const [nearest, setNearest] = useState<{ date: string; time: string } | null>(null);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(todayISO()));
  const [monthOpen, setMonthOpen] = useState(false);
  const [dayCounts, setDayCounts] = useState<Record<string, number>>({});
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<Array<{ time: string; booked: number; capacity: number; full: boolean }>>([]);
  const [open, setOpen] = useState(true);
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<PatientRow[]>([]);
  /** آخر زيارة للمريضة اللي اتختارت — بتظهر تحت اسمعها في «حجز سريع» */
  const [lastVisit, setLastVisit] = useState<{ date: string; visit_name: string; visit_type_id: number } | null>(null);
  /** الحجز باسم مين: فاضي = صاحبة الملف، أو اسم فرد من العيلة */
  const [forName, setForName] = useState('');
  const [family, setFamily] = useState<Array<{ id: number; name: string; relation: string }>>([]);
  const toast = useToast();

  // Live search while typing: name, file number or mobile.
  useEffect(() => {
    const term = lookup.trim();
    if (toLatin(term).length < 2) { setHits([]); return; }
    let alive = true;
    const timer = setTimeout(async () => {
      const rows = await patientsRepo.list({ search: term });
      if (alive) setHits(rows.slice(0, 5));
    }, 220);
    return () => { alive = false; clearTimeout(timer); };
  }, [lookup]);

  function pickPatient(row: PatientRow) {
    setPatientId(row.id);
    setPatientName(row.name);
    setPatientPhone(row.phone);
    setLookup('');
    setHits([]);
    setMiss(false);
    toast('تم اختيار الملف');
    // ملف قديم: بنجيب آخر زيارة بنوعها ونعرضها، ونختار نفس النوع لو لسه موجود
    patientsRepoExtra.lastVisit(row.id).then((visit) => {
      setLastVisit(visit);
      if (visit) setTypeId((current) => current ?? visit.visit_type_id);
    }).catch(() => setLastVisit(null));
  }

  useEffect(() => {
    if (!isPatient || !session?.patientId) return;
    familyRepo.list(session.patientId).then(setFamily).catch(() => setFamily([]));
  }, [isPatient, session?.patientId]);

  useEffect(() => {
    (async () => {
      const list = await visitTypesRepo.list();
      setTypes(list);
      if (list[0]) setTypeId(list[0].id);
      if (isPatient && session?.patientId) {
        const row = await patientsRepo.get(session.patientId);
        if (row) { setPatientId(row.id); setPatientName(row.name); setPatientPhone(row.phone); }
      }
    })();
  }, [isPatient, session?.patientId]);

  // الحجز من ملف المريضة: الاسم والموبايل والملف بيتحطوا لوحدهم من الملف
  useEffect(() => {
    if (!patient) return;
    (async () => {
      const row = await patientsRepo.get(patient);
      if (!row) return;
      setPatientId(row.id);
      setPatientName(row.name);
      setPatientPhone(row.phone);
      setLookup('');
      setMiss(false);
    })();
  }, [patient]);

  /** أقرب موعد متاح: أول يوم فيه فاضي، وأول وقت فاضي فيه. */
  const loadNearest = useCallback(async (list: Array<{ date: string; free: number }>, type = typeId) => {
    const day = list.find((item) => item.free > 0);
    if (!day || !type) { setNearest(null); return; }
    const result = await slotsRepo.forDate(day.date, type);
    const slot = result.slots.find((item) => !item.full);
    setNearest(slot ? { date: day.date, time: slot.time } : null);
  }, [typeId]);

  useEffect(() => {
    if (!typeId) return;
    (async () => {
      // كل الأيام بتتعرض، مش بس اللي فيها مواعيد فاضية
      const next = await slotsRepo.upcomingDays(14, typeId);
      setDays(next);
      const firstFree = next.find((day) => day.free > 0);
      setDate(firstFree?.date ?? next[0]?.date ?? '');
      await loadNearest(next);
    })();
  }, [typeId]);

  useEffect(() => {
    const first = `${date.slice(0, 7)}-01`;
    const last = new Date(parseISO(first).getFullYear(), parseISO(first).getMonth() + 1, 0).getDate();
    bookingsRepo.countsBetween(first, addDays(first, last - 1)).then(setDayCounts);
  }, [weekStart, date]);

  useEffect(() => {
    if (!date || !typeId) return;
    (async () => {
      const result = await slotsRepo.forDate(date, typeId);
      setOpen(result.open);
      setSlots(result.slots);
      setTime(result.slots.find((slot) => !slot.full)?.time ?? '');
      setWeekStart(startOfWeek(date));
    })();
  }, [date, typeId]);

  async function find() {
    setError('');
    const found = await patientsRepo.byPhoneOrFile(lookup.trim());
    if (found) {
      setPatientId(found.id);
      setPatientName(found.name);
      setPatientPhone(found.phone);
      setMiss(false);
      toast('تم العثور على الملف');
    } else {
      setPatientId(null);
      setPatientName('');
      setPatientPhone(lookup.replace(/\D/g, '').length >= 10 ? lookup : '');
      setMiss(true);
    }
  }

  /**
   * بعد أي رفض (زي «الموعد اكتمل» من نافذة تانية) بنقرأ اليوم من جديد:
   * الموعد اللي اتاخد يختفي من الشبكة والعدد يتصلح قدام الموظفة.
   */
  async function refreshSlots() {
    if (!date || !typeId) return;
    const result = await slotsRepo.forDate(date, typeId);
    setOpen(result.open);
    setSlots(result.slots);
    setTime((current) => (result.slots.some((slot) => slot.time === current && !slot.full)
      ? current
      : (result.slots.find((slot) => !slot.full)?.time ?? '')));
    const list = await slotsRepo.upcomingDays(14, typeId);
    setDays(list);
    await loadNearest(list);
    const first = `${date.slice(0, 7)}-01`;
    const last = new Date(parseISO(first).getFullYear(), parseISO(first).getMonth() + 1, 0).getDate();
    setDayCounts(await bookingsRepo.countsBetween(first, addDays(first, last - 1)));
  }

  async function confirm() {
    setError('');
    setBusy(true);
    try {
      if (!typeId || !date || !time) throw new Error('اختر نوع الزيارة والموعد');
      let id = patientId;
      if (!id) {
        if (!patientName.trim()) throw new Error('اكتب اسم المريضة');
        const cleaned = patientPhone.replace(/\s/g, '');
        if (!/^01\d{9}$/.test(cleaned)) throw new Error('اكتب رقم موبايل صحيح');
        const existing = await patientsRepo.byPhoneOrFile(cleaned);
        id = existing ? existing.id : await patientsRepo.create({ name: patientName.trim(), phone: cleaned });
        setPatientId(id);
      }
      // مريضة واحدة، حجز واحد في اليوم
      const already = await bookingsRepo.onDay(id, date);
      if (already) {
        if (isPatient || guest) {
          throw new Error(`عندك حجز يوم ${longDate(date)} الساعة ${clock12(already.time)} — تقدري تغيّري موعده بدل ما تحجزي تاني`);
        }
        toast(`ليها حجز في نفس اليوم · ${already.ref}`);
        navigate(`/pass/${already.id}`);
        return;
      }
      const bookingId = await bookingsRepo.create({
        patient_id: id, visit_type_id: typeId, date, time, notes,
        source: isPatient ? 'patient' : guest ? 'guest' : 'staff',
        for_name: forName,
      });
      if (guest) {
        const existingAccount = await usersRepo.forPatient(id);
        if (!existingAccount) {
          await usersRepo.create({
            role: 'patient', name: patientName.trim() || 'مريضة', username: patientPhone.replace(/\s/g, ''),
            password: String(Math.floor(1000 + Math.random() * 9000)), patient_id: id,
          });
        }
      }
      navigate(guest ? `/pass/${bookingId}?guest=1` : `/pass/${bookingId}`);
    } catch (err) {
      setError((err as Error).message);
      await refreshSlots();
    } finally {
      setBusy(false);
    }
  }

  const selectedType = types.find((type) => type.id === typeId);
  // Only free slots are offered: a taken slot is hidden, not shown greyed out.
  const freeSlots = slots.filter((slot) => !slot.full);
  const freeCount = freeSlots.length;

  return (
    <div>
      <Header
        title="حجز موعد جديد"
        onBack
        backTo={guest ? '/login' : isPatient ? '/portal' : '/today'}
        actions={app ? <HeaderActions /> : undefined}
      />
      <div className="screen fab-space">
        {!isPatient && !guest && !patientId ? (
          <>
            <div className="field">
              <span className="field-label">ابحث بالاسم أو الموبايل أو رقم الملف</span>
              <span className="field-row">
                <input value={lookup} onChange={(event) => setLookup(event.target.value)} placeholder="الاسم أو 01xxxxxxxxx أو ٩٩١٨" onKeyDown={(event) => { if (event.key === 'Enter') find(); }} />
                <button className="icon-btn plain" onClick={find} aria-label="بحث"><Icon name="search" size={18} /></button>
              </span>
            </div>
            {hits.length ? (
              <Card className="tight" style={{ padding: 4, marginTop: 8 }}>
                {hits.map((row) => (
                  <button
                    key={row.id}
                    className="row-between"
                    style={{ width: '100%', padding: '8px 6px', textAlign: 'start' }}
                    onClick={() => pickPatient(row)}
                  >
                    <span>
                      <span className="bold small" style={{ display: 'block' }}>{row.name}</span>
                      <span className="muted tiny">ملف {ar(row.file_no)} · {formatPhone(row.phone)}</span>
                    </span>
                    <Icon name="forward" size={16} />
                  </button>
                ))}
              </Card>
            ) : null}
            {lastVisit && patientId ? (
              <Card className="tight" style={{ marginTop: 10, background: '#fff9fb' }}>
                <div className="row-between">
                  <div>
                    <div className="muted tiny">آخر زيارة ليها</div>
                    <div className="bold small">{lastVisit.visit_name}</div>
                  </div>
                  <span className="muted small">{shortDate(lastVisit.date)}</span>
                </div>
              </Card>
            ) : null}
            {miss ? (
              <div className="notice" style={{ marginTop: 10 }}>
                <Icon name="alert" size={16} />
                لا يوجد ملف بهذا الرقم — اكتب الاسم لإنشاء ملف جديد مع الحجز.
              </div>
            ) : null}
            <div className="stack" style={{ marginTop: 12 }}>
              <Field label="اسم المريضة الكامل" value={patientName} onChange={setPatientName} placeholder="الاسم كما في البطاقة" />
              <Field label="رقم الهاتف" value={patientPhone} onChange={setPatientPhone} inputMode="tel" placeholder="01xxxxxxxxx" />
            </div>
          </>
        ) : !isPatient && guest && !patientId ? (
          <Card className="tight">
            <div className="stack">
              <Field label="اسم المريضة الكامل" value={patientName} onChange={setPatientName} placeholder="الاسم كما في البطاقة" />
              <Field label="رقم الهاتف" value={patientPhone} onChange={setPatientPhone} inputMode="tel" placeholder="01xxxxxxxxx" />
            </div>
          </Card>
        ) : (
          <Card className="tight">
            <div className="row-between">
              <div>
                <div className="bold">{patientName}</div>
                <div className="muted small">{patientPhone}</div>
              </div>
              {!isPatient ? (
                <button className="btn-plain" onClick={() => { setPatientId(null); setPatientName(''); setPatientPhone(''); setLookup(''); }}>تغيير</button>
              ) : null}
            </div>
          </Card>
        )}

        {types.length === 0 ? (
          <div className="notice" style={{ marginTop: 12 }}>
            <Icon name="alert" size={16} />
            لا توجد أنواع زيارة مضافة بعد، والحجز يحتاج نوعاً واحداً على الأقل. اطلبي من العيادة إضافته من الإعدادات ← أنواع الزيارة.
          </div>
        ) : null}

        {isPatient && family.length ? (
          <>
            <SectionTitle>الحجز باسم</SectionTitle>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <button className={`chip ${forName === '' ? 'chip-rose' : ''}`} onClick={() => setForName('')}>أنا</button>
              {family.map((member) => (
                <button
                  key={member.id}
                  className={`chip ${forName === member.name ? 'chip-plum' : ''}`}
                  onClick={() => setForName(member.name)}
                >{member.name}{member.relation ? ` — ${member.relation}` : ''}</button>
              ))}
            </div>
          </>
        ) : null}

        <SectionTitle>نوع الزيارة</SectionTitle>
        <div className="wrap" style={{ justifyContent: 'flex-start' }}>
          {types.map((type) => (
            <button key={type.id} className={`seg-item ${typeId === type.id ? 'active' : ''}`} onClick={() => setTypeId(type.id)}>
              {type.name}
            </button>
          ))}
        </div>

        {nearest ? (
          <div className="card tight" style={{ marginBottom: 12, background: '#fff4f8', borderColor: 'var(--plum)' }}>
            <div className="row-between">
              <div>
                <div className="muted tiny">أقرب موعد متاح</div>
                <div className="bold">{longDate(nearest.date)} · {clock12(nearest.time)}</div>
              </div>
              <Button className="btn-sm" onClick={() => {
                setDate(nearest.date);
                setWeekStart(startOfWeek(nearest.date));
                setTime(nearest.time);
              }}>خديه</Button>
            </div>
          </div>
        ) : null}

        <SectionTitle>التاريخ المتاح</SectionTitle>
        {/* نفس شريط صفحة المواعيد: الشهر فوق، والأسبوع تحته */}
        <DayStrip
          date={date}
          weekStart={weekStart}
          counts={dayCounts}
          onPick={setDate}
          onShiftWeek={(step) => setWeekStart(addDays(weekStart, step))}
          onShiftMonth={(delta) => { const next = shiftMonth(date, delta); setDate(next); setWeekStart(startOfWeek(next)); }}
          onMonthOpen={() => setMonthOpen(true)}
        />

        <SectionTitle meta={open ? (freeCount ? `${ar(freeCount)} متاحة` : 'لا يوجد متاح') : 'مغلق'}>الوقت المناسب</SectionTitle>
        {open ? (
          freeCount ? (
            <div className="wrap" style={{ justifyContent: 'flex-start' }}>
              {freeSlots.map((slot) => (
                <button
                  key={slot.time}
                  className={`slot ${time === slot.time ? 'active' : ''}`}
                  onClick={() => setTime(slot.time)}
                  title={`${ar(slot.capacity - slot.booked)} متاح`}
                >
                  {clock12(slot.time)}
                </button>
              ))}
            </div>
          ) : (
            <Card className="center muted">
              {date === todayISO() ? 'انتهى وقت المواعيد في هذا اليوم — اختر يوماً آخر' : 'كل المواعيد في هذا اليوم محجوزة — اختر يوماً آخر'}
            </Card>
          )
        ) : (
          <Card className="center muted">العيادة مغلقة في هذا اليوم — اختر يوماً آخر</Card>
        )}

        <div style={{ marginTop: 14 }}>
          <Field label="ملاحظات (اختياري)" value={notes} onChange={setNotes} placeholder="مثال: أول زيارة" />
        </div>

        <div className="booking-cta">
        <Card className="tight" style={{ marginTop: 12 }}>
          <div className="row" style={{ textAlign: 'center' }}>
            <div style={{ flex: 1 }}>
              <div className="muted tiny">الزيارة</div>
              <div className="bold small">{selectedType?.name ?? '—'}</div>
            </div>
            <div style={{ flex: 1, borderInline: '1px solid var(--line)' }}>
              <div className="muted tiny">اليوم</div>
              <div className="bold small">{date ? shortDate(date) : '—'}</div>
            </div>
            <div style={{ flex: 1 }}>
              <div className="muted tiny">الوقت</div>
              <div className="bold small" style={{ color: 'var(--rose)' }}>{time ? clock12(time) : '—'}</div>
            </div>
          </div>
        </Card>

        {error ? <div className="notice" style={{ marginTop: 12 }}><Icon name="alert" size={16} />{error}</div> : null}

        <div style={{ marginTop: 14 }}>
          <Button block onClick={confirm} disabled={busy || !typeId || !date || !time}>تأكيد الحجز وإصدار الكارت</Button>
        </div>
        <div className="muted tiny center" style={{ marginTop: 10 }}>
          الحجز ياخد رقم دور بالتسلسل يوم الحضور، والميعاد المكتمل يظهر مقفول.
        </div>
        </div>
      </div>
      <Sheet open={monthOpen} onClose={() => setMonthOpen(false)} title="اختر يوماً">
        <MonthGrid value={date} onPick={(day) => { setDate(day); setWeekStart(startOfWeek(day)); setMonthOpen(false); }} />
      </Sheet>
    </div>
  );
}

export function PassPage({ id, guest = false }: { id: number; guest?: boolean }) {
  const app = useAppOptional();
  const session = app?.session ?? null;
  // المريضة ما تشوفش أي سعر — السعر على جانب العيادة بس
  const canEditPrices = app?.canEditPrices ?? false;
  const [booking, setBooking] = useState<BookingRow | null>(null);
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [askSent, setAskSent] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    const row = (await bookingsRepo.get(id)) ?? null;
    setBooking(row);
    setClinic(await clinicRepo.get());
    if (row) setPatient((await patientsRepo.get(row.patient_id)) ?? null);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (!booking) return <div className="screen"><Card className="center muted">جارٍ التحميل…</Card></div>;

  return (
    <div>
      <Header
        title="زيارتك"
        actions={
          <button className="icon-btn plain" onClick={() => navigate(guest ? '/login' : session?.role === 'patient' ? '/portal' : '/today')} aria-label="إغلاق">
            <Icon name="close" size={20} />
          </button>
        }
      />
      <div className="screen">
        {/* نفس كارت المريضة بالظبط — هو اللي بيطبع وبيتمسح عند الاستقبال */}
        {clinic && patient ? (
          <Card>
            <div className="center" style={{ marginBottom: 8 }}>
              <div className="bold" style={{ fontSize: 18 }}>
                {booking.status === 'pending' ? 'حجزك قيد التنفيذ' : 'تم تأكيد حجزك'}
              </div>
              <div className="muted small">امسحي الكارت عند الاستقبال</div>
            </div>
            <PatientCardView
              clinic={clinic}
              patient={patient}
              next={{
                visit_name: booking.visit_name,
                date: booking.date,
                time: booking.time,
                ref: booking.ref,
                status: cardStatus(booking.status),
              }}
            />
          </Card>
        ) : null}

        {/* تحت الكارت: تغيير الموعد وحذفه — التنزيل والواتساب في صف الكارت نفسه */}
        {clinic && patient ? (
          <div className="row" style={{ gap: 8, marginTop: 12 }}>
            <Button variant="ghost" block className="btn-sm" onClick={() => setMoveOpen(true)}>تغيير الموعد</Button>
            <Button variant="ghost" block className="btn-sm" onClick={() => setDeleteOpen(true)}>
              <Icon name="trash" size={16} />حذف الموعد
            </Button>
          </div>
        ) : null}

        <Sheet open={deleteOpen} onClose={() => setDeleteOpen(false)} title="حذف الموعد">
          <div className="stack">
            <div className="muted small">{`${booking.visit_name} · ${longDate(booking.date)} · ${clock12(booking.time)} · ${booking.ref}`}</div>
            <div className="notice"><Icon name="alert" size={16} />الحذف بيلغي الحجز ويفضّي الوقت لحد تاني.</div>
            <Button block onClick={async () => {
              await bookingsRepo.cancel(booking.id);
              setDeleteOpen(false);
              toast('تم حذف الموعد');
              await load();
            }}>احذفي الموعد</Button>
            <Button variant="ghost" block onClick={() => setDeleteOpen(false)}>رجوع</Button>
          </div>
        </Sheet>

        <Sheet open={askSent} onClose={() => setAskSent(false)} title="اتبعتت الرسالة؟">
          <div className="stack">
            <div className="muted small">واتساب اتفتح بالرسالة والكارت. الحجز بيتحول «محجوز» لما تأكد إن الرسالة اتبعتت.</div>
            <Button block onClick={async () => {
              await bookingsRepo.markConfirmationSent(id, session?.role ?? 'staff');
              setAskSent(false);
              await load();
              toast('تم إرسال التأكيد — الحجز بقى محجوز');
            }}>أيوه، اتبعتت</Button>
            <Button variant="ghost" block onClick={() => setAskSent(false)}>لأ، لسه</Button>
          </div>
        </Sheet>

        <Sheet open={moveOpen} onClose={() => setMoveOpen(false)} title="تغيير الموعد">
          <MoveBooking booking={booking} onDone={async () => { setMoveOpen(false); await load(); }} />
        </Sheet>

        {!guest && session && session.role !== 'patient' ? (
          <div style={{ marginTop: 12 }}>
            <Button variant="soft" block onClick={async () => {
              const template = app?.clinic?.whatsapp_template ?? '';
              const message = fillMessage(template, {
                patient: booking.patient_name,
                clinic: app?.clinic?.name ?? '',
                doctor: `${app?.clinic?.doctor_title ?? ''} ${app?.clinic?.doctor_name ?? ''}`.trim(),
                phone: app?.clinic?.phone ?? '',
                date: longDate(booking.date),
                time: clock12(booking.time),
                visit: booking.visit_name,
                ref: booking.ref,
              });
              openWhatsApp(booking.patient_phone, message);
              // الحجز ما يبقاش «محجوز» غير لما الرسالة تتبعت فعلًا — فبنسأله
              setAskSent(true);
            }}>
              <Icon name="whatsapp" size={16} />إرسال تأكيد واتساب
            </Button>
          </div>
        ) : null}

        {/* تعديل نوع الزيارة والبنود للعيادة بس — مش على صفحة المريضة */}
        {canEditPrices && !guest && session?.role !== 'patient' && booking.status !== 'done' ? (
          <div style={{ marginTop: 12 }}>
            <Button variant="ghost" block onClick={() => setEditorOpen(true)}>
              <Icon name="edit" size={16} />تعديل نوع الزيارة أو إضافة بند
            </Button>
          </div>
        ) : null}

        {guest ? (
          <div className="notice" style={{ marginTop: 12 }}>
            <Icon name="alert" size={16} />
            اتعمل لك حساب على رقم موبايلك — العيادة هتبعتلك اسم المستخدم وكلمة السر على واتساب من ملفك، وبعدها تقدر تدخلي وتتابعي مواعيدك.
          </div>
        ) : null}

        <div style={{ marginTop: 14 }}>
          <Button variant="ghost" block onClick={() => navigate(guest ? '/guest' : '/booking')}>حجز موعد آخر</Button>
        </div>
        <div className="muted tiny center" style={{ marginTop: 12 }}>
          {guest
            ? 'احتفظي بكارت الحجز — امسحيه عند الاستقبال.'
            : 'الكارت موجود في التطبيق في أي وقت — امسحيه من «كارت الحجز».'}
        </div>
      </div>

      <BookingEditorSheet
        open={editorOpen}
        bookingId={id}
        onClose={() => setEditorOpen(false)}
        onChanged={load}
      />
    </div>
  );
}
