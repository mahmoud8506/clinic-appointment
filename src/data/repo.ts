import { getDriver } from './db';
import type { SqlValue } from './driver';
import {
  type Booking, type BookingRow, type BookingStatus, type Clinic, type Doctor,
  type Patient, type PatientRow, type User, type VisitRow, type VisitType, type WorkHours,
} from './types';
import { addDays, isoOf, minutesOf, nowClock, parseISO, stamp, timeOf, toLatin, todayISO } from '../lib/format';

async function q<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  return getDriver().query<T>(sql, params);
}
async function run(sql: string, params: SqlValue[] = []): Promise<void> {
  return getDriver().run(sql, params);
}

/** Demo-grade hash. A production deployment swaps this for a real KDF. */
export function hashPassword(password: string): string {
  let h = 5381;
  for (let i = 0; i < password.length; i += 1) h = ((h << 5) + h + password.charCodeAt(i)) >>> 0;
  return `d1$${h.toString(16)}`;
}

export function formatPhone(phone: string): string {
  // One formatter for every phone number in the app: strip whatever grouping was
  // typed or stored, keep the digits in order, and render them as one unbroken
  // run so RTL text cannot reorder them.
  const digits = String(phone).replace(/\D/g, '');
  return digits.replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function ageOf(birthYear: number | null): number | null {
  if (!birthYear) return null;
  return new Date().getFullYear() - birthYear;
}

export const clinicRepo = {
  async get(): Promise<Clinic> {
    const rows = await q<Clinic>('SELECT * FROM clinic WHERE id = 1');
    return rows[0];
  },
  async update(patch: Partial<Clinic>): Promise<void> {
    const keys = Object.keys(patch).filter((k) => k !== 'id');
    if (!keys.length) return;
    const sql = `UPDATE clinic SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`;
    await run(sql, keys.map((k) => (patch as Record<string, SqlValue>)[k]));
  },
};

export const hoursRepo = {
  async list(): Promise<WorkHours[]> {
    return q<WorkHours>('SELECT * FROM work_hours ORDER BY dow');
  },
  async get(dow: number): Promise<WorkHours | undefined> {
    const rows = await q<WorkHours>('SELECT * FROM work_hours WHERE dow = ?', [dow]);
    return rows[0];
  },
  async update(dow: number, patch: Partial<WorkHours>): Promise<void> {
    const keys = Object.keys(patch).filter((k) => k !== 'dow');
    const sql = `UPDATE work_hours SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE dow = ?`;
    await run(sql, [...keys.map((k) => (patch as Record<string, SqlValue>)[k]), dow]);
  },
};

export const doctorsRepo = {
  async list(): Promise<Doctor[]> {
    return q<Doctor>('SELECT * FROM doctors WHERE is_active = 1 ORDER BY id');
  },
  async create(input: Omit<Doctor, 'id' | 'is_active'>): Promise<number> {
    await run('INSERT INTO doctors (name, title, specialty, phone) VALUES (?, ?, ?, ?)',
      [input.name, input.title, input.specialty, input.phone]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0].id);
  },
  async update(id: number, patch: Partial<Doctor>): Promise<void> {
    await run('UPDATE doctors SET name = COALESCE(?, name), title = COALESCE(?, title), specialty = COALESCE(?, specialty), phone = COALESCE(?, phone) WHERE id = ?',
      [patch.name ?? null, patch.title ?? null, patch.specialty ?? null, patch.phone ?? null, id]);
  },
  async remove(id: number): Promise<void> {
    await run('UPDATE doctors SET is_active = 0 WHERE id = ?', [id]);
  },
};

