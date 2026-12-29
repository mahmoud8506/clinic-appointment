import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { clinicRepo, doctorsRepo, servicesRepo, usersRepo, visitTypesRepo } from '../data/repo';
import type { Doctor, Service, User, VisitType } from '../data/types';
import { navigate } from '../router';
import { Avatar, Button, Card, Chip, Field, Header, SectionTitle, Sheet, Stepper, useToast } from '../ui/components';
import { Icon } from '../ui/icons';
import { ar, clock12, money, nounAr, shortDate } from '../lib/format';

function lastSeen(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86400000);
  const day = days <= 0 ? 'اليوم' : days === 1 ? 'أمس' : shortDate(iso.slice(0, 10));
  return `${day} ${clock12(hm)}`;
}

/** السعر النهائي للنوع: سعره + أسعار الخدمات المربوطة بيه من صفحة الخدمات. */
function typeTotal(type: VisitType, services: Service[], linked: number[]): number | null {
  if (type.price === null && !linked.length) return null;
  const extra = linked.reduce((sum, id) => {
    const service = services.find((item) => item.id === id);
    return sum + Number(service?.price ?? 0);
  }, 0);
  return Number(type.price ?? 0) + extra;
}

export function DoctorsPage() {
  useEffect(() => {
    const focus = new URLSearchParams(location.hash.split('?')[1] ?? '').get('focus');
    if (!focus) return;
    const target = document.getElementById(focus);
    if (target) setTimeout(() => target.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
  }, []);
  const { clinic, can } = useApp();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [types, setTypes] = useState<VisitType[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [links, setLinks] = useState<Record<number, number[]>>({});
  const [editType, setEditType] = useState<VisitType | null>(null);
  const [addType, setAddType] = useState(false);
  const [editService, setEditService] = useState<Service | null>(null);
  const [addService, setAddService] = useState(false);
  const [addDoctor, setAddDoctor] = useState(false);
  const toast = useToast();
  const canEdit = can('doctors', 'edit');
  const [exam, setExam] = useState(clinic.exam_minutes);
  const [capacity, setCapacity] = useState(clinic.slot_capacity);
  const { refreshClinic } = useApp();

  /** مدة الكشف: بتتكتب في مكان واحد، وبتظبط مدة الأنواع اللي كانت متساوية معاها. */
  async function saveExam(value: number) {
    setExam(value);
    await clinicRepo.update({ exam_minutes: value });
    await refreshClinic();
    await load();
  }
  async function saveCapacity(value: number) {
    setCapacity(value);
    await clinicRepo.update({ slot_capacity: value });
    await refreshClinic();
  }

  const load = useCallback(async () => {
    setDoctors(await doctorsRepo.list());
    setTypes(await visitTypesRepo.list());
    setServices(await servicesRepo.list());
    setLinks(await servicesRepo.links());
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <Header title="أنواع الزيارة والأسعار" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        {/* رقمين بس للعيادة كلها، ومن هنا بيتحددوا — مفيش نسخة تانية في أي صفحة */}
        <SectionTitle meta="قيمة واحدة للعيادة كلها">إعدادات المواعيد</SectionTitle>
        <Card>
          <div className="row-between">
            <div>
              <div className="bold">مدة الكشف</div>
              <div className="muted small">بتحدد عدد المواعيد في الساعة</div>
            </div>
            <Stepper value={exam} onChange={(value) => saveExam(value)} min={5} max={120} suffix="دقيقة" />
          </div>
          <div className="divider" />
          <div className="row-between">
            <div>
              <div className="bold">سعة الموعد</div>
              <div className="muted small">كام مريضة في نفس الوقت</div>
            </div>
            <Stepper value={capacity} onChange={(value) => saveCapacity(value)} min={1} max={10} suffix={nounAr(capacity, 'مريض', 'مريضين', 'مرضى', 'مريض')} />
          </div>
        </Card>

        <div id="types" />
        <SectionTitle meta="السعر لكل نوع — اضغط النوع لتعديله">أنواع الزيارة</SectionTitle>
        <div className="stack">
          {types.map((type) => (
            <Card key={type.id} className="tight" onClick={canEdit ? () => setEditType(type) : undefined}>
              <div className="row-between">
                <div className="row" style={{ gap: 10 }}>
                  <span className="avatar sm" style={{ background: 'var(--plum-bg)', color: 'var(--plum)' }}>{type.name.charAt(0)}</span>
                  <div>
                    <div className="bold">{type.name}</div>
                    <div className="muted small">
                      {(links[type.id] ?? []).length ? `${ar((links[type.id] ?? []).length)} خدمة` : 'بدون خدمات'}
                    </div>
                  </div>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <div style={{ textAlign: 'end' }}>
                    <span className="bold" style={{ color: typeTotal(type, services, links[type.id] ?? []) === null ? 'var(--muted)' : 'var(--rose)' }}>
                      {money(typeTotal(type, services, links[type.id] ?? []))}
                    </span>
                    {(links[type.id] ?? []).length ? (
                      <div className="muted tiny">
                        {money(type.price)} + خدمات {money((typeTotal(type, services, links[type.id] ?? []) ?? 0) - Number(type.price ?? 0))}
                      </div>
                    ) : null}
                  </div>
                  {canEdit ? <span className="chevron"><Icon name="forward" size={18} /></span> : null}
                </div>
              </div>
              {type.price === null ? <div className="muted tiny">اضغط النوع واكتب السعر</div> : null}
            </Card>
          ))}
          {types.length === 0 ? <Card className="center muted">لا توجد أنواع زيارة بعد</Card> : null}
        </div>
        {canEdit ? (
          <div style={{ marginTop: 10 }}>
            <Button variant="ghost" block onClick={() => setAddType(true)}><Icon name="plus" size={16} />إضافة نوع زيارة</Button>
          </div>
        ) : null}

        <div id="services" />
        <SectionTitle meta="الخدمات اللي بتقدمها العيادة، كل واحدة بسعرها">الخدمات</SectionTitle>
        <div className="stack">
          {services.map((service) => (
            <Card key={service.id} className="tight" onClick={canEdit ? () => setEditService(service) : undefined}>
              <div className="row-between">
                <div className="row" style={{ gap: 10 }}>
                  <span className="avatar sm" style={{ background: 'var(--plum-bg)', color: 'var(--plum)' }}>{service.name.charAt(0)}</span>
                  <div>
                    <div className="bold">{service.name}</div>
                    <div className="muted small">خدمة</div>
                  </div>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <span className="bold" style={{ color: service.price === null ? 'var(--muted)' : 'var(--rose)' }}>
                    {money(service.price)}
                  </span>
                  {canEdit ? <span className="chevron"><Icon name="forward" size={18} /></span> : null}
                </div>
              </div>
              {service.price === null ? <div className="muted tiny">اضغط الخدمة واكتب السعر</div> : null}
            </Card>
          ))}
          {services.length === 0 ? <Card className="center muted">لا توجد خدمات مضافة بعد</Card> : null}
        </div>
        {canEdit ? (
          <div style={{ marginTop: 10 }}>
            <Button variant="ghost" block onClick={() => setAddService(true)}><Icon name="plus" size={16} />إضافة خدمة</Button>
          </div>
        ) : null}

        <div id="doctors" />
        <SectionTitle meta="الاسم يظهر على كارت المريضة ورسالة التأكيد">الأطباء</SectionTitle>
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
        {canEdit ? (
          <div style={{ marginTop: 10 }}>
            <Button variant="ghost" block onClick={() => setAddDoctor(true)}><Icon name="plus" size={16} />إضافة طبيب</Button>
          </div>
        ) : null}
      </div>

      <TypeSheet
        open={Boolean(editType)}
        type={editType}
        onClose={() => setEditType(null)}
        onSaved={async (message) => { setEditType(null); toast(message); await load(); }}
      />
      <TypeSheet open={addType} type={null} onClose={() => setAddType(false)} onSaved={async (message) => { setAddType(false); toast(message); await load(); }} />
      <ServiceSheet
        open={Boolean(editService)}
        service={editService}
        onClose={() => setEditService(null)}
        onSaved={async (message) => { setEditService(null); toast(message); await load(); }}
      />
      <ServiceSheet open={addService} service={null} onClose={() => setAddService(false)} onSaved={async (message) => { setAddService(false); toast(message); await load(); }} />
      <DoctorSheet open={addDoctor} onClose={() => setAddDoctor(false)} onSaved={async () => { setAddDoctor(false); await load(); }} />
    </div>
  );
}

function TypeSheet({ open, type, onClose, onSaved }: { open: boolean; type: VisitType | null; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [minutes, setMinutes] = useState('20');
  const [price, setPrice] = useState('');
  const [usedBy, setUsedBy] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [all, setAll] = useState<Service[]>([]);
  const [picked, setPicked] = useState<number[]>([]);

  useEffect(() => {
    if (!open) return;
    setName(type?.name ?? '');
    setMinutes(String(type?.minutes ?? 20));
    setPrice(type?.price === null || type?.price === undefined ? '' : String(type.price));
    setUsedBy(null);
    setConfirmDelete(false);
    setPicked([]);
    servicesRepo.list().then(setAll);
    if (type) {
      visitTypesRepo.usageCount(type.id).then(setUsedBy);
      servicesRepo.forType(type.id).then((rows) => setPicked(rows.map((row) => row.id)));
    }
  }, [open, type]);

  const pickedTotal = all
    .filter((service) => picked.includes(service.id))
    .reduce((sum, service) => sum + Number(service.price ?? 0), 0);
  const sheetTotal = Number(price || 0) + pickedTotal;

  return (
    <Sheet open={open} onClose={onClose} title={type ? 'تعديل نوع الزيارة' : 'نوع زيارة جديد'}>
      <div className="stack">
        <Field label="الاسم" value={name} onChange={setName} placeholder="كشف" />
        <div className="row" style={{ gap: 10 }}>
          {/* المدة بقت واحدة للعيادة من «مدة الكشف» — مفيش مدة لكل نوع */}

          <div className="grow"><Field label="السعر (ج.م)" value={price} onChange={setPrice} inputMode="numeric" placeholder="٣٠٠" /></div>
        </div>
        <div className="muted tiny">السعر بيظهر على كارت الحجز وفي الفاتورة، وتقدر تسيبه فاضي لو النوع بدون سعر.</div>

        <div>
          <div className="field-label" style={{ marginBottom: 6 }}>خدمات بتتحسب مع النوع</div>
          {all.length === 0 ? (
            <div className="muted tiny">ضيف خدمات من قسم «الخدمات» تحت، وبعدها اربطها بالنوع هنا.</div>
          ) : (
            <div className="wrap" style={{ justifyContent: 'flex-start' }}>
              {all.map((service) => {
                const on = picked.includes(service.id);
                return (
                  <button
                    key={service.id}
                    className={`seg-item ${on ? 'active' : ''}`}
                    onClick={() => setPicked((prev) => (on ? prev.filter((id) => id !== service.id) : [...prev, service.id]))}
                  >
                    {service.name} · {money(service.price)}
                  </button>
                );
              })}
            </div>
          )}
          <div className="muted tiny" style={{ marginTop: 6 }}>
            سعر الخدمة بيتقرأ من قسم الخدمات — ما بتتكتبش هنا تاني.
          </div>
        </div>

        <div className="kv" style={{ borderTop: '1px dashed var(--line)', paddingTop: 8 }}>
          <span className="k bold">إجمالي النوع</span>
          <span className="v bold" style={{ color: 'var(--rose)' }}>{money(sheetTotal)}</span>
        </div>

        <Button block onClick={async () => {
          const payload = { name: name.trim() || 'زيارة', minutes: Number(minutes) || 20, price: price ? Number(price) : null };
          const id = type ? type.id : await visitTypesRepo.create(payload);
          if (type) await visitTypesRepo.update(type.id, payload);
          await servicesRepo.setForType(id, picked);
          await onSaved(type ? 'تم تحديث نوع الزيارة' : 'تمت إضافة نوع الزيارة');
        }}>حفظ</Button>
        {type ? (
          confirmDelete ? (
            <div className="notice">
              <Icon name="alert" size={16} />
              <div>
                النوع مستخدم في {ar(usedBy ?? 0)} حجز. الحجوزات دي هتفضل باسم النوع القديم، والنوع هيتشال من قائمة الحجز الجديدة.
                <div style={{ marginTop: 8 }}>
                  <Button variant="ghost" block className="btn-sm" onClick={async () => { await visitTypesRepo.remove(type.id); await onSaved('تم حذف نوع الزيارة'); }}>
                    تأكيد الحذف
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <Button variant="ghost" block onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={16} />حذف النوع
            </Button>
          )
        ) : null}
      </div>
    </Sheet>
  );
}

function ServiceSheet({ open, service, onClose, onSaved }: { open: boolean; service: Service | null; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(service?.name ?? '');
    setPrice(service?.price === null || service?.price === undefined ? '' : String(service.price));
  }, [open, service]);

  return (
    <Sheet open={open} onClose={onClose} title={service ? 'تعديل الخدمة' : 'خدمة جديدة'}>
      <div className="stack">
        <Field label="اسم الخدمة" value={name} onChange={setName} placeholder="مثال: سونار مهبلي" />
        <Field label="السعر (ج.م)" value={price} onChange={setPrice} inputMode="numeric" placeholder="٢٥٠" />
        <Button block onClick={async () => {
          const payload = { name: name.trim() || 'خدمة', price: price ? Number(price) : null };
          if (service) await servicesRepo.update(service.id, payload);
          else await servicesRepo.create(payload);
          await onSaved(service ? 'تم تحديث الخدمة' : 'تمت إضافة الخدمة');
        }}>حفظ</Button>
        {service ? (
          <Button variant="ghost" block onClick={async () => { await servicesRepo.remove(service.id); await onSaved('تم حذف الخدمة'); }}>
            <Icon name="trash" size={16} />حذف الخدمة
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
      <div className="wrap" style={{ justifyContent: 'flex-start' }}>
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
