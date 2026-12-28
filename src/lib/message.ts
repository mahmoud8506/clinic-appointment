/**
 * نص رسالة الواتساب: كل الرموز بتتبدل ببيانات الحجز الحقيقية، وأي كلام تاني
 * بيفضل زي ما الدكتور كتبه بالظبط — بما فيه الإيموجي.
 */
export interface MessageData {
  patient: string;
  clinic: string;
  doctor: string;
  phone: string;
  date: string;
  time: string;
  visit: string;
  ref: string;
}

const TOKENS: Record<keyof MessageData, string[]> = {
  patient: ['اسم المريضة', 'الاسم'],
  clinic: ['اسم العيادة'],
  doctor: ['اسم الطبيب'],
  phone: ['تليفون العيادة', 'التليفون'],
  date: ['التاريخ', 'اليوم'],
  time: ['الميعاد', 'الوقت', 'الساعة'],
  visit: ['نوع الزيارة', 'الزيارة'],
  ref: ['رقم الحجز', 'الرقم'],
};

export function fillMessage(template: string, data: MessageData): string {
  let text = template;
  for (const [key, names] of Object.entries(TOKENS) as Array<[keyof MessageData, string[]]>) {
    for (const name of names) text = text.split(`{${name}}`).join(data[key]);
  }
  return text;
}

/** الرموز اللي بتتعرض كأزرار في المحرر. */
export const MESSAGE_TOKENS: Array<[string, string]> = [
  ['{اسم المريضة}', 'اسم المريضة'],
  ['{نوع الزيارة}', 'نوع الزيارة'],
  ['{التاريخ}', 'التاريخ'],
  ['{الميعاد}', 'الميعاد'],
  ['{رقم الحجز}', 'رقم الحجز'],
  ['{اسم العيادة}', 'اسم العيادة'],
  ['{اسم الطبيب}', 'اسم الطبيب'],
  ['{تليفون العيادة}', 'تليفون العيادة'],
];

/** النص الافتراضي لرسالة تأكيد الحجز. */
export const DEFAULT_CONFIRM_MESSAGE = `أهلاً {اسم المريضة} 🌸
تم تأكيد حجزك في {اسم العيادة} ✅
📅 {التاريخ}
🕐 {الميعاد}
🩺 {نوع الزيارة}
🔖 رقم الحجز: {رقم الحجز}
يرجى الحضور قبل الموعد بربع ساعة ⏰
لو حصل ظرف كلمينا: {تليفون العيادة}
— {اسم الطبيب}`;

/** النص الافتراضي لرسالة التذكير قبل الموعد. */
export const DEFAULT_REMINDER_MESSAGE = `تذكير بموعدك بكرة 🌸
{اسم المريضة}، موعدك في {اسم العيادة}
📅 {التاريخ} — 🕐 {الميعاد}
🔖 {رقم الحجز}
مستنيينك ⏰`;
