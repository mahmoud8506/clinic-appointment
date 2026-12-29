/**
 * تواريخ بالعربي بس بأرقام لاتينية — قاعدة العيادة: كل رقم في البرنامج لاتيني،
 * حتى لو اسم اليوم والشهر عربي. ar-EG لوحدها بتطلع أرقام هندية (٣٠)، فبنثبت
 * الامتداد -u-nu-latn معاها.
 */
export const AR_LATIN = 'ar-EG-u-nu-latn';

export function dayLabel(iso: string): string {
  const day = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(day.getTime())) return iso;
  return day.toLocaleDateString(AR_LATIN, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function timeLabel(value: string): string {
  const [h, m] = String(value).split(':');
  return `${String(h ?? '').padStart(2, '0')}:${String(m ?? '00').padStart(2, '0')}`;
}
