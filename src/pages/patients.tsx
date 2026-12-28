import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { patientsRepo, usersRepo, visitsRepo, bookingsRepo, whatsapp, itemsRepo, auditRepo, totalOf } from '../data/repo';
import { STATUS_LABEL, type BookingRow, type PatientRow, type VisitRow } from '../data/types';
import { navigate } from '../router';
import { Avatar, Button, Card, Chip, Field, Header, SectionTitle, Sheet, StatusChip, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { PatientCardView, cardStatus } from '../ui/patient-card';
import { BookingEditorSheet } from '../ui/booking-editor';
import { InvoiceSheet } from '../ui/invoice';
import { ar, todayISO, clock12, countNoun, longDate, money, shortDate } from '../lib/format';
import { downloadFile } from '../lib/image';
import { openWhatsApp } from '../lib/whatsapp-open';
import { formatPhone, ageOf } from '../data/repo';

export function PatientsPage() {
  const { canSeeMoney } = useApp();
  const [rows, setRows] = useState<PatientRow[]>([]);
  const [all, setAll] = useState<PatientRow[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'none'>('all');
  const [addOpen, setAddOpen] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    setRows(await patientsRepo.list({ search, filter }));
    setAll(await patientsRepo.list({}));
  }, [search, filter]);

  useEffect(() => { load(); }, [load]);

  const upcomingCount = all.filter((row) => row.next_date).length;
  const noneCount = all.filter((row) => Number(row.visits_count) === 0 && !row.next_date).length;

  function exportCsv() {
    const header = 'الاسم,الملف,الموبايل,عدد الزيارات,آخر زيارة\n';
    const body = rows.map((row) => `${row.name},${row.file_no},${row.phone},${row.visits_count},${row.last_date ?? ''}`).join('\n');
    downloadFile('patients.csv', '\ufeff' + header + body, 'text/csv;charset=utf-8');
    toast('تم تصدير قائمة المرضى');
  }

  return (
    <div>
      <Header
        title="المرضى"
        onBack
        backTo="/dashboard"
        actions={<><button className="icon-btn plum" onClick={() => setAddOpen(true)} aria-label="إضافة مريضة" title="إضافة مريضة"><Icon name="plus" size={18} /></button><button className="icon-btn plum" onClick={exportCsv} aria-label="تصدير"><Icon name="download" size={18} /></button><HeaderActions /></>}
      />
      <div className="screen">
        <div className="field" style={{ marginBottom: 12 }}>
          <span className="field-row">
            <Icon name="search" size={18} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث بالاسم أو الموبايل أو رقم الملف" />
          </span>
        </div>

        <div className="seg" style={{ justifyContent: 'flex-start', marginBottom: 14 }}>
          {([
            ['all', `الكل ${ar(all.length)}`],
            ['upcoming', `عندها موعد قادم ${ar(upcomingCount)}`],
            ['none', `بدون زيارات ${ar(noneCount)}`],
          ] as const).map(([value, label]) => (
            <button key={value} className={`seg-item ${filter === value ? 'active' : ''}`} onClick={() => setFilter(value)}>{label}</button>
          ))}
        </div>

        <div className="stack">
          {rows.map((patient) => (
            <Card key={patient.id} className="tight" onClick={() => navigate(`/patient/${patient.id}`)}>
              <div className="row-between">
                <div className="row grow" style={{ gap: 12 }}>
                  <Avatar name={patient.name} />
                  <div className="grow">
                    <div className="row" style={{ gap: 8 }}>
                      <span className="bold" style={{ fontSize: 16 }}>{patient.name}</span>
                      {patient.next_date ? <Chip tone="rose">قادمة</Chip> : null}
                    </div>
                    <div className="muted small">ملف {ar(patient.file_no)} · {formatPhone(patient.phone)}</div>
                    <div className="muted small">
                      {Number(patient.visits_count) > 0
                        ? `${countNoun(patient.visits_count, 'زيارة', 'زيارتين', 'زيارات', 'زيارة')} · ${patient.next_date ? `قادمة ${shortDate(patient.next_date)}` : `آخر زيارة ${patient.last_date ? shortDate(patient.last_date) : '—'}`}`
                        : 'بدون زيارات بعد'}

                    </div>
                  </div>
                </div>
                <span className="chevron"><Icon name="forward" size={18} /></span>
              </div>
            </Card>
          ))}
          {rows.length === 0 ? <Card className="center muted">لا توجد نتائج</Card> : null}
        </div>
      </div>

      <AddPatientSheet open={addOpen} onClose={() => setAddOpen(false)} onAdded={async (id) => { setAddOpen(false); await load(); navigate(`/patient/${id}`); }} />
    </div>
  );
}

