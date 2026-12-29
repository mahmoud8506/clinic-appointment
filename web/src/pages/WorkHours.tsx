import { useCallback, useEffect, useState } from 'react';
import { call, invalidate } from '../lib/sheet';

interface Clinic {
  id: number; name: string; doctor_name: string; specialty: string;
  exam_minutes: number; slot_capacity: number; is_default: number;
}
interface Day { dow: number; is_open: number; p1_from: string | null; p1_to: string | null; p2_from: string | null; p2_to: string | null }

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export default function WorkHours() {
  const [clinics, setClinics] = useState<Clinic[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [week, setWeek] = useState<Day[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  const loadClinics = useCallback(async () => {
    try {
      const result = await call<{ ok: true; clinics: Clinic[] }>('clinics', {}, { ttl: 30, cacheKey: 'clinics' });
      setClinics(result.clinics ?? []);
      setSelected((current) => current ?? result.clinics?.[0]?.id ?? 0);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, []);

  const loadWeek = useCallback(async (clinicId: number) => {
    setWeek(null);
    try {
      const result = await call<{ ok: true; hours: Day[] }>('workHours', { clinic_id: clinicId }, { ttl: 20, cacheKey: `week:${clinicId}` });
      const byDay = new Map(result.hours.map((h) => [Number(h.dow), h]));
      setWeek(DAYS.map((_, dow) => byDay.get(dow) ?? { dow, is_open: 0, p1_from: null, p1_to: null, p2_from: null, p2_to: null }));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, []);

  useEffect(() => { void loadClinics(); }, [loadClinics]);
  useEffect(() => { if (selected !== null) void loadWeek(selected); }, [selected, loadWeek]);

  const saveDay = async (day: Day) => {
    setSaving(true);
    setError('');
    try {
      await call('saveWorkHours', {
        clinic_id: selected, dow: day.dow, is_open: day.is_open ? 1 : 0,
        p1_from: day.p1_from, p1_to: day.p1_to, p2_from: day.p2_from, p2_to: day.p2_to,
      }, { ttl: 0 });
      invalidate(`week:${selected}`);
      await loadWeek(Number(selected));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const addClinic = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      const created = await call<{ ok: true; clinic_id: number }>('createClinic', { name: name.trim(), copy_hours_from: 0 }, { ttl: 0 });
      invalidate('clinics');
      setAdding(false);
      setName('');
      await loadClinics();
      setSelected(created.clinic_id);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const patch = (dow: number, change: Partial<Day>) =>
    setWeek((current) => (current ?? []).map((day) => (day.dow === dow ? { ...day, ...change } : day)));

  const clinic = (clinics ?? []).find((c) => c.id === selected);

  return (
    <>
      <div className="panel row">
        <div>
          <div className="who-name">مواعيد العمل</div>
          <div className="meta">العيادات المسجلة وساعات كل واحدة</div>
        </div>
        <button className="btn sm" onClick={() => setAdding((v) => !v)}>+ عيادة جديدة</button>
      </div>

      {error && <div className="panel"><div className="err-line">{error}</div></div>}

      {adding && (
        <div className="panel">
          <div className="who-name">عيادة جديدة</div>
          <div className="label" style={{ marginTop: 8 }}>اسم العيادة</div>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: عيادة طنطا" />
          <div className="meta" style={{ marginTop: 6 }}>ساعاتها بتبدأ منسوخة من الساعات الشغالة دلوقتي، وتعدّلها بعد كده.</div>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
            <button className="btn ghost sm" onClick={() => setAdding(false)}>إلغاء</button>
            <button className="btn sm" disabled={saving || !name.trim()} onClick={() => void addClinic()}>إضافة</button>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 240px) 1fr', gap: 12, alignItems: 'start' }}>
        <div className="list">
          {!clinics && <div className="panel"><div className="skel" style={{ width: '80%' }} /></div>}
          {clinics && clinics.length === 0 && (
            <div className="panel soft"><div className="meta">مفيش عيادات لسه — الحجز شغال على ساعات العمل الحالية من غير عيادة.</div></div>
          )}
          {(clinics ?? []).map((item) => (
            <button key={item.id} className="panel" style={{ textAlign: 'right', borderColor: item.id === selected ? 'var(--rose)' : undefined, background: item.id === selected ? 'var(--rose-bg)' : undefined }}
              onClick={() => setSelected(item.id)}>
              <div className="who-name">{item.name || 'بدون اسم'}</div>
              <div className="meta">{item.specialty || item.doctor_name || ''}</div>
              <div className="row" style={{ marginTop: 6, justifyContent: 'flex-start', gap: 5 }}>
                {Number(item.is_default) === 1 && <span className="chip grey">الافتراضية</span>}
                <span className="chip rose">{item.exam_minutes} دقيقة</span>
              </div>
            </button>
          ))}
        </div>

        <div className="panel">
          <div className="row" style={{ marginBottom: 8 }}>
            <div>
              <div className="who-name">{clinic?.name ?? 'ساعات العمل'}</div>
              <div className="meta">{clinic ? `${clinic.exam_minutes} دقيقة · سعة الوحدة ${clinic.slot_capacity}` : 'الساعات الافتراضية'}</div>
            </div>
            {saving && <span className="badge wait">بيحفظ…</span>}
          </div>

          {!week && <div className="skel" style={{ width: '70%' }} />}
          <div className="list">
            {(week ?? []).map((day) => (
              <div key={day.dow} className="panel soft" style={{ opacity: day.is_open ? 1 : .65 }}>
                <div className="row">
                  <div className="who-name">{DAYS[day.dow]}</div>
                  <button className="btn ghost sm" onClick={() => { const next = { ...day, is_open: day.is_open ? 0 : 1 }; patch(day.dow, next); void saveDay(next); }}>
                    {day.is_open ? 'مفتوح' : 'مقفول'}
                  </button>
                </div>
                <div className="row" style={{ gap: 6, marginTop: 8 }}>
                  <input className="field" dir="ltr" style={{ padding: '6px 8px', fontSize: 12 }} value={day.p1_from ?? ''} placeholder="17:00"
                    onChange={(e) => patch(day.dow, { p1_from: e.target.value })} />
                  <input className="field" dir="ltr" style={{ padding: '6px 8px', fontSize: 12 }} value={day.p1_to ?? ''} placeholder="22:00"
                    onChange={(e) => patch(day.dow, { p1_to: e.target.value })} />
                  <button className="btn sm" onClick={() => void saveDay(day)}>حفظ</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