export const visitTypesRepo = {
  async list(): Promise<VisitType[]> {
    return q<VisitType>('SELECT * FROM visit_types WHERE is_active = 1 ORDER BY sort, id');
  },
  async get(id: number): Promise<VisitType | undefined> {
    const rows = await q<VisitType>('SELECT * FROM visit_types WHERE id = ?', [id]);
    return rows[0];
  },
  async create(input: { name: string; minutes: number; price: number | null }): Promise<number> {
    const max = await q<{ m: number | null }>('SELECT MAX(sort) AS m FROM visit_types');
    await run('INSERT INTO visit_types (name, minutes, price, sort) VALUES (?, ?, ?, ?)',
      [input.name, input.minutes, input.price, Number(max[0]?.m ?? 0) + 1]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0].id);
  },
  async update(id: number, patch: Partial<VisitType>): Promise<void> {
    await run('UPDATE visit_types SET name = COALESCE(?, name), minutes = COALESCE(?, minutes), price = ? WHERE id = ?',
      [patch.name ?? null, patch.minutes ?? null, patch.price === undefined ? null : patch.price, id]);
  },
  async remove(id: number): Promise<void> {
    await run('UPDATE visit_types SET is_active = 0 WHERE id = ?', [id]);
  },
};

/** One place for the file-number shape: a letter A-F, a dash, then a number. */
const FILE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/**
 * The next patient file number, unique among existing files. Files made before
 * this rule keep their numbers; only new files are generated.
 */
async function nextFileNo(): Promise<string> {
  const rows = await q<{ m: number | null }>(
    "SELECT MAX(CAST(substr(file_no, instr(file_no, '-') + 1) AS INTEGER)) AS m FROM patients WHERE file_no LIKE '%-%'");
  let n = Number(rows[0]?.m ?? 0) + 1;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const candidate = `${FILE_LETTERS[(n - 1) % FILE_LETTERS.length]}-${n}`;
    const clash = await q<{ id: number }>('SELECT id FROM patients WHERE file_no = ?', [candidate]);
    if (!clash.length) return candidate;
    n += 1;
  }
  return `A-${n}`;
}

