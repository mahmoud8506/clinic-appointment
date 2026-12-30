/**
 * The one place the staff site talks to the clinic database.
 *
 * Every call is a round trip, so nothing here fires twice:
 * - identical calls in flight are shared (one request, both callers wait on it),
 * - a successful result is kept for a short while and reused within the session,
 * - a page asks for the range it needs, nothing wider.
 *
 * Writes are never cached and never retried blindly: a retried write could land
 * twice, so a write that fails is reported, not repeated.
 */
import { useEffect, useState } from 'react';

export interface SheetConfig {
  /** Where the API lives. Fixed for this site; kept so a local run can point elsewhere. */
  url: string;
  /** The clinic key he pastes once; it is not in the bundle. */
  key: string;
}

export const API_URL = '/api/rpc';

export class SheetError extends Error {
  code: string;
  detail?: unknown;
  constructor(code: string, message: string, detail?: unknown) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const CONFIG_KEY = 'clinic.web.sheet';
const TOKEN_KEY = 'clinic.web.token';

export function getConfig(): SheetConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SheetConfig;
      if (parsed) return { url: parsed.url || API_URL, key: parsed.key ?? '' };
    }
  } catch {
    /* a broken stored config falls through to the empty one */
  }
  return { url: API_URL, key: '' };
}

export function setConfig(config: SheetConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  cache.clear();
}

export function getToken(): string {
  return sessionStorage.getItem(TOKEN_KEY) ?? '';
}

export function setToken(token: string): void {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

/* ------------------------------------------------------------------ cache */

interface Entry {
  at: number;
  ttl: number;
  value: unknown;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

/** Pages that must show fresh data call this after a write. */
export function invalidate(prefix?: string): void {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of Array.from(cache.keys())) if (key.startsWith(prefix)) cache.delete(key);
}

/* ------------------------------------------------------------ sync state */

export interface SyncState {
  lastSyncAt: number | null;
  loading: number;
  error: string | null;
}

let state: SyncState = { lastSyncAt: null, loading: 0, error: null };
const listeners = new Set<(next: SyncState) => void>();

function publish(patch: Partial<SyncState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener(state);
}

/** The header badge reads this: «آخر مزامنة 12:04 pm» / «بيقرأ من الشيت…». */
export function useSyncState(): SyncState {
  const [value, setValue] = useState(state);
  useEffect(() => {
    listeners.add(setValue);
    return () => {
      listeners.delete(setValue);
    };
  }, []);
  return value;
}

/* ------------------------------------------------------------------ call */

const TIMEOUT_MS = 20000;

interface CallOptions {
  /** Seconds the result stays usable. 0 = don't cache (writes). */
  ttl?: number;
  /** Cache key; defaults to the event + payload. */
  cacheKey?: string;
  /** Retries for reads only. Writes always get 0. */
  retries?: number;
  /** Needs a staff token (everything except the patient's two operations). */
  staff?: boolean;
}

async function post(event: string, payload: Record<string, unknown>, options: CallOptions): Promise<unknown> {
  const config = getConfig();

  const body: Record<string, unknown> = { op: event, ...payload };
  if (config.key) body.clinicKey = config.key;
  if (options.staff) {
    const token = getToken();
    if (!token) throw new SheetError('no_token', 'الجلسة انتهت — سجّل الدخول تاني.');
    body.token = token;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(config.url || API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    throw new SheetError('network', 'مش قادر أوصل للسيرفر — اتأكد من النت.', error);
  } finally {
    window.clearTimeout(timer);
  }

  if (response.status === 401) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new SheetError(data.error === 'bad_key' ? 'bad_key' : 'no_token', data.error === 'bad_key' ? 'مفتاح العيادة غلط.' : 'الجلسة انتهت — سجّل الدخول تاني.');
  }
  if (!response.ok) throw new SheetError('http', `السيرفر رجّع ${response.status}.`);

  const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; row?: unknown } | null;
  if (!data) throw new SheetError('bad_response', 'رد السيرفر مش مفهوم.');
  if (data.ok === false) {
    const code = data.error ?? 'failed';
    const message =
      code === 'slot_taken' ? 'الوقت ده اتحجز — اختاري وقت تاني.'
      : code === 'conflict' ? 'الحجز اتغير من مكان تاني — أعد تحميل الصفحة.'
      : code === 'bad_login' ? 'اسم المستخدم أو كلمة السر غلط.'
      : code === 'bad_phone' ? 'رقم الموبايل ناقص.'
      : `السيرفر رفض الطلب: ${code}`;
    throw new SheetError(code, message, data.row);
  }
  return data;
}

export async function call<T>(event: string, payload: Record<string, unknown> = {}, options: CallOptions = {}): Promise<T> {
  const { ttl = 60, staff = true, retries = 2 } = options;
  const cacheKey = options.cacheKey ?? `${event}:${JSON.stringify(payload)}`;

  if (ttl > 0) {
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < hit.ttl * 1000) return hit.value as T;
    const running = inflight.get(cacheKey);
    if (running) return running as Promise<T>;
  }

  const attempt = async (): Promise<unknown> => {
    publish({ loading: state.loading + 1 });
    try {
      const value = await post(event, payload, { ...options, staff });
      if (ttl > 0) cache.set(cacheKey, { at: Date.now(), ttl, value });
      publish({ lastSyncAt: Date.now(), error: null });
      return value;
    } catch (error) {
      const failure = error as SheetError;
      publish({ error: failure.message ?? 'خطأ' });
      throw error;
    } finally {
      publish({ loading: Math.max(0, state.loading - 1) });
    }
  };

  const run = (async () => {
    let lastError: unknown;
    for (let i = 0; i <= (ttl > 0 ? retries : 0); i += 1) {
      try {
        return await attempt();
      } catch (error) {
        lastError = error;
        const code = (error as SheetError).code;
        if (code === 'no_config' || code === 'no_token' || code === 'conflict') break;
        if (i < retries && ttl > 0) await new Promise((r) => window.setTimeout(r, 400 * (i + 1)));
      }
    }
    throw lastError;
  })();

  if (ttl > 0) {
    inflight.set(cacheKey, run);
    run.finally(() => inflight.delete(cacheKey));
  }
  return run as Promise<T>;
}

