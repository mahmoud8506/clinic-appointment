/**
 * رسالة واتساب من الموقع.
 *
 * المتصفح ما يقدرش يبعت لوحده، فبنفتح واتساب برسالة جاهزة والمستخدم بيضغط
 * إرسال. نفس رموز رسالة التطبيق: {الاسم} {اليوم} {الوقت} {الرقم} {نوع الزيارة}
 * {اسم العيادة} {اسم الطبيب}.
 */
export interface WaData {
  patient: string;
  clinic: string;
  doctor: string;
  date: string;
  time: string;
  visit: string;
  ref: string;
}

const TOKENS: Record<keyof WaData, string[]> = {
  patient: ['اسم المريضة', 'الاسم'],
  clinic: ['اسم العيادة'],
  doctor: ['اسم الطبيب'],
  date: ['التاريخ', 'اليوم'],
  time: ['الميعاد', 'الوقت', 'الساعة'],
  visit: ['نوع الزيارة', 'الزيارة'],
  ref: ['رقم الحجز', 'الرقم'],
};

export function fillMessage(template: string, data: WaData): string {
  let text = template;
  for (const [key, names] of Object.entries(TOKENS) as Array<[keyof WaData, string[]]>) {
    for (const name of names) text = text.split(`{${name}}`).join(data[key]);
  }
  return text;
}

function international(phone: string): string {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
}

export function openWhatsApp(phone: string, message: string): boolean {
  const to = international(phone);
  if (!to) return false;
  window.open(`https://wa.me/${to}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
  return true;
}

export const DEFAULT_CONFIRM = 'أهلاً {الاسم}، تم تأكيد حجزك في {اسم العيادة} يوم {اليوم} الساعة {الوقت}. رقم الحجز {الرقم}.';
export const DEFAULT_REMINDER = 'تذكير بموعدك في {اسم العيادة} يوم {اليوم} الساعة {الوقت}. رقم الحجز {الرقم}.';
