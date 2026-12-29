import { useCallback, useEffect, useRef, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { auditRepo, bookingsRepo, clearClinicData, clinicRepo, hoursRepo, zeroDatabase } from '../data/repo';
import { databaseFile, getDriver, replaceDatabaseFile } from '../data/db';
import { backupsRepo } from '../data/backups';
import { readSync } from '../data/sync-config';
import { clearPasscode, hasPasscode, savePasscode } from '../lib/passcode';
import { qrDataUrl } from '../lib/qr';
import { connectSync, disconnectSync, pendingCount, syncNow } from '../lib/sync';
import { seedDemoData } from '../data/seed';
import type { WorkHours } from '../data/types';
import { WEEKDAYS, clock12, todayISO } from '../lib/format';
import { flushOutbox, fullSync, syncState } from '../lib/sheet-sync';
import { MESSAGE_TOKENS, fillMessage } from '../lib/message';
import { Button, Card, Chip, Field, Header, QrImage, RowLink, SectionTitle, Sheet, StatusChip, Stepper, useToast } from '../ui/components';
import { STATUS_FLOW } from '../data/types';
import { Icon } from '../ui/icons';
import { HoursEditor, hoursProblems } from '../ui/hours-editor';
import { ar, countNoun, longDate, nounAr } from '../lib/format';
import { formatPhone } from '../data/repo';
import type { Clinic } from '../data/types';
import { downloadFile, readLogo } from '../lib/image';
import { navigate } from '../router';

export function SettingsPage() {
  const { clinic } = useApp();
  const toast = useToast();
  const [wipeOpen, setWipeOpen] = useState(false);
  const [zeroOpen, setZeroOpen] = useState(false);
  return (
    <div>
      <Header title="إعدادات العيادة" onBack backTo="/dashboard" actions={<HeaderActions />} />
      <div className="screen">
        <SectionTitle>العيادة</SectionTitle>
        <Card className="tight" style={{ padding: '4px 12px' }}>
          <RowLink icon="home" title="بيانات العيادة" subtitle="الاسم والعنوان والتليفون والشعار" onClick={() => navigate('/settings-clinic')} />
          <RowLink icon="calendar" title="أيام وساعات العمل" subtitle="أيام الأسبوع ومواعيد الفتح والإغلاق" onClick={() => navigate('/settings-hours')} />
        </Card>

        <SectionTitle meta="بالترتيب، وكل حالة بلونها">حالات الحجز</SectionTitle>
        <Card className="tight">
          <div className="wrap" style={{ justifyContent: 'flex-start' }}>
            {STATUS_FLOW.map((status) => (
              <StatusChip key={status} status={status} />
            ))}
          </div>
          <div className="muted tiny" style={{ marginTop: 8 }}>
            قيد التنفيذ ← محجوز ← وصلت العيادة ← في الكشف ← خلصت.
            <br />
            الحجز اللي بيجي من المريضة يبدأ «قيد التنفيذ» لحد ما العيادة تأكده، واللي بيتعمل في العيادة يبدأ «محجوز» على طول.
          </div>
        </Card>

        <SectionTitle>الحجز والتواصل</SectionTitle>
        <Card className="tight" style={{ padding: '4px 12px' }}>
          <RowLink icon="whatsapp" title="رسالة الواتساب" subtitle="نص التأكيد والتذكير" tone="green" onClick={() => navigate('/settings-booking')} />
          <RowLink icon="chart" title="شاشة الاستقبال" subtitle="تابلت يعرض الدور الحالي والذي بعده" onClick={() => navigate('/queue')} />
          <RowLink icon="qr" title="كود الدخول عند الباب" subtitle="المريضة تمسحه فتحجز أو تسجل وصولها" onClick={() => navigate('/settings-booking')} />
        </Card>

        <SectionTitle>البيانات</SectionTitle>
        <Card className="tight" style={{ padding: '4px 12px' }}>
          <RowLink icon="file" title="أنواع الزيارة والأسعار" subtitle="مدة الكشف وسعة الموعد وأنواع الزيارات والخدمات — صفحة واحدة" onClick={() => navigate('/doctors')} />
          <RowLink icon="users" title="ملف المرضى" subtitle="كل الملفات — بحث بالموبايل أو رقم الملف" onClick={() => navigate('/patients')} />
          <RowLink icon="download" title="النسخ الاحتياطي" subtitle="نسخة من بيانات التطبيق" onClick={() => navigate('/settings-backup')} />
          <RowLink icon="file" title="سجل التغييرات" subtitle="مين غير أو ألغى موعد وامتى" onClick={() => navigate('/settings-log')} />
          <RowLink icon="file" title="الشيت (Google Sheet)" subtitle="رابط الـ Web App — الكتابة منه للشيت، والشيت للقراءة بس" onClick={() => navigate('/settings-sheet')} />
          <RowLink icon="lock" title="قفل التطبيق" subtitle="رقم سري يفتح بيه البرنامج على الموبايل" onClick={() => navigate('/settings-lock')} />
          <RowLink icon="qr" title="QR الحجز" subtitle="كود يفتح صفحة الحجز — للكارت وفيسبوك" onClick={() => navigate('/settings-qr')} />
          <RowLink icon="users" title="الربط بالموقع" subtitle="مزامنة مع Turso — التطبيق بيفضل شغال من غير نت" onClick={() => navigate('/settings-shared')} />
          <RowLink icon="trash" title="مسح الحجوزات والزيارات" subtitle="يمسح الحجوزات وحالاتها والزيارات والإيراد — ملفات المرضى تفضل" onClick={() => setWipeOpen(true)} />
          <RowLink icon="alert" title="تصفير قاعدة البيانات" subtitle="يمسح كل حاجة: المرضى والحجوزات والزيارات — الإعدادات تفضل" onClick={() => setZeroOpen(true)} />
          <RowLink icon="users" title="حسابات الفريق" subtitle="الطبيب والسكرتيرة" onClick={() => navigate('/team')} />
          <RowLink icon="lock" title="الصلاحيات" subtitle="عرض وإخفاء وإضافة وتعديل لكل صفحة" onClick={() => navigate('/permissions')} />
        </Card>

        <Sheet open={zeroOpen} onClose={() => setZeroOpen(false)} title="تصفير قاعدة البيانات">
          <div className="stack">
            <div className="notice">
              <Icon name="alert" size={16} />
              هيتشال كل حاجة: ملفات المرضى وحساباتهم والحجوزات وحالاتها والزيارات والمدفوعات والإشعارات وسجل التغييرات. بيانات العيادة وساعات العمل وأنواع الزيارة والخدمات وحسابات الفريق بتفضل.
            </div>
            <Button variant="primary" block onClick={async () => { await zeroDatabase(); setZeroOpen(false); toast('اتصفّرت قاعدة البيانات'); }}>امسح كل حاجة</Button>
            <Button variant="ghost" block onClick={() => setZeroOpen(false)}>إلغاء</Button>
          </div>
        </Sheet>

        <Sheet open={wipeOpen} onClose={() => setWipeOpen(false)} title="مسح البيانات التجريبية">
          <div className="stack">
            <div className="notice">
              <Icon name="alert" size={16} />
              هيتشال كل الحجوزات وحالاتها والزيارات والمدفوعات والإشعارات وسجل التغييرات. ملفات المرضى وبيانات العيادة وساعات العمل وأنواع الزيارة والخدمات وحسابات الفريق بتفضل زي ما هي.
            </div>
            <Button
              variant="primary"
              block
              onClick={async () => {
                await clearClinicData();
                setWipeOpen(false);
                toast('اتمسحت البيانات التجريبية');
              }}
            >
              امسح البيانات
            </Button>
            <Button variant="ghost" block onClick={() => setWipeOpen(false)}>إلغاء</Button>
          </div>
        </Sheet>
      </div>
    </div>
  );
}

export function HoursPage() {
  const { refreshClinic } = useApp();
  const [hours, setHours] = useState<WorkHours[]>([]);
  const toast = useToast();

  useEffect(() => { hoursRepo.list().then(setHours); }, []);

  return (
    <div>
      <Header title="أيام وساعات العمل" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <HoursEditor
          value={hours}
          onChange={setHours}
          onCommit={async (day) => {
            await hoursRepo.update(day.dow, day);
          }}
        />
        <div style={{ marginTop: 16 }}>
          <Button block onClick={async () => {
            const problems = hoursProblems(hours);
            if (problems.length) {
              const names = problems.map((p) => WEEKDAYS[p.dow]).join('، ');
              toast(`كمّل ساعات ${names} الأول — اليوم المفتوح لازم يكون له فترة كاملة`);
              return;
            }
            for (const day of hours) await hoursRepo.update(day.dow, day);
            await refreshClinic();
            toast('تم حفظ التعديلات');
          }}>حفظ التعديلات</Button>
        </div>
      </div>
    </div>
  );
}

export function ClinicInfoPage() {
  const { clinic, refreshClinic } = useApp();
  const [form, setForm] = useState({ ...clinic });
  const toast = useToast();
  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  async function pickLogo(file: File | null) {
    if (!file) return;
    try { set({ logo: await readLogo(file) }); } catch { toast('تعذر قراءة الصورة'); }
  }

  return (
    <div>
      <Header title="بيانات العيادة" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <div className="row" style={{ gap: 12, marginBottom: 14 }}>
          <label style={{ width: 78, height: 78, borderRadius: 22, background: 'var(--plum-bg)', display: 'grid', placeItems: 'center', overflow: 'hidden', color: 'var(--plum)' }}>
            {form.logo ? <img src={form.logo} alt="الشعار" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Icon name="plus" size={22} />}
            <input type="file" accept="image/*" hidden onChange={(event) => pickLogo(event.target.files?.[0] ?? null)} />
          </label>
          <div className="grow">
            <div className="bold">شعار العيادة</div>
            <div className="muted small">يظهر في شاشة الدخول وفي كل الصفحات.</div>
            {form.logo ? <button className="btn-plain" onClick={() => set({ logo: null })}>إزالة الشعار</button> : null}
          </div>
        </div>
        <div className="stack">
          <Field label="اسم العيادة" value={form.name} onChange={(value) => set({ name: value })} />
          <div className="row" style={{ gap: 10 }}>
            <div style={{ width: 96 }}><Field label="اللقب" value={form.doctor_title} onChange={(value) => set({ doctor_title: value })} /></div>
            <div className="grow"><Field label="اسم الطبيب" value={form.doctor_name} onChange={(value) => set({ doctor_name: value })} /></div>
          </div>
          <Field label="التخصص" value={form.specialty} onChange={(value) => set({ specialty: value })} />
          <div>
            <div className="muted tiny" style={{ marginBottom: 6 }}>التخصص في شاشة الدخول</div>
            <div className="row" style={{ gap: 8 }}>
              <button
                className={`slot ${Number(form.specialty_lines ?? 1) === 1 ? 'active' : ''}`}
                onClick={() => set({ specialty_lines: 1 })}
              >سطر واحد</button>
              <button
                className={`slot ${Number(form.specialty_lines ?? 1) === 2 ? 'active' : ''}`}
                onClick={() => set({ specialty_lines: 2 })}
              >سطرين</button>
            </div>
          </div>
          <Field label="تليفون العيادة" value={form.phone} onChange={(value) => set({ phone: value })} inputMode="tel" />
          <Field label="العنوان" value={form.address} onChange={(value) => set({ address: value })} />
          <Button block onClick={async () => {
            await clinicRepo.update({
              name: form.name, doctor_name: form.doctor_name, doctor_title: form.doctor_title,
              specialty: form.specialty, specialty_lines: Number(form.specialty_lines ?? 1),
              phone: form.phone, address: form.address, logo: form.logo,
            });
            await refreshClinic();
            toast('تم حفظ بيانات العيادة');
          }}>حفظ</Button>
        </div>
      </div>
    </div>
  );
}

export function BookingSettingsPage() {
  const { clinic, refreshClinic } = useApp();
  const [doorOpen, setDoorOpen] = useState(false);
  const [template, setTemplate] = useState(clinic.whatsapp_template);
  const [reminder, setReminder] = useState(clinic.whatsapp_reminder ?? '');
  const [address, setAddress] = useState(clinic.address ?? '');
  const [lat, setLat] = useState(clinic.lat === null || clinic.lat === undefined ? '' : String(clinic.lat));
  const [lng, setLng] = useState(clinic.lng === null || clinic.lng === undefined ? '' : String(clinic.lng));
  const toast = useToast();

  return (
    <div>
      <Header title="الحجز والتواصل" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <SectionTitle meta="كل رسالة ليها نصها، وبتتعدل من هنا">رسايل الواتساب</SectionTitle>
        <TemplateEditor
          label="قبول الحجز"
          when="بتتبعت أول ما الحجز يتأكد — من كارت الحجز في «مواعيد اليوم» ومن ملف المريضة («إرسال تأكيد واتساب»)."
          value={template}
          onChange={setTemplate}
        />
        <TemplateEditor
          label="تذكير"
          when="بتتبعت قبل الموعد — من كارت الموعد في «مواعيد اليوم» («إرسال تذكير»)."
          value={reminder}
          onChange={setReminder}
        />

        <SectionTitle meta="بيظهر تحت الكود وعلى الورق">موقع العيادة</SectionTitle>
        <Card>
          <Field label="العنوان" value={address} onChange={setAddress} placeholder="مثال: شارع الجمهورية، المنصورة" />
          <div className="row" style={{ gap: 10, marginTop: 10 }}>
            <div className="grow"><Field label="خط العرض (اختياري)" value={lat} onChange={setLat} inputMode="decimal" placeholder="31.04" /></div>
            <div className="grow"><Field label="خط الطول (اختياري)" value={lng} onChange={setLng} inputMode="decimal" placeholder="31.38" /></div>
          </div>
          <div className="muted tiny" style={{ marginTop: 8 }}>
            الإحداثيات اختيارية — بتتطبع تحت الكود لو حبيت، ومش محتاجة أي خدمة خرائط.
          </div>
        </Card>

        <SectionTitle>شاشة الاستقبال وكود الباب</SectionTitle>
        <Card className="tight">
          <div className="row-between">
            <div>
              <div className="bold">شاشة الاستقبال</div>
              <div className="muted small">تابلت في الاستقبال يعرض الدور الحالي</div>
            </div>
            <Button variant="ghost" className="btn-sm" onClick={() => navigate('/queue')}>فتح</Button>
          </div>
          <div className="divider" />
          <div className="row-between">
            <div>
              <div className="bold">كود الدخول عند الباب</div>
              <div className="muted small">كارت QR يفتح صفحة الحجز للمريضة</div>
            </div>
            <Button variant="ghost" className="btn-sm" onClick={() => setDoorOpen(true)}>توليد الكود</Button>
          </div>
        </Card>

        <Sheet open={doorOpen} onClose={() => setDoorOpen(false)} title="كود الدخول عند الباب">
          <DoorCode clinic={clinic} />
        </Sheet>

        <div style={{ marginTop: 16 }}>
          <Button block onClick={async () => {
            await clinicRepo.update({
              whatsapp_template: template,
              whatsapp_reminder: reminder,
              address: address.trim(),
              lat: lat.trim() ? Number(lat) : null,
              lng: lng.trim() ? Number(lng) : null,
            });
            await refreshClinic();
            toast('تم الحفظ');
          }}>حفظ</Button>
        </div>
      </div>
    </div>
  );
}

/** رموز جاهزة تتضاف بنقرة جوه الرسالة، وأي إيموجي من الكيبورد بيتحفظ زي ما هو. */
const SYMBOLS = ['📅', '⏰', '📍', '❤️', '✅', '✨', '📞', '😊', '🎉', '💐', '🩺', '🚗'];


function TemplateEditor({ label, when, value, onChange }: { label: string; when: string; value: string; onChange: (next: string) => void }) {
  const { clinic } = useApp();
  const ref = useRef<HTMLTextAreaElement>(null);

  /** الرمز بيتحط مكان المؤشر بالظبط، والباقي بيفضل زي ما هو. */
  function insert(symbol: string) {
    const element = ref.current;
    if (!element) { onChange(value + symbol); return; }
    const start = element.selectionStart ?? value.length;
    const end = element.selectionEnd ?? value.length;
    const next = value.slice(0, start) + symbol + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start + symbol.length, start + symbol.length);
    });
  }

  // المعاينة ببيانات حقيقية: أقرب حجز في العيادة، ولو مفيش ببيانات مثال
  const [sample, setSample] = useState<{ name: string; visit: string; day: string; time: string; ref: string } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const rows = await bookingsRepo.byDate(todayISO());
      const row = rows.find((item) => item.status !== 'cancelled');
      if (!alive) return;
      if (row) {
        setSample({ name: row.patient_name, visit: row.visit_name, day: longDate(row.date), time: clock12(row.time), ref: row.ref });
      }
    })();
    return () => { alive = false; };
  }, []);

  const example = fillMessage(value, {
    patient: sample?.name ?? 'ندى محمود',
    clinic: clinic.name || 'عيادة',
    doctor: `${clinic.doctor_title} ${clinic.doctor_name}`.trim(),
    phone: clinic.phone || '',
    date: sample?.day ?? 'الخميس 31 ديسمبر',
    time: sample?.time ?? '10:00 ص',
    visit: sample?.visit ?? 'متابعة حمل',
    ref: sample?.ref ?? 'A-31-1',
  });

  return (
    <Card>
      <div className="row-between" style={{ marginBottom: 6 }}>
        <span className="bold">{label}</span>
        <span className="muted tiny">{ar(value.length)} حرف</span>
      </div>
      <div className="muted tiny" style={{ marginBottom: 8 }}>{when}</div>
      <div className="muted tiny" style={{ marginBottom: 6 }}>دوس على أي واحد يحط مكانه في الرسالة:</div>
      <div className="wrap" style={{ justifyContent: 'flex-start', gap: 6, marginBottom: 10 }}>
        {MESSAGE_TOKENS.map(([token, label]) => (
          <button key={token} className="slot" onClick={() => insert(token)} aria-label={`إضافة ${label}`} style={{ fontSize: 12.5, padding: '6px 10px' }}>
            {label}
          </button>
        ))}
      </div>
      <textarea
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={4}
        style={{ width: '100%', border: '1px solid var(--border)', borderRadius: 14, padding: 12, fontSize: 14, background: '#fff' }}
      />
      <div className="muted tiny" style={{ margin: '10px 0 6px' }}>رموز تضيفها بنقرة (أو اكتب إيموجي من الكيبورد):</div>
      <div className="wrap" style={{ justifyContent: 'flex-start', gap: 6 }}>
        {SYMBOLS.map((symbol) => (
          <button key={symbol} className="slot" onClick={() => insert(symbol)} aria-label={`إضافة ${symbol}`} style={{ fontSize: 17, padding: '6px 10px' }}>
            {symbol}
          </button>
        ))}
      </div>
      <div className="field-label" style={{ marginTop: 12 }}>مثال للمريضة</div>
      <div style={{ background: '#e7ffdb', borderRadius: 14, padding: 12, fontSize: 13.5, whiteSpace: 'pre-wrap' }}>
        {example}
      </div>
    </Card>
  );
}

