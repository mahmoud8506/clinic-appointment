import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { doctorsRepo, usersRepo, visitTypesRepo } from '../data/repo';
import type { Doctor, User, VisitType } from '../data/types';
import { navigate } from '../router';
import { Avatar, Button, Card, Chip, Field, Header, SectionTitle, Sheet, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { ar, clock12, money, shortDate } from '../lib/format';

function lastSeen(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86400000);
  const day = days <= 0 ? 'اليوم' : days === 1 ? 'أمس' : shortDate(iso);
  return `${day} ${clock12(hm)}`;
}

export function DoctorsPage() {
  const { clinic } = useApp();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [types, setTypes] = useState<VisitType[]>([]);
  const [editType, setEditType] = useState<VisitType | null>(null);
  const [addType, setAddType] = useState(false);
  const [addDoctor, setAddDoctor] = useState(false);
  const toast = useToast();

  const load = useCallback(async () => {
    setDoctors(await doctorsRepo.list());
    setTypes(await visitTypesRepo.list());
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <Header title="الأطباء وأنواع الزيارة" onBack backTo="/dashboard" actions={<HeaderActions />} />
      <div className="screen">
        <SectionTitle>الأطباء</SectionTitle>
        <div className="stack">
          {doctors.map((doctor) => (
            <Card key={doctor.id} className="tight">
              <div className="row" style={{ gap: 12 }}>
                <Avatar name={doctor.name} tone="plum" />
                <div className="grow">
                  <div className="row" style={{ gap: 8 }}>
                    <span className="bold">{doctor.title} {doctor.name}</span>
                    {clinic.doctor_name.includes(doctor.name.split(' ')[0]) ? <Chip tone="rose">أنت</Chip> : null}
                  </div>
                  <div className="muted small">{doctor.specialty || '—'} · كل الصفحات</div>
                </div>
              </div>
            </Card>
          ))}
          {doctors.length === 0 ? <Card className="center muted">لا يوجد أطباء بعد</Card> : null}
        </div>

        <SectionTitle meta="المدة والسعر لكل نوع">أنواع الزيارة</SectionTitle>
        <div className="stack">
          {types.map((type) => (
            <Card key={type.id} className="tight" onClick={() => setEditType(type)}>
              <div className="row-between">
                <div className="row" style={{ gap: 10 }}>
                  <span className="avatar sm" style={{ background: 'var(--plum-bg)', color: 'var(--plum)' }}>{type.name.charAt(0)}</span>
                  <div>
                    <div className="bold">{type.name}</div>
                    <div className="muted small">{ar(type.minutes)} دقيقة</div>
                  </div>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <span className="bold" style={{ color: 'var(--rose)' }}>{money(type.price)}</span>
                  <span className="chevron"><Icon name="forward" size={18} /></span>
                </div>
              </div>
            </Card>
          ))}
        </div>

        <div className="stack" style={{ marginTop: 14 }}>
          <Button variant="ghost" block onClick={() => setAddType(true)}><Icon name="plus" size={16} />إضافة نوع زيارة</Button>
          <Button variant="plain" block onClick={() => setAddDoctor(true)}>إضافة طبيب</Button>
        </div>
      </div>

      <TypeSheet
        open={Boolean(editType)}
        type={editType}
        onClose={() => setEditType(null)}
        onSaved={async (message) => { setEditType(null); toast(message); await load(); }}
      />
      <TypeSheet open={addType} type={null} onClose={() => setAddType(false)} onSaved={async (message) => { setAddType(false); toast(message); await load(); }} />
      <DoctorSheet open={addDoctor} onClose={() => setAddDoctor(false)} onSaved={async () => { setAddDoctor(false); await load(); }} />
    </div>
  );
}

function TypeSheet({ open, type, onClose, onSaved }: { open: boolean; type: VisitType | null; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('20');
  const [price, setPrice] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(type?.name ?? '');
    setMinutes(String(type?.minutes ?? 20));
    setPrice(type?.price === null || type?.price === undefined ? '' : String(type.price));
  }, [open, type]);

  return (
    <Sheet open={open} onClose={onClose} title={type ? 'تعديل نوع الزيارة' : 'نوع زيارة جديد'}>
      <div className="stack">
        <Field label="الاسم" value={name} onChange={setName} placeholder="كشف" />
        <div className="row" style={{ gap: 10 }}>
          <div className="grow"><Field label="المدة (دقيقة)" value={minutes} onChange={setMinutes} inputMode="numeric" /></div>
          <div className="grow"><Field label="السعر (ج.م)" value={price} onChange={setPrice} inputMode="numeric" placeholder="بدون سعر" /></div>
        </div>
        <Button block onClick={async () => {
          const payload = { name: name.trim() || 'زيارة', minutes: Number(minutes) || 20, price: price ? Number(price) : null };
          if (type) await visitTypesRepo.update(type.id, payload);
          else await visitTypesRepo.create(payload);
          await onSaved(type ? 'تم تحديث نوع الزيارة' : 'تمت إضافة نوع الزيارة');
        }}>حفظ</Button>
        {type ? (
          <Button variant="ghost" block onClick={async () => { await visitTypesRepo.remove(type.id); await onSaved('تم حذف نوع الزيارة'); }}>
            <Icon name="trash" size={16} />حذف النوع
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}

function DoctorSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [title, setTitle] = useState('د.');
  const [specialty, setSpecialty] = useState('');
  const [phone, setPhone] = useState('');

  return (
    <Sheet open={open} onClose={onClose} title="إضافة طبيب">
      <div className="stack">
        <div className="row" style={{ gap: 10 }}>
          <div style={{ width: 90 }}><Field label="اللقب" value={title} onChange={setTitle} /></div>
          <div className="grow"><Field label="الاسم" value={name} onChange={setName} /></div>
        </div>
        <Field label="التخصص" value={specialty} onChange={setSpecialty} placeholder="نساء وتوليد" />
        <Field label="التليفون" value={phone} onChange={setPhone} inputMode="tel" />
        <Button block onClick={async () => {
          await doctorsRepo.create({ name: name.trim() || 'طبيب', title, specialty, phone });
          await onSaved();
        }}>حفظ</Button>
      </div>
    </Sheet>
  );
}

export function TeamPage() {
  const { session, clinic } = useApp();
  const [staff, setStaff] = useState<User[]>([]);
  const [add, setAdd] = useState(false);
  const [menu, setMenu] = useState<User | null>(null);
  const toast = useToast();

  const load = useCallback(async () => setStaff(await usersRepo.staff()), []);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <Header title="حسابات الفريق" subtitle="الطبيب والسكرتيرة" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <div className="stack">
          {staff.map((user) => (
            <Card key={user.id} className="tight">
              <div className="row" style={{ gap: 12 }}>
                <Avatar name={user.name} tone={user.role === 'doctor' ? 'rose' : 'plum'} />
                <div className="grow">
                  <div className="row" style={{ gap: 8 }}>
                    <span className="bold">{user.name}</span>
                    {user.username === session.username ? <Chip tone="rose">أنت</Chip> : null}
                  </div>
                  <div className="muted small">
                    {user.role === 'doctor' ? 'طبيب · كل الصفحات' : 'سكرتيرة · أجندة اليوم فقط'}
                    {user.last_login ? ` · آخر دخول ${lastSeen(user.last_login)}` : ''}
                  </div>
                </div>
                {user.role !== 'doctor' ? (
                  <button className="icon-btn plain" onClick={() => setMenu(user)} aria-label="خيارات"><Icon name="dots" size={18} /></button>
                ) : null}
              </div>
            </Card>
          ))}
        </div>

        <Card style={{ background: 'var(--plum-bg)', borderColor: '#e4d3f2' }}>
          <div className="bold" style={{ color: 'var(--plum)' }}>صلاحيات السكرتيرة</div>
          <div className="small" style={{ color: '#5c3d70' }}>
            تشوف «أجندة اليوم» بس: تسجل وصول المريضة وتتم الزيارة، وتفتح ملفها لتعرف مواعيدها ورقمها — من غير أسعار ولا إجماليات ولا بيانات دخول ولا ملاحظات طبيب.
          </div>
        </Card>

        <SectionTitle>ماذا يستطيع كل دور</SectionTitle>
        <div className="stack">
          <Card className="tight">
            <div className="row-between">
              <span className="bold">الطبيب</span>
              <Chip tone="green">كامل</Chip>
            </div>
            <div className="muted small">كل الصفحات: الأجندة، المرضى، الإيراد، الإعدادات</div>
          </Card>
          <Card className="tight">
            <div className="row-between">
              <span className="bold">السكرتيرة</span>
              <Chip tone="muted">محدود</Chip>
            </div>
            <div className="muted small">أجندة اليوم، تسجيل الوصول، إنهاء الزيارة</div>
          </Card>
          <Card className="tight">
            <div className="row-between">
              <span className="bold">حسابات المرضى</span>
              <Chip tone="muted">محدود</Chip>
            </div>
            <div className="muted small">كل مريضة تشوف مواعيدها هي بس</div>
          </Card>
        </div>

        <div style={{ marginTop: 16 }}>
          <Button block onClick={() => setAdd(true)}><Icon name="plus" size={16} />إضافة حساب</Button>
        </div>
      </div>

      <Sheet open={add} onClose={() => setAdd(false)} title="إضافة حساب">
        <AddStaffForm clinicName={clinic.name} onSaved={async () => { setAdd(false); toast('تمت إضافة الحساب'); await load(); }} />
      </Sheet>

      <Sheet open={Boolean(menu)} onClose={() => setMenu(null)} title={menu?.name}>
        <div className="stack">
          <Button variant="ghost" block onClick={async () => {
            if (!menu) return;
            await usersRepo.setPassword(menu.id, String(Math.floor(1000 + Math.random() * 9000)));
            setMenu(null);
            toast('تم تجديد كلمة المرور');
          }}>تجديد كلمة المرور</Button>
          <Button variant="ghost" block onClick={async () => {
            if (!menu) return;
            await usersRepo.remove(menu.id);
            setMenu(null);
            toast('تم حذف الحساب');
            await load();
          }}><Icon name="trash" size={16} />حذف الحساب</Button>
        </div>
      </Sheet>
    </div>
  );
}

function AddStaffForm({ onSaved }: { clinicName: string; onSaved: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'secretary' | 'doctor'>('secretary');
  const [error, setError] = useState('');

  return (
    <div className="stack">
      <div className="wrap" style={{ justifyContent: 'flex-end' }}>
        <button className={`seg-item ${role === 'secretary' ? 'active' : ''}`} onClick={() => setRole('secretary')}>سكرتيرة</button>
        <button className={`seg-item ${role === 'doctor' ? 'active' : ''}`} onClick={() => setRole('doctor')}>طبيب</button>
      </div>
      <Field label="الاسم" value={name} onChange={setName} />
      <Field label="اسم المستخدم" value={username} onChange={setUsername} placeholder="maryam" />
      <Field label="كلمة المرور" value={password} onChange={setPassword} type="password" eye />
      {error ? <div className="notice"><Icon name="alert" size={16} />{error}</div> : null}
      <Button block onClick={async () => {
        setError('');
        try {
          if (!name.trim() || !username.trim() || password.length < 4) throw new Error('اكتب الاسم واسم المستخدم وكلمة مرور من ٤ أحرف');
          await usersRepo.create({ role, name: name.trim(), username: username.trim(), password });
          await onSaved();
        } catch (err) {
          setError((err as Error).message);
        }
      }}>حفظ الحساب</Button>
    </div>
  );
}