export const patientsRepo = {
  async list(options: { search?: string; filter?: 'all' | 'upcoming' | 'none' } = {}): Promise<PatientRow[]> {
    const search = (options.search ?? '').trim();
    const like = `%${search}%`;
    const filter = options.filter ?? 'all';
    const rows = await q<PatientRow>(`
      SELECT p.*,
        (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id) AS visits_count,
        (SELECT MIN(b.date) FROM bookings b WHERE b.patient_id = p.id AND b.status IN ('booked','confirmed','arrived','in_room') AND b.date >= date('now')) AS next_date,
        (SELECT b.status FROM bookings b WHERE b.patient_id = p.id AND b.status IN ('booked','confirmed','arrived','in_room') AND b.date >= date('now') ORDER BY b.date LIMIT 1) AS next_status,
        (SELECT MAX(b.date) FROM bookings b WHERE b.patient_id = p.id) AS last_date,
        (SELECT COALESCE(SUM(v.price), 0) FROM visits v WHERE v.patient_id = p.id) AS total_revenue
      FROM patients p
      WHERE p.is_active = 1
        AND (? = '' OR p.name LIKE ? OR p.phone LIKE ? OR p.file_no LIKE ?)
      ORDER BY p.id DESC`, [search, like, like, like]);
    if (filter === 'upcoming') return rows.filter((r) => r.next_date);
    if (filter === 'none') return rows.filter((r) => Number(r.visits_count) === 0 && !r.next_date);
    return rows;
  },
  async get(id: number): Promise<PatientRow | undefined> {
    const rows = await q<PatientRow>(`
      SELECT p.*,
        (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id) AS visits_count,
        (SELECT MIN(b.date) FROM bookings b WHERE b.patient_id = p.id AND b.status IN ('booked','confirmed','arrived','in_room') AND b.date >= date('now')) AS next_date,
        NULL AS next_status,
        (SELECT MAX(b.date) FROM bookings b WHERE b.patient_id = p.id) AS last_date,
        (SELECT COALESCE(SUM(v.price), 0) FROM visits v WHERE v.patient_id = p.id) AS total_revenue
      FROM patients p WHERE p.id = ?`, [id]);
    return rows[0];
  },
  async byPhoneOrFile(term: string): Promise<Patient | undefined> {
    const cleaned = term.replace(/\s/g, '');
    const rows = await q<Patient>('SELECT * FROM patients WHERE phone = ? OR file_no = ? LIMIT 1', [cleaned, cleaned]);
    return rows[0];
  },
  async create(input: { name: string; phone: string; birth_year?: number | null; notes?: string }): Promise<number> {
    const fileNo = await nextFileNo();
    await run('INSERT INTO patients (file_no, name, phone, birth_year, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [fileNo, input.name, input.phone.replace(/\s/g, ''), input.birth_year ?? null, input.notes ?? '', stamp()]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0].id);
  },
  async update(id: number, patch: Partial<Patient>): Promise<void> {
    if (patch.file_no !== undefined && patch.file_no !== null) {
      const wanted = toLatin(String(patch.file_no).trim());
      if (!wanted) throw new Error('اكتب رقم الملف');
      const clash = await q<{ id: number }>('SELECT id FROM patients WHERE file_no = ? AND id != ?', [wanted, id]);
      if (clash.length) throw new Error('رقم الملف ده مستخدم في ملف تاني — اختر رقماً غيره');
      await run('UPDATE patients SET file_no = ? WHERE id = ?', [wanted, id]);
    }
    await run('UPDATE patients SET name = COALESCE(?, name), phone = COALESCE(?, phone), birth_year = ?, notes = COALESCE(?, notes) WHERE id = ?',
      [patch.name ?? null, patch.phone?.replace(/\s/g, '') ?? null, patch.birth_year ?? null, patch.notes ?? null, id]);
  },
  async remove(id: number): Promise<void> {
    await run('UPDATE patients SET is_active = 0 WHERE id = ?', [id]);
    await run('DELETE FROM users WHERE patient_id = ?', [id]);
  },
};

export const usersRepo = {
  async byUsername(username: string): Promise<User | undefined> {
    const rows = await q<User>('SELECT * FROM users WHERE username = ? AND is_active = 1', [username.replace(/\s/g, '')]);
    return rows[0];
  },
  async byId(id: number): Promise<User | undefined> {
    const rows = await q<User>('SELECT * FROM users WHERE id = ?', [id]);
    return rows[0];
  },
  async forPatient(patientId: number): Promise<User | undefined> {
    const rows = await q<User>('SELECT * FROM users WHERE patient_id = ? AND role = ?', [patientId, 'patient']);
    return rows[0];
  },
  async staff(): Promise<User[]> {
    return q<User>("SELECT * FROM users WHERE role IN ('doctor','secretary') AND is_active = 1 ORDER BY CASE WHEN role = 'doctor' THEN 0 ELSE 1 END, id");
  },
  async create(input: { role: User['role']; name: string; username: string; password: string; patient_id?: number | null }): Promise<number> {
    await run('INSERT INTO users (role, username, password, pass_hash, name, patient_id) VALUES (?, ?, ?, ?, ?, ?)',
      [input.role, input.username.replace(/\s/g, ''), input.password, hashPassword(input.password), input.name, input.patient_id ?? null]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0].id);
  },
  async setPassword(id: number, password: string): Promise<void> {
    await run('UPDATE users SET password = ?, pass_hash = ? WHERE id = ?', [password, hashPassword(password), id]);
  },
  async touchLogin(id: number): Promise<void> {
    await run('UPDATE users SET last_login = ? WHERE id = ?', [stamp(), id]);
  },
  async remove(id: number): Promise<void> {
    await run('DELETE FROM users WHERE id = ? AND role != ?', [id, 'doctor']);
  },
};