/** كود الباب: QR على رابط الحجز المنشور، بالاسم و«احجزي من هنا»، وينزل صورة للطباعة. */
function DoorCode({ clinic }: { clinic: Clinic }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const toast = useToast();
  const { refreshClinic } = useApp();

  const defaultUrl = `${location.origin}${location.pathname}#/guest`;
  const [link, setLink] = useState(clinic.door_link || defaultUrl);
  const [linkError, setLinkError] = useState('');
  const bookingUrl = clinic.door_link || defaultUrl;

  /** اللينك لازم يكون لينك فعلاً قبل ما نبني منه QR. */
  function checkLink(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return 'اكتب اللينك';
    if (!/^https?:\/\//i.test(trimmed)) return 'اللينك لازم يبدأ بـ http:// أو https://';
    try { new URL(trimmed); } catch { return 'اللينك مش صحيح'; }
    return '';
  }

  async function saveLink() {
    const problem = checkLink(link);
    setLinkError(problem);
    if (problem) return;
    await clinicRepo.update({ door_link: link.trim() });
    await refreshClinic();
    toast('تم حفظ اللينك');
  }

  async function download() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'كود-الحجز.png';
    a.click();
    toast('تم تنزيل الكود');
  }

  useEffect(() => {
    (async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const W = 1200;
      const H = 1600;
      canvas.width = W;
      canvas.height = H;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#f0dbe4';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, W - 8, H - 8);
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      ctx.fillStyle = '#c2185b';
      ctx.font = '800 62px "Cairo", "Tajawal", system-ui, sans-serif';
      ctx.fillText(clinic.name || 'العيادة', W / 2, 150);
      ctx.fillStyle = '#2b1b23';
      ctx.font = '800 84px "Cairo", "Tajawal", system-ui, sans-serif';
      ctx.fillText('احجزي من هنا', W / 2, 290);
      const src = await qrDataUrl(bookingUrl);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = src;
      });
      ctx.drawImage(img, W / 2 - 380, 360, 760, 760);
      ctx.fillStyle = '#6a1b9a';
      ctx.font = '700 44px "Cairo", "Tajawal", system-ui, sans-serif';
      ctx.fillText('امسحي الكود بالموبايل واحجزي موعدك', W / 2, 1240);
      ctx.fillStyle = '#9b8a92';
      ctx.font = '400 34px "Cairo", "Tajawal", system-ui, sans-serif';
      if (clinic.address) ctx.fillText(clinic.address, W / 2, 1330);
      if (clinic.lat !== null && clinic.lat !== undefined && clinic.lng !== null && clinic.lng !== undefined) {
        ctx.fillText(`${clinic.lat}, ${clinic.lng}`, W / 2, 1370);
      }
      if (clinic.phone) ctx.fillText(formatPhone(clinic.phone), W / 2, 1420);
    })();
  }, [clinic]);

  return (
    <div className="stack">
      <div className="center bold small">{clinic.name || 'العيادة'}</div>
      <div className="center" style={{ fontSize: 20, fontWeight: 800 }}>احجزي من هنا</div>
      <div style={{ border: '1px solid var(--line)', borderRadius: 20, padding: 8 }}>
        <QrImage text={bookingUrl} size={220} />
      </div>
      <div className="muted tiny center" dir="ltr">{bookingUrl}</div>
      <Field label="لينك الكود" value={link} onChange={(value) => { setLink(value); setLinkError(''); }} placeholder={defaultUrl} />
      {linkError ? <div className="notice">{linkError}</div> : null}
      <div className="row" style={{ gap: 8 }}>
        <Button variant="ghost" block onClick={() => { setLink(defaultUrl); setLinkError(''); }}>اللينك الافتراضي</Button>
        <Button block onClick={saveLink}>حفظ اللينك</Button>
      </div>

      {clinic.address ? <div className="center small">{clinic.address}</div> : null}
      {clinic.lat !== null && clinic.lat !== undefined && clinic.lng !== null && clinic.lng !== undefined ? (
        <div className="center muted tiny" dir="ltr">{clinic.lat}, {clinic.lng}</div>
      ) : null}
      <Button block onClick={download}>تنزيل كود للطباعة</Button>
      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
}

