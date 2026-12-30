import { getDriver } from './db';
import { queueRow } from '../lib/sheet-sync';
import type { SqlValue } from './driver';
import {
  type Booking, type BookingRow, type BookingStatus, type Clinic, type Doctor, type LineItem,
  type Patient, type PatientRow, type PersonalEventRow, type Service, type User, type VisitRow, type VisitType, type WorkHours,
} from './types';
import { DEFAULT_PERMS, type PageId, type Perm, type PermRole } from '../lib/permissions';
import { addDays, clock12, isoOf, longDate, minutesOf, nowClock, parseISO, stamp, timeOf, toLatin, todayISO } from '../lib/format';
import { decryptText, encryptText, generatePassword } from '../lib/secret';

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
  return String(phone).replace(/[^0-9]/g, '');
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
    const before = await clinicRepo.get();
    const sql = `UPDATE clinic SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`;
    await run(sql, keys.map((k) => (patch as Record<string, SqlValue>)[k]));
    // «مدة الكشف» هي مدة الموعد الافتراضية: أي نوع زيارة لسه على المدة القديمة بيتبعها
    if (patch.exam_minutes !== undefined) {
      const oldMinutes = Number(before?.exam_minutes ?? 0);
      const nextMinutes = Number(patch.exam_minutes);
      if (oldMinutes && nextMinutes && oldMinutes !== nextMinutes) {
        await run('UPDATE visit_types SET minutes = ? WHERE minutes = ?', [nextMinutes, oldMinutes]);
      }
    }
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

/** قائمة الانتظار: مريضة اليوم مليان، تتسجل هنا وتاخد أول ميعاد يفضى. */
export interface WaitingRow {
  id: number;
  name: string;
  phone: string;
  visit_type_id: number | null;
  note: string;
  status: string;
  booking_id: number | null;
  created_at: string;
}

export const waitingRepo = {
  async list(): Promise<WaitingRow[]> {
    return q<WaitingRow>("SELECT * FROM waiting_list WHERE status = 'waiting' ORDER BY id");
  },
  async add(input: { name: string; phone?: string; visit_type_id?: number | null; note?: string }): Promise<number> {
    const rows = await q<{ id: number }>(
      'INSERT INTO waiting_list (name, phone, visit_type_id, note, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
      [input.name.trim(), (input.phone ?? '').trim(), input.visit_type_id ?? null, (input.note ?? '').trim(), stamp()]);
    return Number(rows[0]?.id ?? 0);
  },
  async remove(id: number): Promise<void> {
    await run("DELETE FROM waiting_list WHERE id = ?", [id]);
  },
  async markBooked(id: number, bookingId: number): Promise<void> {
    await run("UPDATE waiting_list SET status = 'booked', booking_id = ? WHERE id = ?", [bookingId, id]);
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
    // Soft delete: bookings and visits keep pointing at the row, so the old
    // name stays on them while the type disappears from the booking list.
    await run('UPDATE visit_types SET is_active = 0 WHERE id = ?', [id]);
  },
  /** The price of the type plus every service attached to it — one price per service, set on الخدمات. */
  async totalPrice(id: number): Promise<number | null> {
    const type = await visitTypesRepo.get(id);
    if (!type) return null;
    const services = await servicesRepo.forType(id);
    if (type.price === null && !services.length) return null;
    return Number(type.price ?? 0) + services.reduce((sum, service) => sum + Number(service.price ?? 0), 0);
  },
  async usageCount(id: number): Promise<number> {
    const rows = await q<{ n: number }>('SELECT COUNT(*) AS n FROM bookings WHERE visit_type_id = ?', [id]);
    return Number(rows[0]?.n ?? 0);
  },
};