export const bookingsRepo = {
  /** How many bookings each day in a range carries, for the agenda day strip. */
  async countsBetween(from: string, to: string): Promise<Record<string, number>> {
    const rows = await q<{ date: string; n: number }>(
      "SELECT date, COUNT(*) AS n FROM bookings WHERE date >= ? AND date <= ? AND status != 'cancelled' GROUP BY date", [from, to]);
    const out: Record<string, number> = {};
    for (const row of rows) out[row.date] = Number(row.n);
    return out;
  },
  async byDate(date: string): Promise<BookingRow[]> {
    return q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b
      JOIN patients p ON p.id = b.patient_id
      JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.date = ? AND b.status != 'cancelled'
      ORDER BY b.time`, [date]);
  },
  async get(id: number): Promise<BookingRow | undefined> {
    const rows = await q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.id = ?`, [id]);
    return rows[0];
  },
  async byRef(ref: string): Promise<BookingRow | undefined> {
    const rows = await q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE UPPER(b.ref) = UPPER(?)`, [ref.trim()]);
    return rows[0];
  },
  async forPatient(patientId: number): Promise<BookingRow[]> {
    return q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.patient_id = ? ORDER BY b.date DESC, b.time DESC`, [patientId]);
  },
  async recent(limit = 4): Promise<BookingRow[]> {
    return q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.status != 'cancelled'
      ORDER BY b.date DESC, b.time DESC LIMIT ?`, [limit]);
  },
  /**
   * Creates a booking inside one transaction and re-checks the slot capacity
   * there, so two people cannot take the same seat. (The Kotlin package this
   * app grew out of locked the slot too, but rewrote the whole day map; here the
   * booking row is the single source of truth.)
   */
  async create(input: {
    patient_id: number; visit_type_id: number; date: string; time: string;
    notes?: string; source?: string; status?: BookingStatus;
  }): Promise<number> {
    return getDriver().transaction(async () => {
      const capacity = (await clinicRepo.get()).slot_capacity;
      const taken = await q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM bookings WHERE date = ? AND time = ? AND status != 'cancelled'",
        [input.date, input.time]);
      if (Number(taken[0]?.n ?? 0) >= capacity) throw new Error('هذا الموعد اكتمل، اختر وقتاً آخر');
      return insertBooking(input);
    });
  },
  async createUnlocked(input: {
    patient_id: number; visit_type_id: number; date: string; time: string;
    notes?: string; source?: string; status?: BookingStatus;
  }): Promise<number> {
    return insertBooking(input);
  },
  async setStatus(id: number, status: BookingStatus): Promise<void> {
    await run('UPDATE bookings SET status = ? WHERE id = ?', [status, id]);
  },
  async confirm(id: number): Promise<void> {
    await run("UPDATE bookings SET status = 'confirmed' WHERE id = ? AND status = 'booked'", [id]);
  },
  /** Arrival assigns the next sequential queue number of that day. */
  async arrive(id: number): Promise<number> {
    const booking = await bookingsRepo.get(id);
    if (!booking) throw new Error('booking not found');
    if (booking.queue_no) return Number(booking.queue_no);
    const max = await q<{ m: number | null }>('SELECT MAX(queue_no) AS m FROM bookings WHERE date = ?', [booking.date]);
    const nextNo = Number(max[0]?.m ?? 0) + 1;
    await run("UPDATE bookings SET status = 'arrived', queue_no = ? WHERE id = ?", [nextNo, id]);
    await notificationsRepo.add('arrival', `وصلت ${booking.patient_name}`, `دور ${nextNo} · ${booking.visit_name}`);
    return nextNo;
  },
  async complete(id: number): Promise<void> {
    const booking = await bookingsRepo.get(id);
    if (!booking) return;
    await run("UPDATE bookings SET status = 'done' WHERE id = ?", [id]);
    const visit = await q<{ id: number }>(
      'INSERT INTO visits (patient_id, booking_id, visit_type_id, date, price, status) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
      [booking.patient_id, booking.id, booking.visit_type_id, booking.date, booking.price, 'done']);
    if (booking.price) {
      await run('INSERT INTO payments (visit_id, amount, method, date) VALUES (?, ?, ?, ?)',
        [visit[0]?.id ?? null, booking.price, 'cash', booking.date]);
    }
    await auditRepo.add('system', 'إنهاء زيارة', 'booking', String(id), booking.patient_name);
  },
  async markNoShow(id: number): Promise<void> {
    await run("UPDATE bookings SET status = 'no_show' WHERE id = ?", [id]);
  },
  async cancel(id: number): Promise<void> {
    await run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", [id]);
  },
  async moveToRoom(id: number): Promise<void> {
    await run("UPDATE bookings SET status = 'in_room' WHERE id = ?", [id]);
  },
  async queueOf(date: string): Promise<BookingRow[]> {
    return q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.date = ? AND b.status IN ('arrived','in_room','done','no_show')
      ORDER BY CASE WHEN b.queue_no IS NULL THEN 1 ELSE 0 END, b.queue_no`, [date]);
  },
  /** Next waiting patient after the one in the room. */
  async callNext(date: string): Promise<BookingRow | undefined> {
    const rows = await q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.date = ? AND b.status = 'arrived'
      ORDER BY b.queue_no LIMIT 1`, [date]);
    return rows[0];
  },
};

/**
 * The reference on the patient's card: letter, the day of the month, then the
 * number within that hour. A-26-1, A-26-2, then B-26-1.
 *
 * The letter covers two hours of the clinic day: A is the first two hours from
 * the clinic's own opening time, B the next two, and so on through the alphabet.
 * With no schedule set it falls back to the wall clock. This is the only place
 * the rule lives.
 */
const HOURS_PER_LETTER = 2;

async function refLetterFor(date: string, time: string): Promise<string> {
  const hours = await hoursRepo.get(parseISO(date).getDay());
  const opening = hours && hours.is_open && hours.p1_from ? Number(hours.p1_from.slice(0, 2)) : null;
  const slotHour = Number(time.slice(0, 2));
  const firstHour = opening === null ? slotHour : opening;
  const index = Math.max(0, slotHour - firstHour);
  return String.fromCharCode(65 + (Math.floor(index / HOURS_PER_LETTER) % 26));
}

async function nextRef(date: string, time: string): Promise<string> {
  const dayPart = parseISO(date).getDate();
  const letter = await refLetterFor(date, time);
  const hour = time.slice(0, 2);
  const taken = await q<{ n: number }>(
    "SELECT COUNT(*) AS n FROM bookings WHERE date = ? AND substr(time, 1, 2) = ? AND status != 'cancelled'", [date, hour]);
  let counter = Number(taken[0]?.n ?? 0) + 1;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const candidate = `${letter}-${dayPart}-${counter}`;
    const exists = await q<{ n: number }>('SELECT COUNT(*) AS n FROM bookings WHERE ref = ?', [candidate]);
    if (!Number(exists[0].n)) return candidate;
    counter += 1;
  }
  return `${letter}-${dayPart}-${counter}`;
}

async function insertBooking(input: {
  patient_id: number; visit_type_id: number; date: string; time: string;
  notes?: string; source?: string; status?: BookingStatus;
}): Promise<number> {
  {
    const vt = await visitTypesRepo.get(input.visit_type_id);
    const ref = await nextRef(input.date, input.time);
    const doctor = (await doctorsRepo.list())[0];
    await run(`INSERT INTO bookings (ref, patient_id, visit_type_id, doctor_id, date, time, status, notes, price, source, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ref, input.patient_id, input.visit_type_id, doctor?.id ?? null, input.date, input.time,
        input.status ?? 'booked', input.notes ?? '', vt?.price ?? null, input.source ?? 'staff', stamp()]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0].id);
  }
}

