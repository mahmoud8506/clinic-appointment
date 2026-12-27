import { useEffect, useRef, useState } from 'react';
import { bookingsRepo } from '../data/repo';
import { ar, addDays, MONTHS, parseISO, todayISO, WEEKDAYS } from '../lib/format';
import { Icon } from './icons';

/** أول يوم في الأسبوع عند العيادة: السبت. */
export function startOfWeek(iso: string): string {
  const dow = parseISO(iso).getDay();
  return addDays(iso, -((dow + 1) % 7));
}

/**
 * شريط الأيام اللي في صفحة المواعيد — نفس الشكل ونفس السلوك في أي صفحة تختار يوماً.
 * الشهر فوقه، والسهمين بيحركوا أسبوع، والضغط على الشهر بيفتح شبكة الشهر.
 */
/** نفس اليوم من الشهر اللي بعده/قبله، ولو الشهر أقصر بناخد آخر يوم فيه. */
export function shiftMonth(iso: string, delta: number): string {
  const d = parseISO(iso);
  const year = d.getFullYear();
  const month = d.getMonth() + delta;
  const last = new Date(year, month + 1, 0).getDate();
  const day = Math.min(d.getDate(), last);
  const next = new Date(year, month, day);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

export function DayStrip({
  date, weekStart, counts, onPick, onShiftWeek, onShiftMonth, onMonthOpen,
}: {
  date: string;
  weekStart: string;
  counts: Record<string, number>;
  onPick: (day: string) => void;
  onShiftWeek: (days: number) => void;
  /** السهمين بيحركوا الشهر نفسه؛ لو مش موجودين بيرجعوا لتحريك الأسبوع. */
  onShiftMonth?: (delta: number) => void;
  onMonthOpen: () => void;
}) {
  const today = todayISO();
  // الشريط بيحمل أيام الشهر كله، وبيتزحلق أفقياً لحد أي يوم فيه
  const firstOfMonth = `${date.slice(0, 7)}-01`;
  const monthDays = new Date(parseISO(firstOfMonth).getFullYear(), parseISO(firstOfMonth).getMonth() + 1, 0).getDate();
  const week = Array.from({ length: monthDays }, (_, i) => addDays(firstOfMonth, i));
  const stripRef = useRef<HTMLDivElement | null>(null);

  // اليوم المختار يفضل ظاهر في الشريط أول ما يفتح وبعد أي حركة
  useEffect(() => {
    const active = stripRef.current?.querySelector('.ag-day.active') as HTMLElement | null;
    active?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [date]);
  return (
    <>
      <div className="ag-month">
        <button className="ag-arrow" onClick={() => (onShiftMonth ? onShiftMonth(1) : onShiftWeek(7))} aria-label="الشهر التالي"><Icon name="back" size={16} /></button>
        <button className="btn-plain bold" onClick={onMonthOpen}>
          {MONTHS[parseISO(date).getMonth()]} {ar(parseISO(date).getFullYear())}
        </button>
        <button className="ag-arrow" onClick={() => (onShiftMonth ? onShiftMonth(-1) : onShiftWeek(-7))} aria-label="الشهر السابق"><Icon name="forward" size={16} /></button>
      </div>
      <div className="ag-days" ref={stripRef}>
        {week.map((day) => {
          const active = day === date;
          const isToday = day === today;
          return (
            <button key={day} className={`ag-day ${active ? 'active' : ''} ${isToday && !active ? 'today' : ''}`} onClick={() => onPick(day)}>
              <span className="ag-day-name">{WEEKDAYS[parseISO(day).getDay()]}</span>
              <span className="ag-day-num">{ar(parseISO(day).getDate())}</span>
              {/* يوم فيه مواعيد: نقطة صغيرة بس — من غير عدد */}
              <span className={`ag-day-dot ${counts[day] ? 'on' : ''}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </>
  );
}

/** شبكة الشهر لاختيار يوم بعيد. */
export function MonthGrid({ value, onPick, marked }: { value: string; onPick: (day: string) => void; marked?: string[] }) {
  const [anchor, setAnchor] = useState(() => value.slice(0, 7));
  const [marks, setMarks] = useState<Record<string, number>>({});
  const first = `${anchor}-01`;
  const daysInMonth = new Date(parseISO(first).getFullYear(), parseISO(first).getMonth() + 1, 0).getDate();
  const lead = (parseISO(first).getDay() + 1) % 7;
  const cells: Array<string | null> = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => addDays(first, i)),
  ];

  useEffect(() => {
    if (marked) return;
    bookingsRepo.countsBetween(first, addDays(first, daysInMonth - 1)).then(setMarks);
  }, [first, daysInMonth, marked]);
  /** صفحة «مواعيدي» بتعلّم الأيام اللي فيها مواعيد شخصية بنقطة، مش بعدد. */
  const shownMarks = marked ? Object.fromEntries(marked.map((day) => [day, 1])) : marks;

  const label = `${MONTHS[parseISO(first).getMonth()]} ${ar(parseISO(first).getFullYear())}`;
  const shift = (delta: number) => {
    const d = parseISO(first);
    const next = new Date(d.getFullYear(), d.getMonth() + delta, 1);
    setAnchor(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
  };

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 10 }}>
        {/* نفس اتجاه أسهم شريط الأسبوع: اليمين بيقدّم، والشمال بيرجّع */}
        <button className="icon-btn plain" onClick={() => shift(1)} aria-label="الشهر التالي"><Icon name="back" size={18} /></button>
        <span className="bold">{label}</span>
        <button className="icon-btn plain" onClick={() => shift(-1)} aria-label="الشهر السابق"><Icon name="forward" size={18} /></button>
      </div>
      <div className="monthgrid">
        {['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'].map((letter, i) => (
          <span key={i} className="muted tiny center">{letter}</span>
        ))}
        {cells.map((day, i) => (
          <button
            key={day ?? `x${i}`}
            className={`monthcell ${day === value ? 'active' : ''} ${marks[day ?? ''] ? 'has' : ''}`}
            disabled={!day}
            onClick={() => day && onPick(day)}
          >
            {day ? ar(parseISO(day).getDate()) : ''}
          </button>
        ))}
      </div>
    </div>
  );
}
