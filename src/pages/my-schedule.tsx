import { useCallback, useEffect, useState } from 'react';
import { HeaderActions, useApp } from '../App';
import { personalRepo } from '../data/repo';
import type { PersonalEventRow } from '../data/types';
import { addDays, ar, clock12, longDate, shortDate, todayISO } from '../lib/format';
import { Button, Card, Field, Header, SectionTitle, Sheet, useToast } from '../ui/components';
import { DayStrip, MonthGrid, shiftMonth, startOfWeek } from '../ui/day-strip';
import { Icon } from '../ui/icons';

/**
 * «مواعيدي»: مواعيد الطبيب الشخصية — أسبوع وشهر، وإضافة وتعديل وحذف.
 * جدول لوحده تماماً: مش بيلمس حجوزات العيادة ولا السعة ولا العدادات.
 */
export function MySchedulePage() {
  const toast = useToast();
  const today = todayISO();
  const [mode, setMode] = useState<'week' | 'month'>('week');
  const [date, setDate] = useState(today);
  const [weekStart, setWeekStart] = useState(startOfWeek(today));
  const [events, setEvents] = useState<PersonalEventRow[]>([]);
  const [busyDates, setBusyDates] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalEventRow | null>(null);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('10:00');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const from = mode === 'week' ? weekStart : `${date.slice(0, 7)}-01`;
  const to = mode === 'week' ? addDays(weekStart, 6) : addDays(`${date.slice(0, 7)}-01`, 40);

  const load = useCallback(async () => {
    setEvents(await personalRepo.between(from, to));
    setBusyDates(await personalRepo.daysWithEvents(from, to));
  }, [from, to]);

  useEffect(() => { load(); }, [load]);

  const byDay = new Map<string, PersonalEventRow[]>();
  for (const event of events) {
    const list = byDay.get(event.date) ?? [];
    list.push(event);
    byDay.set(event.date, list);
  }
  const days = [...byDay.keys()].sort();

  function startNew(day = date) {
    setEditing(null);
    setTitle('');
    setTime('10:00');
    setNote('');
    setError('');
    setDate(day);
    setOpen(true);
  }

  function startEdit(event: PersonalEventRow) {
    setEditing(event);
    setTitle(event.title);
    setTime(event.time);
    setNote(event.note);
    setDate(event.date);
    setError('');
    setOpen(true);
  }

  async function save() {
    try {
      if (editing) await personalRepo.update(editing.id, { title, date, time, note });
      else await personalRepo.create({ title, date, time, note });
      setOpen(false);
      toast(editing ? 'تم تعديل الموعد' : 'تم إضافة الموعد');
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove() {
    if (!editing) return;
    await personalRepo.remove(editing.id);
    setOpen(false);
    toast('تم حذف الموعد');
    await load();
  }

  return (
    <div>
      <Header
        title="مواعيدي"
        subtitle={`${longDate(today)} · ${ar(events.length)} ${events.length === 1 ? 'موعد' : 'مواعيد'} في ${mode === 'week' ? 'الأسبوع' : 'الشهر'}`}
        onBack
        backTo="/dashboard"
        actions={<HeaderActions />}
      />
      <div className="screen">
        <div className="row" style={{ gap: 8, marginBottom: 4 }}>
          <Button variant={mode === 'week' ? 'primary' : 'ghost'} block onClick={() => setMode('week')}>أسبوع</Button>
          <Button variant={mode === 'month' ? 'primary' : 'ghost'} block onClick={() => setMode('month')}>شهر</Button>
        </div>

        {mode === 'week' ? (
          <div style={{ marginTop: 10 }}>
            <DayStrip
              date={date}
              weekStart={weekStart}
              counts={Object.fromEntries(busyDates.map((day) => [day, 1]))}
              onPick={(day) => { setDate(day); setWeekStart(startOfWeek(day)); }}
              onShiftWeek={(days) => { const next = addDays(weekStart, days); setWeekStart(next); setDate(next); }}
              onShiftMonth={(delta) => { const next = shiftMonth(date, delta); setDate(next); setWeekStart(startOfWeek(next)); }}
              onMonthOpen={() => setMode('month')}
            />
          </div>
        ) : (
          <div style={{ marginTop: 10 }}>
            <MonthGrid value={date} onPick={(day) => { setDate(day); setWeekStart(startOfWeek(day)); }} marked={busyDates} />
          </div>
        )}

        {days.length === 0 ? (
          <div style={{ marginTop: 18 }}>
            <Card className="center muted">لا توجد مواعيد في هذه الفترة</Card>
          </div>
        ) : null}

        {days.map((day) => (
          <div key={day}>
            <SectionTitle meta={`${ar((byDay.get(day) ?? []).length)} ${(byDay.get(day) ?? []).length === 1 ? 'موعد' : 'مواعيد'}`}>
              {day === today ? 'النهاردة' : longDate(day)}
            </SectionTitle>
            <div className="stack">
              {(byDay.get(day) ?? []).map((event) => (
                <Card key={event.id} className="tight" onClick={() => startEdit(event)}>
                  <div className="row-between">
                    <span className="row" style={{ gap: 10 }}>
                      <b style={{ minWidth: 58 }}>{clock12(event.time)}</b>
                      <span>
                        <span className="bold" style={{ display: 'block' }}>{event.title}</span>
                        {event.note ? <span className="muted small">{event.note}</span> : null}
                      </span>
                    </span>
                    <Icon name="edit" size={16} />
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ))}
        <div style={{ height: 80 }} />
      </div>

      <button className="fab fab-start" onClick={() => startNew()} aria-label="موعد جديد">+</button>

      <Sheet open={open} onClose={() => setOpen(false)} title={editing ? 'تعديل الموعد' : 'موعد جديد'}>
        <div className="stack">
          <Field label="العنوان" value={title} onChange={setTitle} placeholder="مثال: مؤتمر الجمعية" />
          <Field label="اليوم" value={date} onChange={setDate} type="date" />
          <Field label="الوقت" value={time} onChange={setTime} type="time" />
          <Field label="ملاحظة (اختياري)" value={note} onChange={setNote} placeholder="مكان أو تفاصيل" />
          {error ? <div className="notice">{error}</div> : null}
          <Button block onClick={save}>{editing ? 'حفظ التعديل' : 'إضافة الموعد'}</Button>
          {editing ? <Button variant="ghost" block onClick={remove}>حذف الموعد</Button> : null}
        </div>
      </Sheet>
    </div>
  );
}