export const visitsRepo = {
  async forPatient(patientId: number): Promise<VisitRow[]> {
    return q<VisitRow>(`
      SELECT v.*, t.name AS visit_name FROM visits v
      JOIN visit_types t ON t.id = v.visit_type_id
      WHERE v.patient_id = ? ORDER BY v.date DESC`, [patientId]);
  },
  async inRange(from: string, to: string): Promise<VisitRow[]> {
    return q<VisitRow>(`
      SELECT v.*, t.name AS visit_name FROM visits v
      JOIN visit_types t ON t.id = v.visit_type_id
      WHERE v.date >= ? AND v.date <= ? ORDER BY v.date DESC`, [from, to]);
  },
};

export const revenueRepo = {
  async summary(from: string, to: string) {
    const rows = await visitsRepo.inRange(from, to);
    const total = rows.reduce((sum, v) => sum + Number(v.price ?? 0), 0);
    const byType = new Map<string, { name: string; total: number; count: number }>();
    for (const v of rows) {
      const entry = byType.get(v.visit_name) ?? { name: v.visit_name, total: 0, count: 0 };
      entry.total += Number(v.price ?? 0);
      entry.count += 1;
      byType.set(v.visit_name, entry);
    }
    return {
      total,
      count: rows.length,
      average: rows.length ? Math.round(total / rows.length) : 0,
      byType: [...byType.values()].sort((a, b) => b.total - a.total),
      visits: rows,
    };
  },
  async monthOf(iso: string) {
    const date = parseISO(iso);
    const from = isoOf(new Date(date.getFullYear(), date.getMonth(), 1));
    const to = isoOf(new Date(date.getFullYear(), date.getMonth() + 1, 0));
    return revenueRepo.summary(from, to);
  },
};