/** Services the clinic offers, each with its own price. Same shape as visit types. */
export const servicesRepo = {
  async list(): Promise<Service[]> {
    return q<Service>('SELECT * FROM services WHERE is_active = 1 ORDER BY sort, id');
  },
  async create(input: { name: string; price: number | null }): Promise<number> {
    const max = await q<{ m: number | null }>('SELECT MAX(sort) AS m FROM services');
    await run('INSERT INTO services (name, price, sort) VALUES (?, ?, ?)',
      [input.name, input.price, Number(max[0]?.m ?? 0) + 1]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0].id);
  },
  async update(id: number, patch: Partial<Service>): Promise<void> {
    await run('UPDATE services SET name = COALESCE(?, name), price = ? WHERE id = ?',
      [patch.name ?? null, patch.price === undefined ? null : patch.price, id]);
  },
  async remove(id: number): Promise<void> {
    await run('UPDATE services SET is_active = 0 WHERE id = ?', [id]);
  },
  /** The services attached to a visit type. Their prices live here, not on the type. */
  async forType(visitTypeId: number): Promise<Service[]> {
    return q<Service>(`SELECT s.* FROM services s
      JOIN visit_type_services l ON l.service_id = s.id
      WHERE l.visit_type_id = ? AND s.is_active = 1 ORDER BY s.sort, s.id`, [visitTypeId]);
  },
  async links(): Promise<Record<number, number[]>> {
    const rows = await q<{ visit_type_id: number; service_id: number }>('SELECT * FROM visit_type_services');
    const out: Record<number, number[]> = {};
    for (const row of rows) {
      const key = Number(row.visit_type_id);
      out[key] = [...(out[key] ?? []), Number(row.service_id)];
    }
    return out;
  },
  async setForType(visitTypeId: number, serviceIds: number[]): Promise<void> {
    await run('DELETE FROM visit_type_services WHERE visit_type_id = ?', [visitTypeId]);
    for (const id of serviceIds) {
      await run('INSERT OR IGNORE INTO visit_type_services (visit_type_id, service_id) VALUES (?, ?)', [visitTypeId, id]);
    }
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
    const search = toLatin((options.search ?? '').trim());
    const like = `%${search}%`;
    // بحث الاسم بيتجاهل فروق الهمزة والتاء المربوطة والياء
    const likeName = `%${search.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')}%`;
    const filter = options.filter ?? 'all';
    const rows = await q<PatientRow>(`
      SELECT p.*,
        (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id) AS visits_count,
        (SELECT MIN(b.date) FROM bookings b WHERE b.patient_id = p.id AND b.status IN ('pending','booked','arrived','in_room') AND b.date >= date('now')) AS next_date,
        (SELECT b.status FROM bookings b WHERE b.patient_id = p.id AND b.status IN ('pending','booked','arrived','in_room') AND b.date >= date('now') ORDER BY b.date LIMIT 1) AS next_status,
        (SELECT MAX(b.date) FROM bookings b WHERE b.patient_id = p.id) AS last_date,
        (SELECT COALESCE(SUM(v.price), 0) FROM visits v WHERE v.patient_id = p.id) AS total_revenue
      FROM patients p
      WHERE p.is_active = 1
        AND (? = '' OR p.name LIKE ? OR p.phone LIKE ? OR p.file_no LIKE ?
             OR replace(replace(replace(replace(replace(p.name, 'أ', 'ا'), 'إ', 'ا'), 'آ', 'ا'), 'ة', 'ه'), 'ى', 'ي') LIKE ?)
      ORDER BY p.id DESC`, [search, like, like, like, likeName]);
    if (filter === 'upcoming') return rows.filter((r) => r.next_date);
    if (filter === 'none') return rows.filter((r) => Number(r.visits_count) === 0 && !r.next_date);
    return rows;
  },
  async get(id: number): Promise<PatientRow | undefined> {
    const rows = await q<PatientRow>(`
      SELECT p.*,
        (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id) AS visits_count,
        (SELECT MIN(b.date) FROM bookings b WHERE b.patient_id = p.id AND b.status IN ('pending','booked','arrived','in_room') AND b.date >= date('now')) AS next_date,
        NULL AS next_status,
        (SELECT MAX(b.date) FROM bookings b WHERE b.patient_id = p.id) AS last_date,
        (SELECT COALESCE(SUM(v.price), 0) FROM visits v WHERE v.patient_id = p.id) AS total_revenue
      FROM patients p WHERE p.id = ?`, [id]);
    return rows[0];
  },
  /** بحث بالموبايل بالظبط — مش رقم ملف ولا جزء من الرقم. */
  async byPhone(phone: string): Promise<Patient | undefined> {
    const cleaned = phone.replace(/\s/g, '');
    if (!cleaned) return undefined;
    const rows = await q<Patient>('SELECT * FROM patients WHERE phone = ? LIMIT 1', [cleaned]);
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
    const id = Number(rows[0].id);
    // Every file gets a login with a password issued with it: username is her
    // mobile, or her file number when she has no mobile.
    const username = input.phone.replace(/\s/g, '') || fileNo;
    const taken = await q<{ id: number }>('SELECT id FROM users WHERE username = ?', [username]);
    if (!taken.length) {
      await usersRepo.create({ role: 'patient', name: input.name, username, patient_id: id });
    }
    await queueRow('patients', id);
    return id;
  },
  async update(id: number, patch: Partial<Patient>): Promise<void> {
    if (patch.file_no !== undefined && patch.file_no !== null) {
      const wanted = toLatin(String(patch.file_no).trim());
      if (!wanted) throw new Error('اكتب رقم الملف');
      const clash = await q<{ id: number }>('SELECT id FROM patients WHERE file_no = ? AND id != ?', [wanted, id]);
      if (clash.length) throw new Error('رقم الملف ده مستخدم في ملف تاني — اختر رقماً غيره');
      await run('UPDATE patients SET file_no = ? WHERE id = ?', [wanted, id]);
    }
    const nextPhone = patch.phone?.replace(/\s/g, '');
    await run('UPDATE patients SET name = COALESCE(?, name), phone = COALESCE(?, phone), birth_year = ?, notes = COALESCE(?, notes) WHERE id = ?',
      [patch.name ?? null, nextPhone ?? null, patch.birth_year ?? null, patch.notes ?? null, id]);

    // اسم المستخدم بتاعها هو موبايلها: بيتغير معاه، والباسورد زي ما هو.
    if (nextPhone) {
      const login = await q<{ id: number; username: string }>('SELECT id, username FROM users WHERE patient_id = ?', [id]);
      const mine = login[0];
      if (mine && mine.username !== nextPhone) {
        const clash = await q<{ id: number }>('SELECT id FROM users WHERE username = ? AND id != ?', [nextPhone, mine.id]);
        if (clash.length) throw new Error('الرقم ده مستخدم في حساب تاني — اختاري رقماً غيره');
        await run('UPDATE users SET username = ? WHERE id = ?', [nextPhone, mine.id]);
      }
    }
    await queueRow('patients', id);
  },
  async remove(id: number): Promise<void> {
    await run('UPDATE patients SET is_active = 0 WHERE id = ?', [id]);
    await run('DELETE FROM users WHERE patient_id = ?', [id]);
  },
};

export const patientsRepoExtra = {
  /** آخر زيارة مسجلة للمريضة: تاريخها ونوعها — بيتعرض في «حجز سريع» عشان الاستقبال يفتكرها. */
  async lastVisit(patientId: number): Promise<{ date: string; visit_name: string; visit_type_id: number } | null> {
    const rows = await q<{ date: string; visit_name: string; visit_type_id: number }>(`
      SELECT b.date, t.name AS visit_name, b.visit_type_id
      FROM bookings b JOIN visit_types t ON t.id = b.visit_type_id
      WHERE b.patient_id = ? AND b.status IN ('done','arrived','in_room')
      ORDER BY b.date DESC LIMIT 1`, [patientId]);
    return rows[0] ?? null;
  },
};

/** أفراد العيلة على ملف المريضة: الاسم والقرابة، والحجز بيتم باسمهم. */
export const familyRepo = {
  async list(patientId: number): Promise<Array<{ id: number; name: string; relation: string }>> {
    return q<{ id: number; name: string; relation: string }>(
      'SELECT id, name, relation FROM family_members WHERE patient_id = ? ORDER BY id', [patientId]);
  },
  async add(patientId: number, name: string, relation = ''): Promise<number> {
    const clean = name.trim();
    if (clean.length < 2) throw new Error('اكتبي اسم فرد العيلة');
    const rows = await q<{ id: number }>(
      'INSERT INTO family_members (patient_id, name, relation, created_at) VALUES (?, ?, ?, ?) RETURNING id',
      [patientId, clean, relation.trim(), stamp()]);
    const memberId = Number(rows[0]?.id ?? 0);
    await queueRow('family_members', memberId);
    return memberId;
  },
  async remove(id: number): Promise<void> {
    await queueRow('family_members', id, true);
    await run('DELETE FROM family_members WHERE id = ?', [id]);
  },
};

