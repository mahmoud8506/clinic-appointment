const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** Converts every latin digit to its Arabic-Indic form. */
export function ar(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
}

/** Converts Arabic-Indic digits back to latin, for parsing user input. */
export function toLatin(value: string): string {
  return value.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

export function refLabel(ref: string): string {
  return `#${ar(ref)}`;
}

export function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'بدون سعر';
  const rounded = Math.round(value * 100) / 100;
  return `${ar(rounded.toLocaleString('en-US'))} ج.م`;
}

export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

export function todayISO(): string {
  const d = new Date();
  return isoOf(d);
}

export function isoOf(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return isoOf(d);
}

/** الأحد ٢٨ ديسمبر ٢٠٢٦ */
export function longDate(iso: string): string {
  const d = parseISO(iso);
  return `${WEEKDAYS[d.getDay()]} ${ar(d.getDate())} ${MONTHS[d.getMonth()]} ${ar(d.getFullYear())}`;
}

/** ٢٨ ديسمبر */
export function shortDate(iso: string): string {
  const d = parseISO(iso);
  return `${ar(d.getDate())} ${MONTHS[d.getMonth()]}`;
}

/** ١:٣٠ م */
export function clock12(time: string): string {
  const [hRaw, m] = time.split(':').map(Number);
  const suffix = hRaw < 12 ? 'ص' : 'م';
  const h = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${ar(h)}:${ar(String(m).padStart(2, '0'))} ${suffix}`;
}

/** Arabic counts: 1 → «موعد واحد», 2 → «موعدان», 3-10 → «٥ مواعيد», 11+ → «١٥ موعداً». */
export function countAr(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${ar(n)} ${few}`;
  return `${ar(n)} ${many}`;
}

export function nowClock(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function stamp(): string {
  return new Date().toISOString();
}

/** Minutes since midnight for an HH:MM string. */
export function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function timeOf(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[0]?.[0] ?? '؟';
}
