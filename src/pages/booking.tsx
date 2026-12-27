import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useAppOptional } from '../App';
import { bookingsRepo, clinicRepo, itemsRepo, patientsRepo, slotsRepo, usersRepo, visitTypesRepo, whatsapp } from '../data/repo';
import { STATUS_LABEL, type BookingRow, type Clinic, type LineItem, type Patient, type PatientRow, type VisitType } from '../data/types';
import { navigate } from '../router';
import { Button, Card, Field, Header, QrImage, SectionTitle, StatusChip, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { formatPhone } from '../data/repo';
import { BookingEditorSheet, PriceBlock } from '../ui/booking-editor';
import { PatientCardView } from '../ui/patient-card';
import { ar, clock12, longDate, money, shortDate, toLatin, todayISO } from '../lib/format';

export function BookingPage({ guest = false }: { guest?: boolean }) {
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
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState<Array<{ time: string; booked: number; capacity: number; full: boolean }>>([]);
  const [open, setOpen] = useState(true);
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<PatientRow[]>([]);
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
  }

  useEffect(() => {
    (async () => {
      const list = await visitTypesRepo.list();
      setTypes(list);
      if (list[0]) setTypeId(list[0].id);
      if (isPatient && session?.patientId) {
        const patient = await patientsRepo.get(session.patientId);
        if (patient) { setPatientId(patient.id); setPatientName(patient.name); setPatientPhone(patient.phone); }
      }
    })();
  }, [isPatient, session?.patientId]);

  useEffect(() => {
    if (!typeId) return;
    (async () => {
      // كل الأيام بتتعرض، مش بس اللي فيها مواعيد فاضية
      const next = await slotsRepo.upcomingDays(14, typeId);
      setDays(next);
      const firstFree = next.find((day) => day.free > 0);
      setDate(firstFree?.date ?? next[0]?.date ?? '');
    })();
  }, [typeId]);

  useEffect(() => {
    if (!date || !typeId) return;
    (async () => {
      const result = await slotsRepo.forDate(date, typeId);
      setOpen(result.open);
      setSlots(result.slots);
      setTime(result.slots.find((slot) => !slot.full)?.time ?? '');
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
      const bookingId = await bookingsRepo.create({
        patient_id: id, visit_type_id: typeId, date, time, notes,
        source: isPatient ? 'patient' : guest ? 'guest' : 'staff',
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
              <span className="field-label">ابحث برقم الموبايل أو رقم الملف</span>
              <span className="field-row">
                <input value={lookup} onChange={(event) => setLookup(event.target.value)} placeholder="01xxxxxxxxx أو ٩٩١٨" inputMode="tel" />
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

        <SectionTitle>نوع الزيارة</SectionTitle>
        <div className="wrap" style={{ justifyContent: 'flex-start' }}>
          {types.map((type) => (
            <button key={type.id} className={`seg-item ${typeId === type.id ? 'active' : ''}`} onClick={() => setTypeId(type.id)}>
              {type.name}
            </button>
          ))}
        </div>

        {types.length > 0 && days.length === 0 ? (
          <div className="notice" style={{ marginTop: 12 }}>
            <Icon name="alert" size={16} />
            لا توجد أيام فيها مواعيد متاحة خلال الشهر القادم. تواصلي مع العيادة — الغالب أن ساعات العمل غير محددة أو كل المواعيد محجوزة.
          </div>
        ) : null}

        <SectionTitle meta={`${ar(days.length)} يوم`}>التاريخ المتاح</SectionTitle>
        <div className="row" style={{ gap: 8, justifyContent: 'flex-start' }}>
          {days.map((day) => (
            <button
              key={day.date}
              className="card clickable"
              style={{
                flex: 1, padding: '10px 6px', borderRadius: 18, textAlign: 'center',
                background: date === day.date ? 'var(--rose)' : '#fff',
                color: date === day.date ? '#fff' : 'var(--ink)',
                border: `1px solid ${date === day.date ? 'var(--rose)' : 'var(--border)'}`,
              }}
              onClick={() => setDate(day.date)}
            >
              <div className="small" style={{ opacity: 0.85 }}>{longDate(day.date).split(' ')[0]}</div>
              <div className="bold">{shortDate(day.date)}</div>
            </button>
          ))}
        </div>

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
  );
}

export function PassPage({ id, guest = false }: { id: number; guest?: boolean }) {
  const app = useAppOptional();
  const session = app?.session ?? null;
  const canMoney = app?.canSeeMoney ?? false;
  const canEditPrices = app?.canEditPrices ?? false;
  const [booking, setBooking] = useState<BookingRow | null>(null);
  const [items, setItems] = useState<LineItem[]>([]);
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    const row = (await bookingsRepo.get(id)) ?? null;
    setBooking(row);
    setItems(await itemsRepo.forBooking(id));
    setClinic(await clinicRepo.get());
    if (row) setPatient((await patientsRepo.get(row.patient_id)) ?? null);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (!booking) return <div className="screen"><Card className="center muted">جارٍ التحميل…</Card></div>;

  return (
    <div>
      <Header
        title="كارت الحجز"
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
                status: STATUS_LABEL[booking.status],
              }}
            />
          </Card>
        ) : null}

        {canMoney ? (
          <Card>
            <PriceBlock price={booking.price} items={items} />
          </Card>
        ) : null}

        {!guest && session && session.role !== 'patient' ? (
          <div style={{ marginTop: 12 }}>
            <Button variant="soft" block onClick={async () => {
              const template = app?.clinic?.whatsapp_template ?? '';
              const message = whatsapp.bookingMessage(template, {
                'الاسم': booking.patient_name,
                'اليوم': longDate(booking.date),
                'الوقت': clock12(booking.time),
                'الرقم': ar(booking.ref),
              });
              window.open(whatsapp.link(booking.patient_phone, message), '_blank');
              await bookingsRepo.markConfirmationSent(id, session.role);
              await load();
              toast('تم إرسال التأكيد — الحجز بقى محجوز');
            }}>
              <Icon name="whatsapp" size={16} />إرسال تأكيد واتساب
            </Button>
          </div>
        ) : null}

        {canEditPrices && booking.status !== 'done' ? (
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
