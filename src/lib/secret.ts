/**
 * The clinic-issued password is kept so the secretary can resend it, but it is
 * stored encrypted (AES-GCM) beside the hash, never as readable text in the
 * database file. The key lives in this browser's storage, so a copy of the
 * database alone does not reveal any password.
 */
const KEY_NAME = 'clinic.secret.key';

function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text = '';
  for (const byte of view) text += String.fromCharCode(byte);
  return btoa(text);
}

function fromB64(value: string): ArrayBuffer {
  const bytes = Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  return bytes.buffer as ArrayBuffer;
}

async function getKey(): Promise<CryptoKey> {
  let raw = localStorage.getItem(KEY_NAME);
  if (!raw) {
    raw = toB64(crypto.getRandomValues(new Uint8Array(32)));
    localStorage.setItem(KEY_NAME, raw);
  }
  return crypto.subtle.importKey('raw', fromB64(raw) as unknown as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptText(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(plain);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as unknown as BufferSource }, await getKey(), data as unknown as BufferSource);
  return `v1:${toB64(iv)}:${toB64(new Uint8Array(sealed))}`;
}

export async function decryptText(payload: string | null | undefined): Promise<string> {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') return '';
  const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(parts[1]) as unknown as BufferSource }, await getKey(), fromB64(parts[2]) as unknown as BufferSource);
  return new TextDecoder().decode(opened);
}

/** Six digits, easy to read over the phone and to type on an old keypad. */
export function generatePassword(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}