export function BackupPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [copies, setCopies] = useState<Array<{ id: string; at: string; size: number }>>([]);
  const toast = useToast();

  const loadCopies = useCallback(async () => setCopies(await backupsRepo.list()), []);
  useEffect(() => { loadCopies(); }, [loadCopies]);

  return (
    <div>
      <Header title="النسخ الاحتياطي" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <Card>
          <div className="bold">نسخة من البيانات</div>
          <div className="muted small">ملف قاعدة البيانات كامل. احفظه في مكان آمن.</div>
          <div style={{ marginTop: 12 }}>
            <Button block onClick={() => {
              const file = databaseFile();
              if (!file) { toast('لا توجد بيانات'); return; }
              downloadFile(`clinic-backup-${new Date().toISOString().slice(0, 10)}.db`, file, 'application/octet-stream');
              toast('تم تنزيل النسخة');
            }}><Icon name="download" size={16} />تنزيل نسخة</Button>
          </div>
          <div style={{ marginTop: 10 }}>
            <Button variant="ghost" block onClick={() => fileRef.current?.click()}>استعادة من نسخة</Button>
            <input ref={fileRef} type="file" accept=".db,application/octet-stream" hidden onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const bytes = new Uint8Array(await file.arrayBuffer());
              await replaceDatabaseFile(bytes);
              toast('تمت الاستعادة، جارٍ إعادة التشغيل');
              setTimeout(() => location.reload(), 800);
            }} />
          </div>
        </Card>

        <SectionTitle meta="زي الواتس: نسخة كل يوم تلقائي، وتقدر تعمل نسخة دلوقتي">نسخ محفوظة جوه التطبيق</SectionTitle>
        <Card>
          <Button block onClick={async () => {
            const file = databaseFile();
            if (!file) { toast('لا توجد بيانات'); return; }
            await backupsRepo.save(file);
            await loadCopies();
            toast('تم عمل نسخة');
          }}><Icon name="download" size={16} />نسخة احتياطية الآن</Button>
          <div className="muted tiny" style={{ marginTop: 8 }}>
            بيتحفظ آخر ٥ نسخ، والأقدم بيتشال لوحده. النسخة اليومية بتتعمل أول ما تفتح التطبيق في اليوم.
          </div>
          <div className="stack" style={{ marginTop: 10 }}>
            {copies.map((copy) => (
              <div key={copy.id} className="row-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                <div>
                  <div className="bold small">{longDate(copy.at.slice(0, 10))}</div>
                  <div className="muted tiny">{ar(Math.max(1, Math.round(copy.size / 1024)))} كيلوبايت</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn-plain" onClick={async () => {
                    const bytes = await backupsRepo.get(copy.id);
                    if (!bytes) { toast('النسخة مش موجودة'); return; }
                    downloadFile(`clinic-backup-${copy.at.slice(0, 10)}.db`, bytes, 'application/octet-stream');
                    toast('تم تنزيل النسخة');
                  }}>تنزيل</button>
                  <button className="btn-plain" onClick={async () => {
                    const bytes = await backupsRepo.get(copy.id);
                    if (!bytes) { toast('النسخة مش موجودة'); return; }
                    await replaceDatabaseFile(bytes);
                    toast('تمت الاستعادة، جارٍ إعادة التشغيل');
                    setTimeout(() => location.reload(), 800);
                  }}>استعادة</button>
                </div>
              </div>
            ))}
            {copies.length === 0 ? <div className="muted small center">لا توجد نسخ بعد</div> : null}
          </div>
        </Card>

        <SectionTitle>بيانات تجريبية</SectionTitle>
        <Card>
          <div className="muted small">تملأ التطبيق بمرضى ومواعيد وهمية للتجربة. تستبدل البيانات الحالية.</div>
          <div style={{ marginTop: 12 }}>
            <Button variant="ghost" block onClick={async () => {
              await seedDemoData(getDriver());
              toast('تم تحميل البيانات التجريبية');
              setTimeout(() => location.reload(), 800);
            }}>تحميل بيانات تجريبية</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function LogPage() {
  const [rows, setRows] = useState<Array<{ id: number; at: string; actor: string; action: string; detail: string }>>([]);
  const load = useCallback(async () => setRows(await auditRepo.list()), []);
  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <Header title="سجل التغييرات" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <div className="stack">
          {rows.map((row) => (
            <Card key={row.id} className="tight">
              <div className="row-between">
                <span className="bold">{row.action}</span>
                <span className="muted tiny">{longDate(row.at.slice(0, 10))}</span>
              </div>
              <div className="muted small">{row.actor}{row.detail ? ` · ${row.detail}` : ''}</div>
            </Card>
          ))}
          {rows.length === 0 ? <Card className="center muted">لا توجد تغييرات مسجلة</Card> : null}
        </div>
      </div>
    </div>
  );
}