export const usersRepo = {
  async byUsername(username: string): Promise<User | undefined> {
    // The login accepts the same digits he was given: Arabic-Indic or Latin.
    const key = toLatin(username).replace(/\s/g, '');
    const rows = await q<User>('SELECT * FROM users WHERE username = ? AND is_active = 1', [key]);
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
  /**
   * A password is issued with the account: six digits when nobody typed one.
   * It is stored encrypted beside the hash, never as readable text.
   */
  async create(input: { role: User['role']; name: string; username: string; password?: string; patient_id?: number | null }): Promise<number> {
    const password = (input.password ?? '').trim() || generatePassword();
    const enc = await encryptText(password);
    await run('INSERT INTO users (role, username, password, pass_hash, password_enc, name, patient_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [input.role, toLatin(input.username).replace(/\s/g, ''), '', hashPassword(password), enc, input.name, input.patient_id ?? null]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0].id);
  },
  async get(id: number): Promise<User | undefined> {
    const rows = await q<User>('SELECT * FROM users WHERE id = ?', [id]);
    return rows[0];
  },
  async setPassword(id: number, password: string): Promise<void> {
    await run('UPDATE users SET password = ?, pass_hash = ?, password_enc = ? WHERE id = ?',
      ['', hashPassword(password), await encryptText(password), id]);
  },
  /** The issued password, decrypted for the staff screen. */
  async passwordOf(user: User): Promise<string> {
    if (user.password_enc) {
      const plain = await decryptText(user.password_enc);
      if (plain) return plain;
    }
    return user.password ?? '';
  },
  async touchLogin(id: number): Promise<void> {
    await run('UPDATE users SET last_login = ? WHERE id = ?', [stamp(), id]);
  },
  async remove(id: number): Promise<void> {
    await run('DELETE FROM users WHERE id = ? AND role != ?', [id, 'doctor']);
  },
};


/**
 * أرقام الدور المعروضة = ترتيب الطابور الحالي (اللي في الكشف أول واحد).
 * نفس الحساب في كل الصفحات عشان الرقم يبقى واحد في القائمة وفي مواعيد اليوم.
 */
export function queuePositions(rows: Array<{ id: number; status: string }>): Map<number, number> {
  const inRoom = rows.filter((row) => row.status === 'in_room');
  const waiting = rows.filter((row) => row.status === 'arrived');
  const positions = new Map<number, number>();
  [...inRoom, ...waiting].forEach((row, index) => positions.set(row.id, index + 1));
  return positions;
}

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
  /** حجز المريضة في يوم معيّن (غير الملغي) — لو موجود يبقى مش هينفع حجز تاني في نفس اليوم. */
  async onDay(patientId: number, date: string): Promise<BookingRow | undefined> {
    const rows = await q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.patient_id = ? AND b.date = ? AND b.status != 'cancelled'
      ORDER BY b.time LIMIT 1`, [patientId, date]);
    return rows[0];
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
    notes?: string; source?: string; status?: BookingStatus; for_name?: string;
  }): Promise<number> {
    return getDriver().transaction(async () => {
      const capacity = (await clinicRepo.get()).slot_capacity;
      const taken = await q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM bookings WHERE date = ? AND time = ? AND status != 'cancelled'",
        [input.date, input.time]);
      if (Number(taken[0]?.n ?? 0) >= capacity) throw new Error('هذا الموعد اكتمل، اختر وقتاً آخر');
      // مريضة واحدة، حجز واحد في اليوم — لو ليها حجز تاني في نفس اليوم مينفعش يتعمل واحد جديد
      // حجز واحد في اليوم لنفس الشخص — لكن فرد من العيلة يقدر يحجز في نفس اليوم
      const sameDay = await q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM bookings WHERE patient_id = ? AND date = ? AND status != 'cancelled' AND for_name = ?",
        [input.patient_id, input.date, (input.for_name ?? '').trim()]);
      if (Number(sameDay[0]?.n ?? 0) > 0) throw new Error('عندها حجز في نفس اليوم بالفعل');
      // النهاردة: مفيش حجز في وقت عدّى
      if (input.date === todayISO() && minutesOf(input.time) <= minutesOf(nowClock())) {
        throw new Error('الوقت ده عدّى — اختر وقتاً بعده');
      }
      return insertBooking(input);
    });
  },
  async createUnlocked(input: {
    patient_id: number; visit_type_id: number; date: string; time: string; for_name?: string;
    notes?: string; source?: string; status?: BookingStatus;
  }): Promise<number> {
    return insertBooking(input);
  },
  /**
   * Change the visit type of an existing booking. The price follows the type's
   * price from settings, and the reference, the date, the time and the identity
   * of the booking stay exactly as they were. The change is written to the log
   * so it shows in the patient's file and in سجل التغييرات.
   */
  async changeVisitType(id: number, visitTypeId: number, actor = 'staff'): Promise<BookingRow> {
    const booking = await bookingsRepo.get(id);
    if (!booking) throw new Error('الحجز غير موجود');
    if (booking.status === 'done') throw new Error('الزيارة تمت — مش ممكن تغيير نوعها بعد كده');
    const vt = await visitTypesRepo.get(visitTypeId);
    if (!vt) throw new Error('نوع الزيارة غير موجود');
    if (Number(booking.visit_type_id) === Number(visitTypeId)) return booking;
    await run('UPDATE bookings SET visit_type_id = ?, price = ? WHERE id = ?', [visitTypeId, vt.price, id]);
    await itemsRepo.syncServices(id, visitTypeId);
    await auditRepo.add(actor, 'تغيير نوع الزيارة', 'booking', String(id), `${booking.visit_name} ← ${vt.name} · ${booking.patient_name}`);
    return (await bookingsRepo.get(id)) as BookingRow;
  },
  async setStatus(id: number, status: BookingStatus): Promise<void> {
    await run('UPDATE bookings SET status = ? WHERE id = ?', [status, id]);
    await queueRow('bookings', id);
  },
  /** The WhatsApp confirmation went out: «قيد التنفيذ» becomes «محجوز». */
  async markConfirmationSent(id: number, actor = 'staff'): Promise<void> {
    const booking = await bookingsRepo.get(id);
    if (!booking) return;
    await run("UPDATE bookings SET status = 'booked' WHERE id = ? AND status = 'pending'", [id]);
    await auditRepo.add(actor, 'إرسال تأكيد واتساب', 'booking', String(id), `${booking.patient_name} · ${booking.ref}`);
  },
  /** Arrival assigns the next sequential queue number of that day. */
  async arrive(id: number): Promise<number> {
    const booking = await bookingsRepo.get(id);
    if (!booking) throw new Error('booking not found');
    if (booking.queue_no) return Number(booking.queue_no);
    const max = await q<{ m: number | null }>('SELECT MAX(queue_no) AS m FROM bookings WHERE date = ?', [booking.date]);
    const nextNo = Number(max[0]?.m ?? 0) + 1;
    const maxOrder = await q<{ m: number | null }>('SELECT MAX(queue_order) AS m FROM bookings WHERE date = ?', [booking.date]);
    const nextOrder = Number(maxOrder[0]?.m ?? 0) + 1;
    await run("UPDATE bookings SET status = 'arrived', queue_no = ?, queue_order = ? WHERE id = ?", [nextNo, nextOrder, id]);
    await notificationsRepo.add('arrival', `وصلت ${booking.patient_name}`, `دور ${nextNo} · ${booking.visit_name}`);
    await queueRow('bookings', id);
    return nextNo;
  },
  async complete(id: number): Promise<void> {
    const booking = await bookingsRepo.get(id);
    if (!booking) return;
    await run("UPDATE bookings SET status = 'done' WHERE id = ?", [id]);
    const items = await itemsRepo.forBooking(id);
    const total = totalOf(booking.price, items);
    const visit = await q<{ id: number }>(
      'INSERT INTO visits (patient_id, booking_id, visit_type_id, date, price, status) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
      [booking.patient_id, booking.id, booking.visit_type_id, booking.date, total, 'done']);
    const visitId = Number(visit[0]?.id ?? 0);
    for (const item of items) {
      await run('INSERT INTO visit_items (visit_id, label, amount) VALUES (?, ?, ?)', [visitId, item.label, item.amount]);
    }
    if (total) {
      await run('INSERT INTO payments (visit_id, amount, method, date) VALUES (?, ?, ?, ?)',
        [visitId, total, 'cash', booking.date]);
    }
    await queueRow('visits', visitId);
    await queueRow('bookings', id);
    await auditRepo.add('system', 'إنهاء زيارة', 'booking', String(id), `${booking.patient_name} · ${total}`);
  },
  /** Move a booking to another day/time. The reference and the identity stay. */
  async reschedule(
    id: number, date: string, time: string, actor = 'staff',
    extra: { visit_type_id?: number; notes?: string; pending?: boolean } = {},
  ): Promise<void> {
    const booking = await bookingsRepo.get(id);
    if (!booking) throw new Error('الحجز غير موجود');
    const capacity = (await clinicRepo.get()).slot_capacity;
    const taken = await q<{ n: number }>(
      "SELECT COUNT(*) AS n FROM bookings WHERE date = ? AND time = ? AND status != 'cancelled' AND id != ?",
      [date, time, id]);
    if (Number(taken[0]?.n ?? 0) >= capacity) throw new Error('هذا الموعد اكتمل، اختر وقتاً آخر');
    if (date === todayISO() && minutesOf(time) <= minutesOf(nowClock())) {
      throw new Error('الوقت ده عدّى — اختر وقتاً بعده');
    }
    const typeId = extra.visit_type_id ?? Number(booking.visit_type_id);
    const vt = await visitTypesRepo.get(typeId);
    await run('UPDATE bookings SET date = ?, time = ?, visit_type_id = ?, price = ?, notes = ? WHERE id = ?',
      [date, time, typeId, vt?.price ?? booking.price ?? null, extra.notes ?? booking.notes ?? '', id]);
    // تعديل المريضة بترجّع الحجز «قيد التنفيذ» لحد ما العيادة تأكده تاني
    if (extra.pending) await run("UPDATE bookings SET status = 'pending', queue_no = NULL, queue_order = NULL WHERE id = ?", [id]);
    await auditRepo.add(actor, 'تأجيل الموعد', 'booking', String(id),
      `${booking.patient_name} · ${booking.date} ${booking.time} ← ${date} ${time}`);
  },
  /** حذف موعد: الصف بيتشال والوقت بيتفضى، والزيارة لو موجودة بتفضل في ملف المريضة. */
  async remove(id: number, actor = 'staff'): Promise<void> {
    const booking = await bookingsRepo.get(id);
    if (!booking) throw new Error('الحجز غير موجود');
    await auditRepo.add(actor, 'حذف موعد', 'booking', String(id),
      `${booking.ref} · ${booking.patient_name} · ${booking.date} ${booking.time}`);
    await run('DELETE FROM bookings WHERE id = ?', [id]);
  },
  /** Bookings still «قيد التنفيذ» an hour after they were made. */
  async stalePending(minutes = 60): Promise<BookingRow[]> {
    return q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.status = 'pending'
        AND datetime(b.created_at) <= datetime('now', ?)
      ORDER BY b.created_at`, [`-${minutes} minutes`]);
  },
  /** Raise one bell alert per stale booking, never twice. */
  async alertStalePending(minutes = 60): Promise<number> {
    const rows = await bookingsRepo.stalePending(minutes);
    let raised = 0;
    for (const row of rows) {
      const seen = await q<{ n: number }>(
        "SELECT COUNT(*) AS n FROM notifications WHERE kind = 'unconfirmed' AND body LIKE ?", [`%${row.ref}%`]);
      if (Number(seen[0]?.n ?? 0)) continue;
      await notificationsRepo.add('unconfirmed', `حجز لسه قيد التنفيذ: ${row.patient_name}`,
        `${row.ref} · ${row.visit_name} · ${row.date} ${row.time} — ابعت تأكيد الواتساب`);
      raised += 1;
    }
    return raised;
  },
  async cancel(id: number): Promise<void> {
    await run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", [id]);
  },
  async moveToRoom(id: number): Promise<void> {
    await run("UPDATE bookings SET status = 'in_room' WHERE id = ?", [id]);
  },
  /**
   * ترتيب قائمة الانتظار بالسحب: الأرقام تتكتب من جديد على ترتيب اللي اتسحب.
   * اللي في الكشف بيفضل الأول، والباقي بالترتيب اللي الموظفة سابته.
   */
  async reorderQueue(date: string, orderedIds: number[], actor?: string): Promise<void> {
    await getDriver().transaction(async () => {
      let position = 1;
      for (const id of orderedIds) {
        await run('UPDATE bookings SET queue_order = ? WHERE id = ? AND date = ?', [position, id, date]);
        position += 1;
      }
    });
    if (actor) await auditRepo.add(actor, 'ترتيب قائمة الانتظار', 'booking', date, `${orderedIds.length} في الطابور`);
  },
  /** كل الحجوزات الجاية (من النهاردة لأدام) بحالتها — صفحة «مواعيد العيادة القادمة». */
  async upcoming(days = 30): Promise<BookingRow[]> {
    const from = todayISO();
    const to = addDays(from, days);
    return q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.date >= ? AND b.date <= ? AND b.status IN ('pending','booked','arrived','in_room')
      ORDER BY b.date, b.time, b.id`, [from, to]);
  },
  async queueOf(date: string): Promise<BookingRow[]> {
    return q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.date = ? AND b.status IN ('arrived','in_room')
      ORDER BY CASE WHEN b.queue_order IS NULL THEN 1 ELSE 0 END, b.queue_order, b.queue_no, b.id`, [date]);
  },
  /** Next waiting patient after the one in the room. */
  async callNext(date: string): Promise<BookingRow | undefined> {
    const rows = await q<BookingRow>(`
      SELECT b.*, p.name AS patient_name, p.phone AS patient_phone, p.file_no, v.name AS visit_name
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN visit_types v ON v.id = b.visit_type_id
      WHERE b.date = ? AND b.status = 'arrived'
      ORDER BY CASE WHEN b.queue_order IS NULL THEN 1 ELSE 0 END, b.queue_order, b.queue_no, b.id LIMIT 1`, [date]);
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
  notes?: string; source?: string; status?: BookingStatus; for_name?: string;
}): Promise<number> {
  {
    const vt = await visitTypesRepo.get(input.visit_type_id);
    const ref = await nextRef(input.date, input.time);
    const doctor = (await doctorsRepo.list())[0];
    // A booking the clinic itself makes is «محجوز» at once. Only a booking that
    // comes from the patient's side waits as «قيد التنفيذ» for staff confirmation.
    const source = input.source ?? 'staff';
    const fromPatient = source === 'patient' || source === 'guest';
    const status = input.status ?? (fromPatient ? 'pending' : 'booked');
    await run(`INSERT INTO bookings (ref, patient_id, visit_type_id, doctor_id, date, time, status, notes, price, source, created_at, for_name)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ref, input.patient_id, input.visit_type_id, doctor?.id ?? null, input.date, input.time,
        status, input.notes ?? '', vt?.price ?? null, source, stamp(), (input.for_name ?? '').trim()]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    const bookingId = Number(rows[0].id);
    await itemsRepo.syncServices(bookingId, input.visit_type_id);
    await queueRow('bookings', bookingId);
    return bookingId;
  }
}

export const visitsRepo = {
  async forPatient(patientId: number): Promise<VisitRow[]> {
    return q<VisitRow>(`
      SELECT v.*, t.name AS visit_name FROM visits v
      JOIN visit_types t ON t.id = v.visit_type_id
      WHERE v.patient_id = ? ORDER BY v.date DESC`, [patientId]);
  },
  /** What the clinic actually collected for a visit: its price, else its payments. */
  async totalBetween(from: string, to: string): Promise<number> {
    const rows = await q<{ total: number | null }>(`
      SELECT COALESCE(SUM(COALESCE(v.price, (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.visit_id = v.id), 0)), 0) AS total
      FROM visits v WHERE v.date >= ? AND v.date <= ?`, [from, to]);
    return Number(rows[0]?.total ?? 0);
  },
  async inRange(from: string, to: string): Promise<VisitRow[]> {
    return q<VisitRow>(`
      SELECT v.*, t.name AS visit_name, p.name AS patient_name
      FROM visits v
      JOIN visit_types t ON t.id = v.visit_type_id
      JOIN patients p ON p.id = v.patient_id
      WHERE v.date >= ? AND v.date <= ? ORDER BY v.date DESC`, [from, to]);
  },
};

/**
 * الدفعات: كل مبلغ قبضته العيادة، مربوط بالحجز (قبل الزيارة) وبالزيارة (بعدها).
 * الإيراد اللي بيتقرا في التقارير هو مجموع اللي اتدفع فعلًا، مش سعر الزيارة.
 */
export const paymentsRepo = {
  async add(input: { bookingId?: number | null; visitId?: number | null; amount: number; method?: string; date?: string }): Promise<number> {
    const amount = Math.round(Number(input.amount));
    if (!Number.isFinite(amount) || amount === 0) throw new Error('اكتب مبلغ صحيح');
    const rows = await q<{ id: number }>(
      'INSERT INTO payments (visit_id, booking_id, amount, method, date) VALUES (?, ?, ?, ?, ?) RETURNING id',
      [input.visitId ?? null, input.bookingId ?? null, amount, input.method ?? 'cash', input.date ?? new Date().toISOString().slice(0, 10)]);
    await auditRepo.add('staff', 'تسجيل دفعة', 'booking', String(input.bookingId ?? input.visitId ?? ''), String(amount));
    const paymentId = Number(rows[0]?.id ?? 0);
    await queueRow('payments', paymentId);
    return paymentId;
  },
  async paidForBooking(bookingId: number): Promise<number> {
    const rows = await q<{ total: number | null }>(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE booking_id = ?', [bookingId]);
    return Number(rows[0]?.total ?? 0);
  },
  async paidForVisit(visitId: number): Promise<number> {
    const rows = await q<{ total: number | null }>(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE visit_id = ?', [visitId]);
    return Number(rows[0]?.total ?? 0);
  },
  /** اللي اتقبض فعلًا في فترة — ده اللي بيتقرا كإيراد. */
  async collectedBetween(from: string, to: string): Promise<number> {
    const rows = await q<{ total: number | null }>(
      'SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE date >= ? AND date <= ?', [from, to]);
    return Number(rows[0]?.total ?? 0);
  },
};

export const revenueRepo = {
  async summary(from: string, to: string) {
    const rows = await visitsRepo.inRange(from, to);
    const billed = await visitsRepo.totalBetween(from, to);
    const collected = await paymentsRepo.collectedBetween(from, to);
    const paid = await q<{ visit_id: number; total: number }>(
      'SELECT visit_id, COALESCE(SUM(amount), 0) AS total FROM payments WHERE visit_id IS NOT NULL GROUP BY visit_id');
    const paidByVisit = new Map(paid.map((row) => [Number(row.visit_id), Number(row.total)]));
    const visits = rows.map((row) => ({ ...row, paid: paidByVisit.get(Number(row.id)) ?? 0 }));
    const total = collected;
    const byType = new Map<string, { name: string; total: number; count: number }>();
    for (const v of rows) {
      const entry = byType.get(v.visit_name) ?? { name: v.visit_name, total: 0, count: 0 };
      entry.total += Number(v.price ?? 0);
      entry.count += 1;
      byType.set(v.visit_name, entry);
    }
    return {
      total,
      collected,
      billed,
      remaining: Math.max(0, billed - collected),
      count: rows.length,
      average: rows.length ? Math.round(billed / rows.length) : 0,
      byType: [...byType.values()].sort((a, b) => b.total - a.total),
      visits,
    };
  },
  async monthOf(iso: string) {
    const date = parseISO(iso);
    const from = isoOf(new Date(date.getFullYear(), date.getMonth(), 1));
    const to = isoOf(new Date(date.getFullYear(), date.getMonth() + 1, 0));
    return revenueRepo.summary(from, to);
  },
};

/** Base price plus every بند on the visit — the same sum the invoice shows. */
export function totalOf(price: number | null | undefined, items: LineItem[]): number {
  return Number(price ?? 0) + items.reduce((sum, item) => sum + Number(item.amount), 0);
}

export const itemsRepo = {
  async forBooking(bookingId: number): Promise<LineItem[]> {
    return q<LineItem>('SELECT id, label, amount, service_id FROM booking_items WHERE booking_id = ? ORDER BY id', [bookingId]);
  },
  /**
   * The بنود that come from the services attached to the booking's visit type.
   * Manual lines (service_id empty) are left alone. The amount is read from the
   * services list, so a service price is typed in exactly one place.
   */
  async syncServices(bookingId: number, visitTypeId: number): Promise<void> {
    await run('DELETE FROM booking_items WHERE booking_id = ? AND service_id IS NOT NULL', [bookingId]);
    const services = await servicesRepo.forType(visitTypeId);
    for (const service of services) {
      if (service.price === null) continue;
      await run('INSERT INTO booking_items (booking_id, service_id, label, amount, created_at) VALUES (?, ?, ?, ?, ?)',
        [bookingId, service.id, service.name, Number(service.price), stamp()]);
    }
  },
  async forVisit(visitId: number): Promise<LineItem[]> {
    return q<LineItem>('SELECT id, label, amount FROM visit_items WHERE visit_id = ? ORDER BY id', [visitId]);
  },
  async totalsForBookings(ids: number[]): Promise<Record<number, number>> {
    if (!ids.length) return {};
    const marks = ids.map(() => '?').join(',');
    const rows = await q<{ booking_id: number; total: number | null }>(
      `SELECT booking_id, SUM(amount) AS total FROM booking_items WHERE booking_id IN (${marks}) GROUP BY booking_id`, ids);
    const out: Record<number, number> = {};
    for (const row of rows) out[Number(row.booking_id)] = Number(row.total ?? 0);
    return out;
  },
  async addToBooking(bookingId: number, label: string, amount: number): Promise<void> {
    const name = label.trim();
    if (!name) throw new Error('اكتب اسم البند');
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('اكتب مبلغاً أكبر من صفر');
    await run('INSERT INTO booking_items (booking_id, label, amount, created_at) VALUES (?, ?, ?, ?)',
      [bookingId, name, Math.round(amount), stamp()]);
  },
  /** A per-visit override: only this booking changes, the services page keeps its price. */
  async updateAmount(itemId: number, amount: number): Promise<void> {
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('اكتب مبلغاً أكبر من صفر');
    await run('UPDATE booking_items SET amount = ? WHERE id = ?', [Math.round(amount), itemId]);
  },
  async removeFromBooking(itemId: number): Promise<void> {
    await run('DELETE FROM booking_items WHERE id = ?', [itemId]);
  },
};

/**
 * Page permissions. Rows exist only for what the doctor changed; anything not
 * stored falls back to the defaults in lib/permissions.ts.
 */
export const permissionsRepo = {
  async forRole(role: PermRole): Promise<Record<PageId, Perm>> {
    const rows = await q<{ page: string; can_view: number; can_hide: number; can_add: number; can_edit: number }>(
      'SELECT page, can_view, can_hide, can_add, can_edit FROM page_permissions WHERE role = ?', [role]);
    const out = { ...DEFAULT_PERMS[role] };
    for (const row of rows) {
      const id = row.page as PageId;
      if (!out[id]) continue;
      out[id] = {
        view: Number(row.can_view), hide: Number(row.can_hide),
        add: Number(row.can_add), edit: Number(row.can_edit),
      };
    }
    return out;
  },
  async set(role: PermRole, page: PageId, patch: Partial<Perm>): Promise<void> {
    const current = (await permissionsRepo.forRole(role))[page];
    const next = { ...current, ...patch };
    await run(`INSERT INTO page_permissions (role, page, can_view, can_hide, can_add, can_edit)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(role, page) DO UPDATE SET
                 can_view = excluded.can_view, can_hide = excluded.can_hide,
                 can_add = excluded.can_add, can_edit = excluded.can_edit`,
      [role, page, next.view, next.hide, next.add, next.edit]);
  },
  async reset(role: PermRole): Promise<void> {
    await run('DELETE FROM page_permissions WHERE role = ?', [role]);
  },
};

/**
 * مواعيد الطبيب الشخصية. جدول مستقل تماماً: مش بيلمس الحجوزات ولا السعة
 * ولا العدادات — الطبيب بيسجل مشاغله (مؤتمر، عملية، مشوار) بشكل أسبوع وشهر.
 */
export const personalRepo = {
  async between(from: string, to: string): Promise<PersonalEventRow[]> {
    return q<PersonalEventRow>('SELECT * FROM personal_events WHERE date >= ? AND date <= ? ORDER BY date, time, id', [from, to]);
  },
  async on(date: string): Promise<PersonalEventRow[]> {
    return q<PersonalEventRow>('SELECT * FROM personal_events WHERE date = ? ORDER BY time, id', [date]);
  },
  async create(input: { title: string; date: string; time: string; note?: string }): Promise<number> {
    const title = input.title.trim();
    if (!title) throw new Error('اكتب عنوان الموعد');
    if (!input.date) throw new Error('اختر اليوم');
    if (!input.time) throw new Error('اختر الوقت');
    await run('INSERT INTO personal_events (title, date, time, note, created_at) VALUES (?, ?, ?, ?, ?)',
      [title, input.date, input.time, (input.note ?? '').trim(), stamp()]);
    const rows = await q<{ id: number }>('SELECT last_insert_rowid() AS id');
    return Number(rows[0]?.id ?? 0);
  },
  async update(id: number, input: { title: string; date: string; time: string; note?: string }): Promise<void> {
    const title = input.title.trim();
    if (!title) throw new Error('اكتب عنوان الموعد');
    await run('UPDATE personal_events SET title = ?, date = ?, time = ?, note = ? WHERE id = ?',
      [title, input.date, input.time, (input.note ?? '').trim(), id]);
  },
  async remove(id: number): Promise<void> {
    await run('DELETE FROM personal_events WHERE id = ?', [id]);
  },
  /** الأيام اللي فيها مواعيد، عشان الشهر يبان عليه اللي مشغول. */
  async daysWithEvents(from: string, to: string): Promise<string[]> {
    const rows = await q<{ date: string }>('SELECT DISTINCT date FROM personal_events WHERE date >= ? AND date <= ?', [from, to]);
    return rows.map((row) => row.date);
  },
};

export const auditRepo = {
  async add(actor: string, action: string, entity: string, entityId: string, detail = ''): Promise<void> {
    await run('INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)',
      [stamp(), actor, action, entity, entityId, detail]);
  },
  /** The last few changes on one record, newest first. */
  async forEntity(entity: string, entityId: string, limit = 3) {
    return q<{ id: number; at: string; actor: string; action: string; detail: string }>(
      'SELECT id, at, actor, action, detail FROM audit_log WHERE entity = ? AND entity_id = ? ORDER BY id DESC LIMIT ?',
      [entity, entityId, limit]);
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

/**
 * تنبيهات المريضة: العيادة لما تأكد الحجز بيوصلها تنبيه، وقبل الموعد بساعتين
 * بيوصلها تذكير. التنبيه بيتكتب مرة واحدة لكل حجز — مهما فتحت التطبيق.
 */
export const patientNotifsRepo = {
  async list(patientId: number, limit = 40) {
    return q<{ id: number; at: string; kind: string; title: string; body: string; is_read: number }>(
      'SELECT * FROM patient_notifications WHERE patient_id = ? ORDER BY id DESC LIMIT ?', [patientId, limit]);
  },
  async unreadCount(patientId: number): Promise<number> {
    const rows = await q<{ n: number }>(
      'SELECT COUNT(*) AS n FROM patient_notifications WHERE patient_id = ? AND is_read = 0', [patientId]);
    return Number(rows[0]?.n ?? 0);
  },
  async markAllRead(patientId: number): Promise<void> {
    await run('UPDATE patient_notifications SET is_read = 1 WHERE patient_id = ? AND is_read = 0', [patientId]);
  },
  /** بيبني التنبيهات الناقصة من حجوزات المريضة، ويرجّع الجديد بس. */
  async sync(patientId: number): Promise<Array<{ id: number; kind: string; title: string; body: string }>> {
    const rows = await bookingsRepo.forPatient(patientId);
    const fresh: Array<{ id: number; kind: string; title: string; body: string }> = [];
    for (const b of rows) {
      if (b.status === 'cancelled') continue;
      const when = new Date(`${b.date}T${b.time}:00`);
      const reminderAt = when.getTime() - 120 * 60 * 1000;
      const now = Date.now();
      const line = `${b.visit_name} · ${longDate(b.date)} · ${clock12(b.time)}`;
      if (b.status !== 'pending') {
        fresh.push(...await once(patientId, b.id, 'confirm',
          'العيادة أكدت حجزك',
          `${b.ref} · ${line}`));
      }
      if (now >= reminderAt && now < when.getTime()) {
        fresh.push(...await once(patientId, b.id, 'reminder',
          'فاضل ساعتين على موعدك',
          `${b.ref} · ${line}`));
      }
    }
    return fresh;
  },
};

/** بيكتب التنبيه لو مش مكتوب قبل كده، ويرجّعه عشان يتقرأ مرة واحدة. */
async function once(patientId: number, bookingId: number, kind: string, title: string, body: string) {
  const seen = await q<{ n: number }>(
    'SELECT COUNT(*) AS n FROM patient_notifications WHERE patient_id = ? AND booking_id = ? AND kind = ?',
    [patientId, bookingId, kind]);
  if (Number(seen[0]?.n ?? 0)) return [];
  await run('INSERT INTO patient_notifications (patient_id, booking_id, kind, at, title, body) VALUES (?, ?, ?, ?, ?, ?)',
    [patientId, bookingId, kind, stamp(), title, body]);
  const idRows = await q<{ id: number }>('SELECT id FROM patient_notifications ORDER BY id DESC LIMIT 1');
  return [{ id: Number(idRows[0]?.id ?? 0), kind, title, body }];
}

/**
 * تنظيف الحجوزات المكررة: المريضة ليها حجز واحد في اليوم. لو البيانات القديمة
 * فيها أكتر من حجز في نفس اليوم (وهما لسه قيد التنفيذ أو محجوزين)، بيفضل
 * الأخير في الوقت والباقي بيتشال — واللي اتشال بيتكتب في سجل التغييرات.
 */
export async function dedupeSameDayBookings(): Promise<Array<{ patient: string; date: string; kept: string; removed: string[] }>> {
  const rows = await q<{ id: number; patient_id: number; date: string; time: string; status: string; ref: string; patient_name: string }>(`
    SELECT b.id, b.patient_id, b.date, b.time, b.status, b.ref, p.name AS patient_name
    FROM bookings b JOIN patients p ON p.id = b.patient_id
    WHERE b.status IN ('pending', 'booked')
    ORDER BY b.patient_id, b.date, b.time`);
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = `${row.patient_id}|${row.date}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  const cleaned: Array<{ patient: string; date: string; kept: string; removed: string[] }> = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const keep = list[list.length - 1];
    const drop = list.slice(0, -1);
    for (const row of drop) {
      await run('DELETE FROM bookings WHERE id = ?', [row.id]);
      await auditRepo.add('system', 'حذف حجز مكرر', 'booking', String(row.id),
        `${row.ref} · ${row.patient_name} · ${row.date} ${row.time} — مريضة واحدة بحجز واحد في اليوم`);
    }
    cleaned.push({ patient: keep.patient_name, date: keep.date, kept: `${keep.time} ${keep.ref}`, removed: drop.map((row) => `${row.time} ${row.ref}`) });
  }
  return cleaned;
}

export const slotsRepo = {
  /** Slots for a day, from the working hours, with capacity and who booked them. */
  async forDate(date: string, visitTypeId: number) {
    const clinic = await clinicRepo.get();
    const dow = parseISO(date).getDay();
    const hours = await hoursRepo.get(dow);
    if (!hours || !hours.is_open) return { open: false, slots: [] as { time: string; booked: number; capacity: number; full: boolean }[] };
    // «مدة الكشف» بتاعة العيادة هي المصدر الوحيد لتقطيع الشبكة — مفيش مدة لكل نوع
    const step = Math.max(5, Number(clinic.exam_minutes) || 20);
    const capacity = clinic.slot_capacity;
    const periods: Array<[string, string]> = [];
    // الفترة بتتحسب بس لو طرفيها موجودين والنهاية بعد البداية
    if (hours.p1_from && hours.p1_to && minutesOf(hours.p1_to) > minutesOf(hours.p1_from)) periods.push([hours.p1_from, hours.p1_to]);
    if (hours.p2_from && hours.p2_to && minutesOf(hours.p2_to) > minutesOf(hours.p2_from)) periods.push([hours.p2_from, hours.p2_to]);
    const taken = await q<{ time: string; n: number }>(
      "SELECT time, COUNT(*) AS n FROM bookings WHERE date = ? AND status != 'cancelled' GROUP BY time", [date]);
    const takenMap = new Map(taken.map((t) => [t.time, Number(t.n)]));
    // النهاردة: الوقت اللي عدّ خلاص مش بيتعرض ولا بيتحسب في «متاحة»
    const isToday = date === todayISO();
    const nowMinutes = minutesOf(nowClock());
    const slots: { time: string; booked: number; capacity: number; full: boolean }[] = [];
    for (const [from, to] of periods) {
      for (let m = minutesOf(from); m + step <= minutesOf(to); m += step) {
        if (isToday && m <= nowMinutes) continue;
        const time = timeOf(m);
        const booked = takenMap.get(time) ?? 0;
        slots.push({ time, booked, capacity, full: booked >= capacity });
      }
    }
    return { open: true, slots };
  },
  /** كل الأيام الجاية بالترتيب — فيها مواعيد فاضية أو لأ — للاختيار في حجز جديد. */
  async upcomingDays(count: number, visitTypeId: number, fromDate = todayISO()) {
    const days: { date: string; free: number; total: number }[] = [];
    for (let i = 0; i < count; i += 1) {
      const date = addDays(fromDate, i);
      const { open, slots } = await slotsRepo.forDate(date, visitTypeId);
      days.push({
        date,
        free: open ? slots.filter((slot) => !slot.full).length : 0,
        total: open ? slots.length : 0,
      });
    }
    return days;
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

/**
 * الغياب: حجز عدّى عليه ساعتين من ميعاده ولسه ما حضرش بيتحول «لم يحضر».
 * بيتشغل أول ما التطبيق يفتح، وبيرجع الحجوزات اللي اتغيرت عشان العيادة تبعتلها واتساب.
 */
export const noShowRepo = {
  async sweep(date = new Date().toISOString().slice(0, 10)): Promise<BookingRow[]> {
    const rows = await bookingsRepo.byDate(date);
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const late = rows.filter((row) => {
      if (!['pending', 'booked'].includes(row.status)) return false;
      const [h, m] = row.time.split(':').map(Number);
      return nowMinutes - (h * 60 + m) >= 120;
    });
    for (const row of late) {
      await run("UPDATE bookings SET status = 'no_show' WHERE id = ?", [row.id]);
      await notificationsRepo.add('no_show', `لم تحضر ${row.patient_name}`, `${row.visit_name} · ${row.time} · ${row.ref}`);
      await auditRepo.add('system', 'تسجيل غياب', 'booking', String(row.id), `${row.patient_name} · ${row.ref}`);
    }
    return late;
  },
};

export const statsRepo = {
  async day(date: string) {
    const rows = await bookingsRepo.byDate(date);
    const arrived = rows.filter((b) => ['arrived', 'in_room', 'done'].includes(b.status));
    const waiting = rows.filter((b) => ['arrived', 'in_room'].includes(b.status));
    const visits = await visitsRepo.inRange(date, date);
    const revenue = await visitsRepo.totalBetween(date, date);
    const byStatus: Record<string, number> = {};
    for (const row of rows) byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    return { all: rows.length, arrived: arrived.length, waiting: waiting.length, revenue, visits: visits.length, bookings: rows, byStatus };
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


/**
 * Wipes everything the clinic recorded while testing: patients, bookings,
 * visits, payments, notifications and the audit trail. The clinic's own setup
 * (name, logo, hours, visit types, services, staff accounts) stays.
 */
export async function clearClinicData(): Promise<void> {
  for (const table of ['payments', 'visit_items', 'booking_items', 'visits', 'bookings', 'notifications', 'audit_log']) {
    await run(`DELETE FROM ${table}`);
  }
  await run("DELETE FROM sqlite_sequence WHERE name IN ('payments','visit_items','booking_items','visits','bookings')");
}


/**
 * تصفير قاعدة البيانات: مفيش حجوزات ولا حالات ولا زيارات ولا ملفات مرضى.
 * إعدادات العيادة وساعات العمل وأنواع الزيارة والخدمات وحسابات الفريق بتفضل.
 */
export async function zeroDatabase(): Promise<void> {
  for (const table of ['payments', 'visit_items', 'booking_items', 'visits', 'bookings', 'notifications', 'audit_log']) {
    await run(`DELETE FROM ${table}`);
  }
  await run("DELETE FROM users WHERE role = 'patient'");
  await run('DELETE FROM patients');
  await run("DELETE FROM sqlite_sequence WHERE name IN ('payments','visit_items','booking_items','visits','bookings','patients')");
}