/* ------------------------------------------------------- staff operations */

export interface StaffSession {
  token: string;
  role: 'admin' | 'secretary' | 'doctor';
  name: string;
  permissions?: string[];
}

export async function staffLogin(username: string, password: string): Promise<StaffSession> {
  const result = await call<StaffSession & { ok: true }>('staffLogin', { username, password }, { ttl: 0, staff: false });
  setToken(result.token);
  invalidate();
  return result;
}

export function staffLogout(): void {
  setToken('');
  invalidate();
}

export interface Booking {
  id: number;
  ref: string;
  patient_id: number;
  patient_name?: string;
  phone?: string;
  for_name?: string;
  visit_type_id: number;
  visit_type_name?: string;
  date: string;
  time: string;
  status: 'pending' | 'booked' | 'arrived' | 'in_room' | 'done' | 'cancelled' | 'no_show';
  price?: number | null;
  source?: string;
  _rev?: number;
}

export function dayBookings(date: string) {
  return call<{ ok: true; bookings: Booking[] }>('dayBookings', { date }, { ttl: 30, cacheKey: `day:${date}` });
}

export function listPatients(q = '') {
  return call<{ ok: true; patients: Array<{ id: number; file_no: string; name: string; phone: string; last_visit?: string }> }>(
    'listPatients',
    { q },
    { ttl: 60, cacheKey: `patients:${q}` },
  );
}

export function patientFile(patientId: number) {
  return call<{ ok: true; patient: unknown; visits: unknown[]; bookings: Booking[]; payments: unknown[]; family: unknown[] }>(
    'patientFile',
    { patient_id: patientId },
    { ttl: 30, cacheKey: `patient:${patientId}` },
  );
}

export function paymentsRange(from: string, to: string) {
  return call<{ ok: true; payments: unknown[]; total: number }>('paymentsRange', { from, to }, { ttl: 120, cacheKey: `pay:${from}:${to}` });
}

/* ------------------------------------------------------------- writes */

export interface WriteResult {
  ok: true;
  rev?: number;
}

/** One row, by its key. Sends the rev the screen last saw; the sheet refuses a stale one. */
export function upsert(table: string, keyValue: string | number, row: Record<string, unknown>, rev?: number) {
  return call<WriteResult>('upsert', { table, key: 'id', keyValue, row, rev }, { ttl: 0 });
}

export function remove(table: string, keyValue: string | number, rev?: number) {
  return call<WriteResult>('delete', { table, key: 'id', keyValue, deleted: true, rev }, { ttl: 0 });
}

/* ------------------------------------------------------------- patient */

export function takenSlots(date: string, visitTypeId: number) {
  return call<{ ok: true; open: boolean; periods: Array<[string, string]>; exam_minutes: number; slot_capacity: number; taken: Array<{ time: string; count: number }>; theme?: string; clinic?: Record<string, string> }>(
    'takenSlots',
    { date, visit_type_id: visitTypeId },
    { ttl: 15, staff: false, cacheKey: `slots:${date}:${visitTypeId}` },
  );
}

export function createBooking(input: { name: string; phone: string; visit_type_id: number; date: string; time: string; notes?: string; source?: 'guest' | 'patient' }) {
  return call<{ ok: true; ref: string; booking_id: number; patient_id: number; status: string; price?: number }>(
    'createBooking',
    { source: 'guest', ...input },
    { ttl: 0, staff: false },
  );
}

export interface ClinicRow {
  id: number;
  name: string;
  doctor_name: string;
  doctor_title?: string;
  specialty?: string;
  phone?: string;
  address?: string;
  whatsapp_template?: string;
  whatsapp_reminder?: string;
  theme?: string;
}

/** العيادات المسجلة على الموقع — الصفحة بتاخد أول واحدة. */
export function clinics() {
  return call<{ ok: true; clinics: ClinicRow[] }>('clinics', {}, { ttl: 300, cacheKey: 'clinics' }).then((answer) => answer.clinics ?? []);
}

export interface WaitingRow {
  id: number;
  name: string;
  phone: string;
  note: string;
  visit_type_id: number | null;
  visit_type_name?: string;
  status: string;
}

export function waitingList() {
  // A cached list right after a booking would show her twice and invite a
  // second «أول ميعاد فاضي», so this list is always read fresh.
  return call<{ ok: true; rows: WaitingRow[] }>('waitingList', {}, { ttl: 0, cacheKey: 'waiting' })
    .then((answer) => answer.rows ?? []);
}

export function addWaiting(input: { name: string; phone: string; note: string }) {
  return call<{ ok: boolean; error?: string }>('addWaiting', { ...input }, { ttl: 0 }).then((answer) => {
    invalidate('waiting');
    return answer;
  });
}

export function removeWaiting(id: number) {
  return call<{ ok: boolean }>('removeWaiting', { id }, { ttl: 0 }).then((answer) => {
    invalidate('waiting');
    return answer;
  });
}

export function assignWaiting(input: { id: number; date: string; not_before?: string }) {
  return call<{ ok: boolean; time?: string; ref?: string; error?: string }>('assignWaiting', { ...input }, { ttl: 0 })
    .then((answer) => {
      invalidate('waiting');
      invalidate('day:');
      return answer;
    });
}
