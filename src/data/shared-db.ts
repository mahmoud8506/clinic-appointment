/**
 * إعداد «الداتابيز المشتركة» (Turso).
 *
 * مقفولة افتراضياً: التطبيق بيشتغل على قاعدة الجهاز نفسه لحد ما الدكتور
 * يحط رابط قاعدة Turso والتوكن ويشغّلها بنفسه من الإعدادات.
 * الرابط والتوكن بيتخزنوا في الجهاز بس (localStorage) — مش في الكود ولا في الريبو.
 */
const KEY = 'clinic.shared_db';

export interface SharedDbConfig {
  url: string;
  token: string;
  enabled: boolean;
}

const EMPTY: SharedDbConfig = { url: '', token: '', enabled: false };

export function readSharedDb(): SharedDbConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<SharedDbConfig>;
    return {
      url: String(parsed.url ?? '').trim(),
      token: String(parsed.token ?? '').trim(),
      enabled: Boolean(parsed.enabled),
    };
  } catch {
    return { ...EMPTY };
  }
}

export function writeSharedDb(next: SharedDbConfig): void {
  localStorage.setItem(KEY, JSON.stringify(next));
}

/** المشاركة بتشتغل بس لما تكون مفعّلة وعندها رابط وتوكن. */
export function sharedDbReady(): boolean {
  const config = readSharedDb();
  return Boolean(config.enabled && config.url && config.token);
}
