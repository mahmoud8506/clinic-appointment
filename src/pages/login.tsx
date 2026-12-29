import { useState } from 'react';
import { signInPatient, signInStaff, type Session } from '../auth';
import { bookingsRepo, patientsRepo, usersRepo } from '../data/repo';
import type { Clinic } from '../data/types';
import { navigate } from '../router';
import { IS_PATIENT_APP } from '../lib/variant';
import { Button, Card, Chip, Field, Sheet, Tabs, useToast } from '../ui/components';
import { Icon } from '../ui/icons';

export function ClinicLogo({ clinic, size = 74 }: { clinic: Clinic; size?: number }) {
  if (clinic.logo) {
    return (
      <div className="logo" style={{ width: size, height: size, borderRadius: size / 3 }}>
        <img src={clinic.logo} alt="شعار العيادة" />
      </div>
    );
  }
  return (
    <div className="logo" style={{ width: size, height: size, borderRadius: size / 3 }}>
      {clinic.doctor_name.trim().charAt(0) || (clinic.name || 'ع').replace('عيادة', '').trim().charAt(0) || 'ع'}
    </div>
  );
}

/** التخصص زي ما الدكتور ظبطه: سطر واحد، أو سطرين بنفس الكلام. */
export function specialtyLines(text: string, lines: number | null | undefined): string {
  const clean = text.trim();
  if (Number(lines) !== 2 || !clean) return clean;
  const words = clean.split(/\s+/);
  if (words.length < 2) return clean;
  const mid = Math.ceil(words.length / 2);
  return `${words.slice(0, mid).join(' ')}
${words.slice(mid).join(' ')}`;
}