export const auditRepo = {
  async add(actor: string, action: string, entity: string, entityId: string, detail = ''): Promise<void> {
    await run('INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)',
      [stamp(), actor, action, entity, entityId, detail]);
  },
  async list(limit = 40) {
    return q<{ id: number; at: string; actor: string; action: string; entity: string; entity_id: string; detail: string }>(
      'SELECT * FROM audit_log ORDER BY id DESC LIMIT ?', [limit]);
  },
};

export const notificationsRepo = {
  async add(kind: string, title: string, body = ''): Promise<void> {
    await run('INSERT INTO notifications (at, kind, title, body) VALUES (?, ?, ?, ?)', [stamp(), kind, title, body]);
  },
  async list(limit = 30) {
    return q<{ id: number; at: string; kind: string; title: string; body: string; is_read: number }>(
      'SELECT * FROM notifications ORDER BY id DESC LIMIT ?', [limit]);
  },
  async unreadCount(): Promise<number> {
    const rows = await q<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE is_read = 0');
    return Number(rows[0]?.n ?? 0);
  },
  async markAllRead(): Promise<void> {
    await run('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
  },
};

export const slotsRepo = {
  /** Slots for a day, from the working hours, with capacity and who booked them. */
  async forDate(date: string, visitTypeId: number) {
    const clinic = await clinicRepo.get();
    const dow = parseISO(date).getDay();
    const hours = await hoursRepo.get(dow);
    if (!hours || !hours.is_open) return { open: false, slots: [] as { time: string; booked: number; capacity: number; full: boolean }[] };
    const vt = await visitTypesRepo.get(visitTypeId);
    const step = vt?.minutes ?? clinic.exam_minutes;
    const capacity = clinic.slot_capacity;
    const periods: Array<[string, string]> = [];
    if (hours.p1_from && hours.p1_to) periods.push([hours.p1_from, hours.p1_to]);
    if (hours.p2_from && hours.p2_to) periods.push([hours.p2_from, hours.p2_to]);
    const taken = await q<{ time: string; n: number }>(
      "SELECT time, COUNT(*) AS n FROM bookings WHERE date = ? AND status != 'cancelled' GROUP BY time", [date]);
    const takenMap = new Map(taken.map((t) => [t.time, Number(t.n)]));
    const slots: { time: string; booked: number; capacity: number; full: boolean }[] = [];
    for (const [from, to] of periods) {
      for (let m = minutesOf(from); m + step <= minutesOf(to); m += step) {
        const time = timeOf(m);
        const booked = takenMap.get(time) ?? 0;
        slots.push({ time, booked, capacity, full: booked >= capacity });
      }
    }
    return { open: true, slots };
  },
  /** The next open days that still have a free slot, starting today. */
  async nextOpenDays(count: number, visitTypeId: number, fromDate = todayISO()) {
    const days: { date: string; free: number; total: number }[] = [];
    for (let i = 0; i < 30 && days.length < count; i += 1) {
      const date = addDays(fromDate, i);
      const { open, slots } = await slotsRepo.forDate(date, visitTypeId);
      if (!open || !slots.length) continue;
      const free = slots.filter((s) => !s.full).length;
      if (!free) continue;
      days.push({ date, free, total: slots.length });
    }
    return days;
  },
};

export const statsRepo = {
  async day(date: string) {
    const rows = await bookingsRepo.byDate(date);
    const arrived = rows.filter((b) => ['arrived', 'in_room', 'done'].includes(b.status));
    const waiting = rows.filter((b) => ['arrived', 'in_room'].includes(b.status));
    const visits = await visitsRepo.inRange(date, date);
    const revenue = visits.reduce((sum, v) => sum + Number(v.price ?? 0), 0);
    return { all: rows.length, arrived: arrived.length, waiting: waiting.length, revenue, visits: visits.length, bookings: rows };
  },
};

export const whatsapp = {
  link(phone: string, message: string): string {
    const digits = phone.replace(/\D/g, '');
    const international = digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
    return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
  },
  bookingMessage(template: string, values: Record<string, string>): string {
    return Object.entries(values).reduce((text, [key, value]) => text.split(`{${key}}`).join(value), template);
  },
};

export const bookingClock = { nowClock };