export function AddPatientSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: number) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [error, setError] = useState('');
  const toast = useToast();

  async function submit() {
    setError('');
    try {
      if (!name.trim()) throw new Error('اكتب اسم المريضة');
      const cleaned = phone.replace(/\s/g, '');
      if (!/^01\d{9}$/.test(cleaned)) throw new Error('اكتب رقم موبايل صحيح مثل 01012345678');
      const existing = await patientsRepo.byPhoneOrFile(cleaned);
      if (existing) throw new Error(`هذا الرقم مسجل بالفعل: ${existing.name}`);
      const id = await patientsRepo.create({ name: name.trim(), phone: cleaned, birth_year: birthYear ? Number(birthYear) : null });
      toast('تمت إضافة المريضة');
      setName(''); setPhone(''); setBirthYear('');
      onAdded(id);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="إضافة مريضة">
      <div className="stack">
        <Field label="الاسم الكامل" value={name} onChange={setName} placeholder="الاسم كما في البطاقة" />
        <Field label="رقم الموبايل" value={phone} onChange={setPhone} inputMode="tel" placeholder="01xxxxxxxxx" />
        <Field label="سنة الميلاد (اختياري)" value={birthYear} onChange={setBirthYear} inputMode="numeric" placeholder="١٩٩٤" />
        {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
        <Button block onClick={submit}>حفظ المريضة</Button>
      </div>
    </Sheet>
  );
}

export function PatientFilePage({ id }: { id: number }) {
  const { canSeeMoney, canEditPrices, isDoctor, clinic, can } = useApp();
  const canEditFile = can('patient', 'edit');
  const [patient, setPatient] = useState<PatientRow | null>(null);
  const [visits, setVisits] = useState<VisitRow[]>([]);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [account, setAccount] = useState<{ id: number; username: string; password: string } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [menu, setMenu] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<number | null>(null);
  const [invoice, setInvoice] = useState<VisitRow | null>(null);
  const [extras, setExtras] = useState<Record<number, number>>({});
  const [changes, setChanges] = useState<Record<number, string>>({});
  const toast = useToast();

  const load = useCallback(async () => {
    setPatient((await patientsRepo.get(id)) ?? null);
    setVisits(await visitsRepo.forPatient(id));
    const rows = await bookingsRepo.forPatient(id);
    setBookings(rows);
    const open = rows.filter((row) => ['pending', 'booked', 'arrived', 'in_room'].includes(row.status));
    setExtras(await itemsRepo.totalsForBookings(open.map((row) => row.id)));
    const log: Record<number, string> = {};
    for (const row of open) {
      const last = await auditRepo.forEntity('booking', String(row.id), 1);
      if (last[0]) log[row.id] = `${last[0].action}: ${last[0].detail.split(' · ')[0]}`;
    }
    setChanges(log);
    const user = await usersRepo.forPatient(id);
    setAccount(user ? { id: user.id, username: user.username, password: await usersRepo.passwordOf(user) } : null);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (!patient) {
    return <div className="screen"><Header title="ملف المريضة" onBack actions={<HeaderActions />} /><Card className="center muted">جارٍ التحميل…</Card></div>;
  }

  // Only future bookings count as «قادم»: a date that already passed is never shown as the next appointment.
  const upcoming = bookings
    .filter((booking) => ['pending', 'booked', 'arrived', 'in_room'].includes(booking.status) && booking.date >= todayISO())
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const age = ageOf(patient.birth_year);

  async function sendCredentials() {
    if (!account) return;
    const message = `أهلاً ${patient!.name}،\nبيانات الدخول لحسابك في ${'عيادة'}:\nاسم المستخدم: ${account.username}\nكلمة السر: ${account.password}\nتقدر تحجزي وتتابعي مواعيدك من الموبايل.`;
    openWhatsApp(patient!.phone, message);
  }

  async function createAccount() {
    // The password is issued with the account; it is stored encrypted beside the hash.
    await usersRepo.create({ role: 'patient', name: patient!.name, username: patient!.phone || String(patient!.file_no), patient_id: patient!.id });
    await load();
    toast('تم إنشاء حساب للمريضة');
  }

  async function changePassword() {
    const wanted = newPassword.trim();
    if (wanted.length < 4) { toast('كلمة السر ٤ حروف أو أرقام على الأقل'); return; }
    if (!account) return;
    await usersRepo.setPassword(account.id, wanted);
    setNewPassword('');
    await load();
    toast('اتغيرت كلمة السر');
  }

  return (
    <div>
      <Header
        title="ملف المريضة"
        onBack
        backTo="/patients"
        actions={<><button className="icon-btn plum" onClick={() => setMenu(true)} aria-label="خيارات"><Icon name="dots" size={18} /></button><HeaderActions /></>}
      />
      <div className="screen fab-space">
        <Card>
          <div className="row" style={{ gap: 12 }}>
            <Avatar name={patient.name} />
            <div className="grow">
              <div className="bold" style={{ fontSize: 18 }}>{patient.name}</div>
              <div className="muted small">
                ملف {ar(patient.file_no)}{age ? ` · ${ar(age)} سنة` : ''} · {formatPhone(patient.phone)}
              </div>
            </div>
          </div>
          <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginTop: 14, background: '#fff7fa', borderRadius: 18, padding: '10px 6px' }}>
            <div className="center">
              <div className="bold" style={{ color: 'var(--rose)', fontSize: 18 }}>{ar(visits.length)}</div>
              <div className="muted tiny">عدد الزيارات</div>
            </div>
            <div className="center" style={{ borderInline: '1px solid var(--line)' }}>
              <div className="bold" style={{ color: 'var(--rose)', fontSize: 18 }}>{ar(upcoming.length)}</div>
              <div className="muted tiny">قادمة</div>
            </div>
            <div className="center">
              <div className="bold" style={{ color: 'var(--rose)', fontSize: 18 }}>
                {canSeeMoney ? money(visits.reduce((sum, visit) => sum + Number(visit.price ?? 0), 0)) : '—'}
              </div>
              <div className="muted tiny">إجمالي المدفوع</div>
            </div>
          </div>
          <div className="row" style={{ gap: 6, marginTop: 14 }}>
            {canEditFile ? (
              <>
                <Button variant="ghost" block className="btn-sm" onClick={() => setEditOpen(true)}>تعديل الملف</Button>
                <Button variant="ghost" block className="btn-sm" onClick={async () => {
                  await patientsRepo.remove(patient.id);
                  toast('تم حذف الملف');
                  navigate('/patients');
                }}>حذف الملف</Button>
              </>
            ) : null}
            <Button variant="ghost" block className="btn-sm" onClick={() => {
              downloadFile(`patient-${patient.file_no}.csv`,
                `\ufeffالاسم,الملف,الموبايل,الزيارات\n${patient.name},${patient.file_no},${patient.phone},${visits.length}`,
                'text/csv;charset=utf-8');
              toast('تم تصدير الملف');
            }}>تصدير إكسل</Button>
          </div>
        </Card>

        <Card>
          <div className="row-between" style={{ marginBottom: 8 }}>
            <span className="bold" style={{ color: 'var(--plum)' }}>كارت المريضة</span>
            <span className="muted tiny">امسحي الكود عند الاستقبال</span>
          </div>
          <PatientCardView
            clinic={clinic}
            patient={patient}
            next={upcoming[0] ? {
              visit_name: upcoming[0].visit_name,
              date: upcoming[0].date,
              time: upcoming[0].time,
              ref: upcoming[0].ref,
              status: cardStatus(upcoming[0].status),
            } : null}
          />
        </Card>

        {isDoctor ? (
          <Card>
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="bold" style={{ color: 'var(--plum)' }}>بيانات الدخول</span>
              <Chip tone={account ? 'plum' : 'muted'}>{account ? 'نشط' : 'بدون حساب'}</Chip>
            </div>
            {account ? (
              <>
                <div className="kv"><span className="k">اسم المستخدم</span><span className="v" dir="ltr">{account.username}</span></div>
                <div className="kv"><span className="k">كلمة المرور</span><span className="v">{showPassword ? account.password : '••••••'}</span></div>
                <div className="row" style={{ gap: 8, marginTop: 8 }}>
                  <Button variant="ghost" block className="btn-sm" onClick={() => setShowPassword((v) => !v)}>{showPassword ? 'إخفاء' : 'إظهار'}</Button>
                  <Button variant="soft" block className="btn-sm" onClick={sendCredentials}><Icon name="whatsapp" size={15} />إرسال البيانات واتساب</Button>
                </div>
                <div className="row" style={{ gap: 8, marginTop: 10 }}>
                  <input value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="كلمة سر جديدة" dir="ltr" style={{ flex: 1 }} />
                  <Button variant="ghost" className="btn-sm" onClick={changePassword}>تغيير</Button>
                </div>
                <div className="muted tiny center" style={{ marginTop: 8 }}>اتولدت مع الملف ومحفوظة مشفرة — تقدر تغيّرها من هنا أو من صفحة «حسابي».</div>
              </>
            ) : (
              <Button variant="soft" block onClick={createAccount}>إنشاء حساب وإرساله للمريضة</Button>
            )}
          </Card>
        ) : null}

        {patient.notes ? (
          <Card className="tight">
            <div className="muted small">ملاحظات</div>
            <div className="bold">{patient.notes}</div>
          </Card>
        ) : null}

        <SectionTitle meta={countNoun(visits.length, 'زيارة', 'زيارتين', 'زيارات', 'زيارة')}>كل زيارات المريضة</SectionTitle>
        <div className="stack">
          {visits.map((visit) => (
            <Card key={visit.id} className="tight" onClick={() => setInvoice(visit)}>
              <div className="row-between">
                <div>
                  <div className="bold">{visit.visit_name}</div>
                  <div className="muted small">{longDate(visit.date)}</div>
                </div>
                <div className="center">
                  {canSeeMoney ? <div className="bold" style={{ color: 'var(--rose)' }}>{money(visit.price)}</div> : null}
                  <Chip tone="green">تمت الزيارة</Chip>
                </div>
              </div>
            </Card>
          ))}
          {visits.length === 0 ? <Card className="center muted">لا توجد زيارات مسجلة</Card> : null}
        </div>

        {upcoming.length ? (
          <>
            <SectionTitle>مواعيد قادمة</SectionTitle>
            <div className="stack">
              {upcoming.map((booking) => (
                <Card key={booking.id} className="tight">
                  <div className="row-between">
                    <button className="grow" style={{ textAlign: 'start' }} onClick={() => navigate(`/pass/${booking.id}`)}>
                      <div className="bold">{booking.visit_name}</div>
                      <div className="muted small">{longDate(booking.date)} · {clock12(booking.time)}</div>
                      {canSeeMoney && (booking.price !== null || (extras[booking.id] ?? 0) > 0) ? (
                        <div className="muted small">
                          الإجمالي {money(totalOf(booking.price, [{ id: 0, label: '', amount: extras[booking.id] ?? 0 }]))}
                          {(extras[booking.id] ?? 0) > 0 ? ` · منها خدمات ${money(extras[booking.id])}` : ''}
                        </div>
                      ) : null}
                      {changes[booking.id] ? <div className="muted tiny">{changes[booking.id]}</div> : null}
                    </button>
                    <div className="row" style={{ gap: 6, flex: '0 0 auto' }}>
                      {canEditPrices && booking.status !== 'done' ? (
                        <button className="icon-btn plain" onClick={() => setEditingBooking(booking.id)} aria-label="تعديل الزيارة">
                          <Icon name="edit" size={16} />
                        </button>
                      ) : null}
                      <StatusChip status={booking.status} />
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </>
        ) : null}
      </div>

      <Sheet open={menu} onClose={() => setMenu(false)} title="خيارات الملف">
        <div className="stack">
          {canEditFile ? <Button variant="ghost" block onClick={() => { setMenu(false); setEditOpen(true); }}>تعديل الملف</Button> : null}
          <Button variant="ghost" block onClick={() => { setMenu(false); navigate(`/booking/${patient?.id ?? 0}`); }}>حجز موعد جديد</Button>
          {canEditFile ? <Button variant="ghost" block onClick={async () => {
            await patientsRepo.remove(patient.id);
            setMenu(false);
            toast('تم حذف الملف');
            navigate('/patients');
          }}><Icon name="trash" size={16} />حذف الملف</Button> : null}
        </div>
      </Sheet>

      <EditPatientSheet open={editOpen} patient={patient} onClose={() => setEditOpen(false)} onSaved={async () => { setEditOpen(false); await load(); }} />
      <BookingEditorSheet
        open={editingBooking !== null}
        bookingId={editingBooking}
        onClose={() => setEditingBooking(null)}
        onChanged={load}
      />
      <InvoiceSheet open={Boolean(invoice)} visit={invoice} patientName={patient.name} onClose={() => setInvoice(null)} />
    </div>
  );
}

function EditPatientSheet({ open, patient, onClose, onSaved }: { open: boolean; patient: PatientRow; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(patient.name);
  const [phone, setPhone] = useState(patient.phone);
  const [birthYear, setBirthYear] = useState(patient.birth_year ? String(patient.birth_year) : '');
  const [notes, setNotes] = useState(patient.notes);
  const [fileNo, setFileNo] = useState(String(patient.file_no));
  const [error, setError] = useState('');

  return (
    <Sheet open={open} onClose={onClose} title="تعديل الملف">
      <div className="stack">
        <Field label="الاسم الكامل" value={name} onChange={setName} />
        <Field label="رقم الملف" value={fileNo} onChange={setFileNo} inputMode="numeric" />
        <Field label="رقم الموبايل" value={phone} onChange={setPhone} inputMode="tel" />
        <Field label="سنة الميلاد" value={birthYear} onChange={setBirthYear} inputMode="numeric" />
        <Field label="ملاحظات" value={notes} onChange={setNotes} />
        {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
        <Button block onClick={async () => {
          setError('');
          try {
            await patientsRepo.update(patient.id, {
              name, phone, file_no: fileNo.trim() || patient.file_no,
              birth_year: birthYear ? Number(birthYear) : null, notes,
            });
            await onSaved();
          } catch (err) {
            setError((err as Error).message);
          }
        }}>حفظ</Button>
      </div>
    </Sheet>
  );
}
