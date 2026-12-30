import { useCallback, useEffect, useState } from 'react';
import { addWaiting, assignWaiting, removeWaiting, waitingList, type WaitingRow } from '../lib/sheet';
import { dayLabel } from '../lib/format';

function iso(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
function shift(day: string, delta: number): string {
  const next = new Date(`${day}T00:00:00`);
  next.setDate(next.getDate() + delta);
  return iso(next);
}
function nowClock(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * قائمة الانتظار — نفس شاشة التطبيق: اليوم مليان، المريضة تتسجل هنا،
 * وأول ميعاد يفضى في اليوم اللي بنبص عليه بيتحجز لها وبتخرج من القائمة.
 */
export default function Waiting() {
  const [date, setDate] = useState(() => iso(new Date()));
  const [rows, setRows] = useState<WaitingRow[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = useCallback(async () => {
    setRows(await waitingList());
  }, []);

  useEffect(() => { load().catch((failure) => setError((failure as Error).message || 'مش قادر أقرأ القائمة')); }, [load]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setError(''); setDone('');
    if (!name.trim()) { setError('اكتب اسم المريضة'); return; }
    setBusy(true);
    try {
      const answer = await addWaiting({ name: name.trim(), phone: phone.trim(), note: note.trim() });
      if (!answer.ok) { setError(answer.error === 'bad_name' ? 'اكتب اسم المريضة' : (answer.error || 'مش قادر أضيفها')); return; }
      setName(''); setPhone(''); setNote('');
      setDone('اتضافت لقائمة الانتظار');
      await load();
    } catch (failure) {
      setError((failure as Error).message || 'مش قادر أضيفها');
    } finally {
      setBusy(false);
    }
  }

  async function assign(row: WaitingRow) {
    setError(''); setDone('');
    if (!row.phone.trim()) { setError('ضيف رقم موبايلها الأول عشان ينفع نحجز'); return; }
    setBusy(true);
    try {
      const answer = await assignWaiting({ id: row.id, date, not_before: date === iso(new Date()) ? nowClock() : undefined });
      if (!answer.ok) {
        setError(answer.error === 'no_slot'
          ? 'مفيش ميعاد فاضي في اليوم ده — جرّب يوم تاني'
          : answer.error === 'no_phone' ? 'ضيف رقم موبايلها الأول عشان ينفع نحجز'
          : answer.error === 'no_visit_type' ? 'ضيف نوع زيارة من الإعدادات الأول'
          : 'مش قادر أحجز');
        return;
      }
      setDone(`اتحجزت ${answer.time} · ${answer.ref}`);
      await load();
    } catch (failure) {
      setError((failure as Error).message || 'مش قادر أحجز');
    } finally {
      setBusy(false);
    }
  }

  async function drop(row: WaitingRow) {
    setError(''); setDone('');
    try {
      await removeWaiting(row.id);
      await load();
    } catch (failure) {
      setError((failure as Error).message || 'مش قادر أشيلها');
    }
  }

  return (
    <>
      <div className="panel row" style={{ gap: 8 }}>
        <button className="btn ghost sm" onClick={() => setDate(shift(date, -1))}>السابق</button>
        <button className="btn ghost sm" onClick={() => setDate(iso(new Date()))}>النهاردة</button>
        <button className="btn ghost sm" onClick={() => setDate(shift(date, 1))}>التالي</button>
        <span className="chip grey">{dayLabel(date)}</span>
        <span className="chip plum">{rows.length} في الانتظار</span>
      </div>

      <form className="panel" onSubmit={add}>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <label style={{ flex: '1 1 160px' }}>
            <span className="meta">اسم المريضة</span>
            <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="الاسم" />
          </label>
          <label style={{ flex: '1 1 160px' }}>
            <span className="meta">الموبايل</span>
            <input className="field" dir="ltr" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value.replace(/[^\d+]/g, ''))} placeholder="01xxxxxxxxx" />
          </label>
          <label style={{ flex: '1 1 220px' }}>
            <span className="meta">ملاحظة (اختياري)</span>
            <input className="field" value={note} onChange={(event) => setNote(event.target.value)} placeholder="مثال: تفضل الصبح" />
          </label>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" type="submit" disabled={busy}>ضيف لقائمة الانتظار</button>
        </div>
        {error ? <div className="badge err" style={{ marginTop: 8 }}>{error}</div> : null}
        {done ? <div className="badge" style={{ marginTop: 8 }}>{done}</div> : null}
      </form>

      {rows.length ? (
        <div className="panel">
          {rows.map((row) => (
            <div key={row.id} className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', padding: '10px 0' }}>
              <div>
                <div className="who-name">{row.name}</div>
                <div className="meta">{row.phone || 'من غير رقم'}{row.note ? ` · ${row.note}` : ''}</div>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm" onClick={() => assign(row)} disabled={busy}>أول ميعاد فاضي</button>
                <button className="btn ghost sm" onClick={() => drop(row)} disabled={busy}>شيل</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="panel"><div className="meta">مفيش حد في قائمة الانتظار.</div></div>
      )}
    </>
  );
}
