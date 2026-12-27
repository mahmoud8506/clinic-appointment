import { useEffect, useState } from 'react';
import { hoursRepo, clinicRepo, usersRepo, visitTypesRepo, auditRepo } from '../data/repo';
import { seedDemoData } from '../data/seed';
import { getDriver } from '../data/db';
import type { Clinic, VisitType, WorkHours } from '../data/types';
import { HoursEditor } from '../ui/hours-editor';
import { Button, Card, Chip, Field, SectionTitle, Stepper, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { ar, money } from '../lib/format';
import { readLogo } from '../lib/image';
import { navigate } from '../router';

/**
 * First run for any doctor: nothing is pre-filled with a particular clinic.
 * The four steps collect what the app needs before the login screen appears.
 */
export function SetupPage({ clinic, onDone }: { clinic: Clinic; onDone: () => Promise<void> }) {
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState('');
  const [form, setForm] = useState({ ...clinic });
  const [hours, setHours] = useState<WorkHours[]>([]);
  const [types, setTypes] = useState<VisitType[]>([]);
  const [account, setAccount] = useState({ name: '', username: '', password: '' });
  const [error, setError] = useState('');
  const toast = useToast();

  useEffect(() => {
    hoursRepo.list().then(setHours);
    visitTypesRepo.list().then(setTypes);
  }, []);

  const set = (patch: Partial<Clinic>) => setForm((prev) => ({ ...prev, ...patch }));

  async function pickLogo(file: File | null) {
    if (!file) return;
    try {
      set({ logo: await readLogo(file) });
    } catch {
      toast('الصورة دي مش مدعومة — جرّب صورة JPG أو PNG');
    }
  }

  async function saveClinic() {
    if (!form.name.trim()) { setError('اكتب اسم العيادة'); return false; }
    if (!form.doctor_name.trim()) { setError('اكتب اسم الطبيب'); return false; }
    setError('');
    await clinicRepo.update({
      name: form.name.trim(),
      doctor_name: form.doctor_name.trim(),
      doctor_title: form.doctor_title,
      specialty: form.specialty,
      phone: form.phone,
      address: form.address,
      logo: form.logo,
      exam_minutes: form.exam_minutes,
      slot_capacity: form.slot_capacity,
    });
    return true;
  }

  async function saveHours() {
    for (const day of hours) await hoursRepo.update(day.dow, day);
    return true;
  }

  async function finish() {
    if (!account.username.trim() || account.password.length < 4) {
      setError('اسم المستخدم وكلمة مرور من ٤ أحرف على الأقل');
      return;
    }
    setError('');
    await usersRepo.create({
      role: 'doctor',
      name: account.name.trim() || `${form.doctor_title} ${form.doctor_name}`.trim(),
      username: account.username.trim(),
      password: account.password,
    });
    await auditRepo.add('system', 'تهيئة العيادة', 'clinic', '1', form.name);
    await onDone();
  }

  async function loadDemo() {
    await seedDemoData(getDriver());
    toast('تم تحميل بيانات تجريبية');
    await onDone();
  }

  const steps = ['بيانات العيادة', 'ساعات العمل', 'أنواع الزيارة', 'حساب الطبيب'];

  return (
    <div className="screen" style={{ paddingTop: 26 }}>
      {/* عنوان الخطوة وتحتها سطرها، والمسافة بينهم ثابتة عشان مايتداخلوش على الموبايل */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          <div className="hdr-title" style={{ color: 'var(--ink)', lineHeight: 1.35, fontSize: 21 }}>إعداد العيادة</div>
          <div className="hdr-sub" style={{ color: 'var(--muted)', lineHeight: 1.5, fontSize: 12.5 }}>
            خطوة {ar(step + 1)} من {ar(steps.length)} · {steps[step]}
          </div>
        </div>
        <div style={{ flex: '0 0 auto', paddingTop: 2 }}><Chip tone="plum">أول تشغيل</Chip></div>
      </div>

      <div className="progress" style={{ margin: '18px 0 20px' }}>
        {steps.map((label, index) => (
          <i key={label} className={index <= step ? 'on' : ''} />
        ))}
      </div>

      {step === 0 ? (
        <div className="stack">
          <div className="row" style={{ gap: 12 }}>
            <label
              style={{
                width: 74, height: 74, borderRadius: 22, background: 'var(--plum-bg)',
                display: 'grid', placeItems: 'center', overflow: 'hidden', color: 'var(--plum)',
              }}
            >
              {form.logo ? <img src={form.logo} alt="الشعار" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Icon name="plus" size={22} />}
              <input type="file" accept="image/*" hidden onChange={(event) => pickLogo(event.target.files?.[0] ?? null)} />
            </label>
            <div className="grow">
              <div className="bold">شعار العيادة</div>
              <div className="muted small">اضغط المربع لاختيار صورة — تظهر في شاشة الدخول وفي كل الصفحات.</div>
            </div>
          </div>
          <Field label="اسم العيادة" value={form.name} onChange={(value) => set({ name: value })} placeholder="عيادة د. …" />
          <div className="row" style={{ gap: 10 }}>
            <div style={{ width: 96 }}>
              <Field label="اللقب" value={form.doctor_title} onChange={(value) => set({ doctor_title: value })} placeholder="د." />
            </div>
            <div className="grow">
              <Field label="اسم الطبيب" value={form.doctor_name} onChange={(value) => set({ doctor_name: value })} placeholder="الاسم كما يظهر للمرضى" />
            </div>
          </div>
          <Field label="التخصص" value={form.specialty} onChange={(value) => set({ specialty: value })} placeholder="نساء وتوليد · حجز وإدارة المواعيد" />
          <Field label="تليفون العيادة" value={form.phone} onChange={(value) => set({ phone: value })} inputMode="tel" placeholder="0100 000 0000" />
          <Field label="العنوان" value={form.address} onChange={(value) => set({ address: value })} placeholder="العنوان" />
          {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
          <Button block onClick={async () => { if (await saveClinic()) setStep(1); }}>التالي: ساعات العمل</Button>
          <Button variant="ghost" block onClick={loadDemo}>تجربة سريعة ببيانات جاهزة</Button>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="stack">
          <div className="notice"><Icon name="alert" size={16} />افتح الأيام التي تعمل فيها وحدد الفترتين. المواعيد تُحسب من هذه الساعات.</div>
          <HoursEditor value={hours} onChange={setHours} />
          <div className="card">
            <div className="row-between">
              <div>
                <div className="bold">مدة الكشف</div>
                <div className="muted small">المدة الافتراضية للموعد</div>
              </div>
              <Stepper value={form.exam_minutes} onChange={(value) => set({ exam_minutes: value })} min={5} max={120} suffix="دقيقة" />
            </div>
            <div className="divider" />
            <div className="row-between">
              <div>
                <div className="bold">سعة الموعد</div>
                <div className="muted small">عدد المرضى في نفس الوقت</div>
              </div>
              <Stepper value={form.slot_capacity} onChange={(value) => set({ slot_capacity: value })} min={1} max={10} suffix="مرضى" />
            </div>
          </div>
          {stepError ? <div className="notice"><Icon name="alert" size={16} />{stepError}</div> : null}
          <Button block onClick={async () => {
            const usable = hours.some((day) => day.is_open && day.p1_from && day.p1_to);
            if (!usable) { setStepError('افتح يوم عمل واحداً على الأقل وحدد الفترة، وإلا لن يجد المريض مواعيد يحجزها.'); return; }
            setStepError('');
            if (!form.name.trim()) { setStepError('ارجع للخطوة الأولى واكتب اسم العيادة'); return; }
            if (!form.doctor_name.trim()) { setStepError('ارجع للخطوة الأولى واكتب اسم الطبيب'); return; }
            await saveClinic();
            await saveHours(); setStep(2);
          }}>التالي: أنواع الزيارة</Button>
          <Button variant="ghost" block onClick={() => setStep(0)}>رجوع</Button>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="stack">
          <div className="notice"><Icon name="alert" size={16} />أضف أنواع الزيارة والأسعار. تقدر تعدّلها في أي وقت من الإعدادات.</div>
          {types.map((type) => (
            <Card key={type.id} className="tight">
              <div className="row-between">
                <div>
                  <div className="bold">{type.name}</div>
                  <div className="muted small">{ar(type.minutes)} دقيقة · {money(type.price)}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button className="icon-btn plain" onClick={() => setTypes((prev) => prev.map((item) => item.id === type.id ? { ...item, price: (item.price ?? 0) + 50 } : item))}>
                    <span className="bold" style={{ fontSize: 12 }}>+{ar(50)}</span>
                  </button>
                  <button className="icon-btn plain" onClick={async () => { await visitTypesRepo.remove(type.id); setTypes((prev) => prev.filter((item) => item.id !== type.id)); }}>
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
          <AddTypeForm onAdded={async () => setTypes(await visitTypesRepo.list())} />
          {stepError ? <div className="notice"><Icon name="alert" size={16} />{stepError}</div> : null}
          <Button block onClick={async () => {
            if (!types.length) { setStepError('أضف نوع زيارة واحداً على الأقل، وإلا لن يستطيع المريض الحجز.'); return; }
            setStepError('');
            for (const type of types) await visitTypesRepo.update(type.id, { price: type.price });
            setStep(3);
          }}>التالي: حساب الطبيب</Button>
          <Button variant="ghost" block onClick={() => setStep(1)}>رجوع</Button>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="stack">
          <div className="notice"><Icon name="alert" size={16} />الحساب الذي تدخل به أنت إلى العيادة. كل شاشات العيادة محمية بهذا الدخول.</div>
          <Field label="الاسم" value={account.name} onChange={(value) => setAccount({ ...account, name: value })} placeholder={`${form.doctor_title} ${form.doctor_name}`} />
          <Field label="اسم المستخدم" value={account.username} onChange={(value) => setAccount({ ...account, username: value })} placeholder="mohamed" />
          <Field label="كلمة المرور" value={account.password} onChange={(value) => setAccount({ ...account, password: value })} type="password" eye placeholder="٤ أحرف على الأقل" />
          {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
          <Button block onClick={finish}>ابدأ استخدام العيادة</Button>
          <Button variant="ghost" block onClick={() => setStep(2)}>رجوع</Button>
        </div>
      ) : null}
    </div>
  );
}

function AddTypeForm({ onAdded }: { onAdded: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('20');
  const [price, setPrice] = useState('');

  if (!open) {
    return <Button variant="ghost" block onClick={() => setOpen(true)}><Icon name="plus" size={16} />إضافة نوع زيارة</Button>;
  }
  return (
    <Card>
      <SectionTitle>نوع زيارة جديد</SectionTitle>
      <div className="stack">
        <Field label="الاسم" value={name} onChange={setName} placeholder="كشف" />
        <div className="row" style={{ gap: 10 }}>
          <div className="grow"><Field label="المدة (دقيقة)" value={minutes} onChange={setMinutes} inputMode="numeric" /></div>
          <div className="grow"><Field label="السعر (ج.م)" value={price} onChange={setPrice} inputMode="numeric" placeholder="اتركه فارغاً = بدون سعر" /></div>
        </div>
        <Button block onClick={async () => {
          await visitTypesRepo.create({ name: name.trim() || 'زيارة', minutes: Number(minutes) || 20, price: price ? Number(price) : null });
          setName(''); setPrice(''); setOpen(false);
          await onAdded();
        }}>حفظ</Button>
      </div>
    </Card>
  );
}
