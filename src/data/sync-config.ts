/**
 * ربط الموبايل بالموقع (Turso عن طريق سيرفر الموقع).
 *
 * التطبيق بيفضل شغال على قاعدة الجهاز — يعني العيادة ما بتقفش لو النت قطع.
 * اللي بيتخزن هنا: عنوان السيرفر، وتوكن الموظف اللي رجع من تسجيل الدخول.
 * التوكن ده مش توكن قاعدة البيانات: بيدخل بيه الموظف على الموقع وبيقدر
 * يزامن بس، ومش بيدي حد يقرا الداتابيز من بره.
 */
const KEY = 'clinic.sync';

export interface SyncConfig {
  server: string;
  token: string;
  name: string;
  clinicId: number;
  enabled: boolean;
  lastSyncAt: string;
}

const EMPTY: SyncConfig = {
  server: 'https://dr-mmclinic.pages.dev',
  token: '',
  name: '',
  clinicId: 1,
  enabled: false,
  lastSyncAt: '',
};

export function readSync(): SyncConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    return {
      server: String(parsed.server ?? EMPTY.server).trim().replace(/\/+$/, ''),
      token: String(parsed.token ?? ''),
      name: String(parsed.name ?? ''),
      clinicId: Number(parsed.clinicId ?? 1) || 1,
      enabled: Boolean(parsed.enabled),
      lastSyncAt: String(parsed.lastSyncAt ?? ''),
    };
  } catch {
    return { ...EMPTY };
  }
}

export function writeSync(next: SyncConfig): void {
  localStorage.setItem(KEY, JSON.stringify(next));
}

/** المزامنة بتشتغل لما تكون مفعّلة وعندها سيرفر وتوكن. */
export function syncReady(): boolean {
  const config = readSync();
  return Boolean(config.enabled && config.server && config.token);
}
