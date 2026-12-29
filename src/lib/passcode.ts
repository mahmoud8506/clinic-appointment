/**
 * قفل التطبيق برقم سري.
 *
 * الرقم بيتحفظ على الجهاز كبصمة (SHA-256 مع مفتاح ثابت) — مش الرقم نفسه،
 * ومش بيطلع لأي مكان. ده قفل للجهاز: لو الموبايل اتفتح في إيد حد تاني
 * ما يشوفش المرضى.
 */
const KEY = 'clinic.passcode';

async function digest(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(`clinic-lock:${pin}`);
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const hash = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let out = 0;
  for (const byte of bytes) out = (out * 31 + byte) | 0;
  return `fallback-${out}`;
}

export function hasPasscode(): boolean {
  try {
    return Boolean(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

export async function savePasscode(pin: string): Promise<void> {
  localStorage.setItem(KEY, await digest(pin));
}

export function clearPasscode(): void {
  localStorage.removeItem(KEY);
}

export async function checkPasscode(pin: string): Promise<boolean> {
  const stored = localStorage.getItem(KEY);
  if (!stored) return true;
  return stored === (await digest(pin));
}