/** قفل التطبيق: رقم سري على الجهاز. */
export function PasscodePage() {
  const toast = useToast();
  const [on, setOn] = useState(() => hasPasscode());
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');

  async function turnOn() {
    if (pin.length < 4) { setError('الرقم لازم 4 أرقام على الأقل'); return; }
    if (pin !== again) { setError('الرقمين مش زي بعض'); return; }
    await savePasscode(pin);
    setOn(true); setPin(''); setAgain(''); setError('');
    toast('القفل اتشغّل — هيتطلب الرقم أول ما تفتح التطبيق');
  }

  function turnOff() {
    clearPasscode();
    setOn(false);
    toast('القفل اتقفل');
  }

  return (
    <div>
      <Header title="قفل التطبيق" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <Card>
          <div className="row-between">
            <div className="bold">الحالة</div>
            <Chip tone={on ? 'green' : 'muted'}>{on ? 'مقفول' : 'مفتوح'}</Chip>
          </div>
          <div className="muted small" style={{ marginTop: 8 }}>
            الرقم بيتحفظ على الجهاز كبصمة مش كرقم، ومش بيطلع لأي مكان. القفل بيمنع أي حد يفتح
            التطبيق ويشوف المرضى لو الموبايل اتفتح في إيده.
          </div>
        </Card>

        <SectionTitle>{on ? 'تغيير الرقم' : 'تشغيل القفل'}</SectionTitle>
        <Card>
          <Field label="الرقم السري" value={pin} onChange={(value) => { setPin(value.replace(/\D/g, '').slice(0, 8)); setError(''); }} inputMode="numeric" placeholder="4 أرقام أو أكتر" />
          <div style={{ marginTop: 10 }}>
            <Field label="تأكيد الرقم" value={again} onChange={(value) => { setAgain(value.replace(/\D/g, '').slice(0, 8)); setError(''); }} inputMode="numeric" />
          </div>
          {error ? <div className="notice" style={{ marginTop: 10 }}><Icon name="alert" size={16} />{error}</div> : null}
          <div style={{ marginTop: 12 }}>
            <Button block onClick={turnOn}>{on ? 'حفظ الرقم الجديد' : 'تشغيل القفل'}</Button>
          </div>
          {on ? (
            <div style={{ marginTop: 10 }}>
              <Button variant="ghost" block onClick={turnOff}>إقفال الميزة (شيل الرقم)</Button>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

/** QR الحجز: كود يفتح صفحة الحجز على الموقع. */
export function BookingQrPage() {
  const toast = useToast();
  const config = readSync();
  const [url, setUrl] = useState(config.server || 'https://dr-mmclinic.pages.dev');
  const [image, setImage] = useState('');

  useEffect(() => {
    qrDataUrl(url.trim()).then(setImage).catch(() => setImage(''));
  }, [url]);

  return (
    <div>
      <Header title="QR الحجز" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <Card>
          <div className="muted small">
            الكود ده بيفتح صفحة حجز المريضة على الموقع. اطبعه على كارت العيادة أو حطه في صورة
            فيسبوك، والمريضة تمسحه بكاميرا الموبايل وتحجز لوحدها.
          </div>
          <div style={{ marginTop: 10 }}>
            <Field label="رابط صفحة الحجز" value={url} onChange={setUrl} placeholder="https://dr-mmclinic.pages.dev" />
          </div>
        </Card>

        <SectionTitle meta="امسحه بالكاميرا">الكود</SectionTitle>
        <Card>
          {image ? <img src={image} alt="QR الحجز" style={{ width: '100%', maxWidth: 320, display: 'block', margin: '0 auto' }} /> : <div className="muted center">جارٍ الرسم…</div>}
          <div style={{ marginTop: 12 }}>
            <Button variant="ghost" block onClick={() => { navigator.clipboard?.writeText(url.trim()); toast('الرابط اتنسخ'); }}>نسخ الرابط</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

/**
 * «الربط بالموقع»: التطبيق بيفضل شغال على قاعدة الجهاز، وبيرفع اللي بيتكتب
 * للسيرفر أول ما النت يبقى موجود. تسجيل الدخول مرة واحدة بحساب الفريق،
 * والتوكن بيتخزن على الجهاز بس.
 */
export function SharedDbPage() {
  const toast = useToast();
  const [config, setConfig] = useState(readSync());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => {
    pendingCount().then(setPending).catch(() => setPending(null));
  }, [config.enabled]);

  async function connect() {
    if (!config.server.trim() || !username.trim() || !password) {
      setError('اكتب عنوان الموقع واسم المستخدم وكلمة السر');
      return;
    }
    setBusy(true); setError(''); setResult('');
    const answer = await connectSync(config.server, username, password);
    setBusy(false);
    if (!answer.ok) {
      setError(answer.message === 'bad_login' ? 'اسم المستخدم أو كلمة السر غلط' : (answer.message || 'مش قادر أدخل'));
      return;
    }
    setConfig(readSync());
    setPassword('');
    toast(`اتربط بحساب ${answer.name ?? ''}`.trim());
    const done = await syncNow();
    setResult(done.ok ? `اتزامن: طلع ${done.pushed} واتنزل ${done.applied}` : `المزامنة: ${done.message}`);
    pendingCount().then(setPending).catch(() => setPending(null));
  }

  async function runNow() {
    setBusy(true); setError(''); setResult('');
    const done = await syncNow();
    setBusy(false);
    setConfig(readSync());
    setResult(done.ok ? `اتزامن: طلع ${done.pushed} واتنزل ${done.applied}${done.conflicts ? ` · ${done.conflicts} تعارض محفوظ` : ''}${done.message ? ` · ${done.message}` : ''}${done.tablesSeen !== undefined ? ` · جداول ${done.tablesSeen}` : ''}` : `المزامنة: ${done.message}`);
    pendingCount().then(setPending).catch(() => setPending(null));
  }

  const live = config.enabled && Boolean(config.token);

  return (
    <div>
      <Header title="الربط بالموقع" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <Card>
          <div className="row-between">
            <div className="bold">الحالة</div>
            <Chip tone={live ? 'green' : 'muted'}>{live ? 'مربوط' : 'مش مربوط'}</Chip>
          </div>
          <div className="muted small" style={{ marginTop: 8 }}>
            التطبيق بيشتغل على قاعدة الجهاز طول الوقت، واللي بيتكتب فيها بيطلع للموقع أول ما النت يبقى
            موجود — فالعيادة ما بتقفش لو النت قطع. اللي بيتكتب على الموقع بينزل هنا في نفس المزامنة.
          </div>
          <div className="muted tiny" style={{ marginTop: 8 }}>
            لو الجهاز قعد يوم كامل من غير نت: كل حاجة بتتسجل عليه، وأول ما يرجع النت بتطلع كلها مرة واحدة.
            لو نفس الحجز اتعدل في الجهاز وعلى الموقع، الأحدث وقتاً هو اللي بيفضل، والنسخة التانية بتتحفظ في
            الجهاز ومش بتتمسح.
          </div>
          {live ? (
            <div className="muted tiny" style={{ marginTop: 8 }}>
              {config.lastSyncAt ? `آخر مزامنة: ${config.lastSyncAt}` : 'لسه ما اتزامنش'} · {pending === null ? '—' : `${pending} صف مستني يطلع`}
            </div>
          ) : null}
        </Card>

        <SectionTitle meta="نفس حساب الفريق اللي على الموقع">بيانات الدخول</SectionTitle>
        <Card>
          <Field label="عنوان الموقع" value={config.server} onChange={(value) => setConfig({ ...config, server: value })} placeholder="https://dr-mmclinic.pages.dev" />
          <div style={{ marginTop: 10 }}>
            <Field label="اسم المستخدم" value={username} onChange={setUsername} placeholder="mahmoud" />
          </div>
          <div style={{ marginTop: 10 }}>
            <Field label="كلمة السر" value={password} onChange={setPassword} type="password" placeholder="••••••" />
          </div>
          <div style={{ marginTop: 12 }}>
            <Button block onClick={connect} disabled={busy}>{busy ? 'جارٍ الربط…' : 'ربط ومزامنة'}</Button>
          </div>
          {error ? <div className="notice" style={{ marginTop: 10 }}><Icon name="alert" size={16} />{error}</div> : null}
          {result ? <div className="notice" style={{ marginTop: 10 }}><Icon name="check" size={16} />{result}</div> : null}
        </Card>

        {live ? (
          <>
            <SectionTitle>التشغيل</SectionTitle>
            <Card>
              <Button variant="ghost" block onClick={runNow} disabled={busy}>{busy ? 'جارٍ المزامنة…' : 'زامن دلوقتي'}</Button>
              <div style={{ marginTop: 10 }}>
                <Button variant="ghost" block onClick={() => { disconnectSync(); setConfig(readSync()); toast('اتفصل عن الموقع. البيانات فضلت على الجهاز'); }}>
                  فصل الربط
                </Button>
              </div>
            </Card>
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * الشيت: رابط الـ Web App اللي البرنامج بيبعت عليه، وحالة الكتابة،
 * وزرارين — واحد يبعت اللي في الانتظار، وواحد يعيد مزامنة كل حاجة.
 */
export function SheetSettingsPage() {
  const toast = useToast();
  const [url, setUrl] = useState('');
  const [state, setState] = useState<{ url: string; pending: number; lastSentAt: string | null; lastError: string }>({ url: '', pending: 0, lastSentAt: null, lastError: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const next = await syncState();
    setState(next);
    setUrl((current) => current || next.url);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save() {
    await clinicRepo.update({ sheet_url: url.trim() } as never);
    await load();
    toast('اتحفظ الرابط');
  }

  return (
    <div>
      <Header title="الشيت (Google Sheet)" onBack backTo="/settings" actions={<HeaderActions />} />
      <div className="screen">
        <Card>
          <div className="stack">
            <Field label="رابط الـ Web App" value={url} onChange={setUrl} placeholder="https://script.google.com/macros/s/.../exec" />
            <Button block onClick={save}>حفظ الرابط</Button>
            <div className="muted tiny">البرنامج هو الأصل، والشيت مرآة بتقرا منه. لو الإرسال فشل، الحجز والدفعة بيتحفظوا عادي والصف يستنى في الطابور.</div>
          </div>
        </Card>

        <SectionTitle>حالة الكتابة</SectionTitle>
        <Card className="tight">
          <div className="kv"><span className="k">آخر كتابة نجحت</span><span className="v bold">{state.lastSentAt ? `${longDate(state.lastSentAt.slice(0, 10))} · ${clock12(state.lastSentAt.slice(11, 16))}` : 'لسه مفيش'}</span></div>
          <div className="kv"><span className="k">في الانتظار</span><span className="v bold" style={{ color: state.pending ? 'var(--rose)' : 'var(--green)' }}>{ar(state.pending)}</span></div>
          {state.lastError ? <div className="notice" style={{ marginTop: 8 }}><Icon name="alert" size={16} />آخر خطأ: {state.lastError}</div> : null}
        </Card>

        <div className="row" style={{ gap: 8, marginTop: 12 }}>
          <Button block disabled={busy} onClick={async () => {
            setBusy(true);
            const sent = await flushOutbox(200);
            await load();
            setBusy(false);
            toast(sent ? `اتبعت ${ar(sent)} صف` : 'مفيش حاجة اتبعتت — راجع الرابط');
          }}>إرسال اللي في الانتظار</Button>
          <Button variant="ghost" block disabled={busy} onClick={async () => {
            setBusy(true);
            const queued = await fullSync();
            const sent = await flushOutbox(400);
            await load();
            setBusy(false);
            toast(`مزامنة كاملة: ${ar(queued)} صف في الطابور، ${ar(sent)} اتبعت`);
          }}>مزامنة كاملة</Button>
        </div>

        <div className="muted tiny center" style={{ marginTop: 12 }}>
          16 تاب: المرضى، الحجوزات، الزيارات، الدفعات، أنواع الزيارة، الخدمات، خدمات الأنواع، بنود الحجز، بنود الزيارة، الأطباء، الفريق، الصلاحيات، أفراد العيلة، ساعات العمل، بيانات العيادة، تقفيل اليوم.
        </div>
      </div>
    </div>
  );
}