export function LoginPage({ clinic, onSignedIn }: { clinic: Clinic; onSignedIn: (session: Session) => void }) {
  const [tab, setTab] = useState<'staff' | 'patient'>(IS_PATIENT_APP ? 'patient' : 'staff');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [patientPassword, setPatientPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [signup, setSignup] = useState(false);
  const [reset, setReset] = useState(false);
  const toast = useToast();

  async function staffLogin() {
    setError('');
    setBusy(true);
    try {
      const session = await signInStaff(username.trim(), password);
      onSignedIn(session);
      navigate('/dashboard');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function patientLogin() {
    setError('');
    setBusy(true);
    try {
      const session = await signInPatient(phone, patientPassword);
      onSignedIn(session);
      navigate('/portal');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="hero-login">
        <ClinicLogo clinic={clinic} />
        <h1>{clinic.name}</h1>
        {clinic.doctor_name ? (
          <p className="hero-doctor">{[clinic.doctor_title, clinic.doctor_name].filter(Boolean).join(' ')}</p>
        ) : null}
        {clinic.specialty ? (
          <p className="hero-specialty">{specialtyLines(clinic.specialty, clinic.specialty_lines)}</p>
        ) : (
          <p className="hero-specialty">حجز وإدارة المواعيد</p>
        )}
      </div>

      <div className="login-sheet">
        <Tabs
          value={tab}
          onChange={(value) => { setTab(value); setError(''); }}
          items={IS_PATIENT_APP
            ? [{ value: 'patient', label: 'دخول المريضة' }]
            : [{ value: 'staff', label: 'دخول الفريق' }, { value: 'patient', label: 'دخول المريضة' }]}
        />

        <div className="stack" style={{ marginTop: 16 }}>
          {tab === 'staff' ? (
            <>
              <Field label="اسم المستخدم" value={username} onChange={setUsername} placeholder="اسم المستخدم" />
              <Field label="كلمة المرور" value={password} onChange={setPassword} type="password" eye placeholder="••••••••" />
              {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
              <Button block onClick={staffLogin} disabled={busy || !username || !password}>دخول</Button>
              <button className="btn-plain" onClick={() => toast('كلمة المرور يستعيدها مدير العيادة من صفحة الحسابات')}>
                نسيت كلمة المرور؟ كلم العيادة
              </button>
            </>
          ) : (
            <>
              <Field label="رقم الموبايل" value={phone} onChange={setPhone} inputMode="tel" placeholder="01xxxxxxxxx" />
              <Field label="كلمة السر" value={patientPassword} onChange={setPatientPassword} type="password" eye placeholder="••••••" />
              {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
              <Button block onClick={patientLogin} disabled={busy || !phone || !patientPassword}>دخول</Button>
              <button className="btn-plain" onClick={() => setSignup(true)}>ليس لديك حساب؟ أنشئ حساباً</button>
              <button className="btn-plain" onClick={() => setReset(true)}>نسيت كلمة السر؟ استعيديها برقم الحجز</button>
              <Button variant="ghost" block onClick={() => navigate('/guest')}><Icon name="plus" size={16} />احجزي من غير حساب</Button>
              <Card className="flat" style={{ background: '#fff9fb' }}>
                <div className="row small muted" style={{ alignItems: 'flex-start' }}>
                  <Icon name="alert" size={16} />
                  <span>بيانات الدخول توصلك من العيادة على واتساب بعد أول حجز، وتقدر تغيّر كلمة السر من صفحة «حسابي».</span>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>

      <div className="lock-note">
        <Icon name="lock" size={14} />
        الدخول محمي — بيانات المرضى سرية
      </div>
      {clinic.address ? (
        <div className="lock-note">
          <Icon name="pin" size={14} />
          {clinic.address}
        </div>
      ) : null}
      {clinic.phone ? <div className="lock-note">للتواصل: {clinic.phone}</div> : null}

      <ResetSheet
        open={reset}
        onClose={() => setReset(false)}
        onDone={async (newPhone, newPassword) => {
          setReset(false);
          setPhone(newPhone);
          setPatientPassword(newPassword);
          toast('تم تغيير كلمة السر — ادخلي بيها');
        }}
      />

      <SignupSheet
        open={signup}
        onClose={() => setSignup(false)}
        onCreated={async (newPhone, newPassword) => {
          setSignup(false);
          // الحساب بيدخلها على طول — مش تكتب الرقم وكلمة السر تاني
          try {
            const session = await signInPatient(newPhone, newPassword);
            toast('تم إنشاء الحساب');
            onSignedIn(session);
          } catch (err) {
            setPhone(newPhone);
            setPatientPassword(newPassword);
            setError((err as Error).message);
          }
        }}
      />
    </div>
  );
}

/**
 * استعادة كلمة السر: المريضة تثبت إنها هي برقم موبايلها ورقم حجز ليها،
 * وبعدها تختار كلمة سر جديدة. مفيش رسالة ولا كود، فالحجز نفسه هو الإثبات.
 */
function ResetSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (phone: string, password: string) => void }) {
  const [phone, setPhone] = useState('');
  const [ref, setRef] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    setBusy(true);
    try {
      const cleaned = phone.replace(/\D/g, '');
      if (cleaned.length < 8) throw new Error('اكتبي رقم الموبايل كامل');
      if (ref.trim().length < 3) throw new Error('اكتبي رقم الحجز زي ما هو على الكارت');
      const booking = await bookingsRepo.byRef(ref.trim().toUpperCase());
      const patient = await patientsRepo.byPhone(cleaned);
      if (!booking || !patient || Number(booking.patient_id) !== Number(patient.id)) {
        throw new Error('رقم الحجز مش على نفس الموبايل — راجعي الكارت أو كلمي العيادة');
      }
      if (password.trim().length < 4) throw new Error('كلمة السر ٤ حروف أو أرقام على الأقل');
      const account = await usersRepo.forPatient(patient.id);
      if (account) await usersRepo.setPassword(account.id, password.trim());
      else await usersRepo.create({ role: 'patient', name: patient.name, username: cleaned, password: password.trim(), patient_id: patient.id });
      onDone(cleaned, password.trim());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="استعادة كلمة السر">
      <div className="stack">
        <Field label="رقم الموبايل" value={phone} onChange={setPhone} inputMode="tel" placeholder="01xxxxxxxxx" />
        <Field label="رقم الحجز" value={ref} onChange={setRef} placeholder="مثال: A-28-2" />
        <Field label="كلمة السر الجديدة" value={password} onChange={setPassword} type="password" eye placeholder="٤ حروف أو أرقام" />
        {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
        <Button block onClick={submit} disabled={busy || !phone || !ref || !password}>تغيير كلمة السر</Button>
        <div className="muted tiny center">بنستخدم رقم الحجز اللي على الكارت عشان نتأكد إنه كارتك انتي.</div>
      </div>
    </Sheet>
  );
}

function SignupSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (phone: string, password: string) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const toast = useToast();

  async function submit() {
    setError('');
    try {
      const cleaned = phone.replace(/\s/g, '');
      if (!/^01\d{9}$/.test(cleaned)) throw new Error('اكتب رقم موبايل صحيح مثل 01012345678');
      if (password.length < 4) throw new Error('كلمة السر ٤ أرقام أو أكثر');
      // رقم جديد = ملف جديد، والحساب بيتعمل مع الملف. الإشعار ده بس لما الرقم
      // نفسه يكون له حساب بالفعل — مش بعد ما الملف يعمل حساب لوحده.
      const existing = await patientsRepo.byPhone(cleaned);
      if (existing) {
        const taken = await usersRepo.forPatient(existing.id);
        if (taken) throw new Error('هذا الرقم له حساب بالفعل، استخدمي «نسيت كلمة السر»');
      }
      const patientId = existing
        ? existing.id
        : await patientsRepo.create({ name: name.trim(), phone: cleaned });
      const account = await usersRepo.forPatient(patientId);
      if (account) {
        // الملف بيعمل حساب بكلمة سر مولّدة — بنحط عليها اللي كتبته
        await usersRepo.setPassword(account.id, password);
      } else {
        await usersRepo.create({ role: 'patient', name: name.trim() || existing?.name || 'مريضة', username: cleaned, password, patient_id: patientId });
      }
      toast('تم إنشاء الحساب');
      onCreated(cleaned, password);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="إنشاء حساب مريضة">
      <div className="stack">
        <Field label="الاسم الكامل" value={name} onChange={setName} placeholder="الاسم كما في البطاقة" />
        <Field label="رقم الموبايل" value={phone} onChange={setPhone} inputMode="tel" placeholder="01xxxxxxxxx" />
        <Field label="كلمة السر" value={password} onChange={setPassword} type="password" eye placeholder="٤ أرقام أو أكثر" />
        {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
        <Button block onClick={submit}>إنشاء الحساب</Button>
        <div className="center">
          <Chip tone="plum">بعد أول حجز تقدر تحجز وتتابع مواعيدها من الموبايل</Chip>
        </div>
      </div>
    </Sheet>
  );
}
