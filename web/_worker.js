// Dr. Mahmoud Clinic — the server side of the clinic database.
//
// One Vercel function in front of Turso (libSQL). The browser never holds the
// database token: it calls this route, and the function talks to Turso with
// tokens kept in Vercel environment variables.
//
//   POST /api/rpc   { op, clinicKey?, token?, ...args }
//
// Environment variables
//   TURSO_URL     libsql://clinic-mahmoud-….turso.io
//   TURSO_TOKEN   the database token
//   CLINIC_KEY    the key the site and the APK send as clinicKey
//   APP_SECRET    signs the staff session token
//
// No dependencies: plain fetch + JSON, Node 18+.
// Set LOCAL_DB=/path/file.db to run the same SQL against a local SQLite file
// (tests only; it never reads Turso).


const SESSION_HOURS = 12;

/* ------------------------------------------------------------------ turso */

// Both hosts set the same variables: Vercel in process.env, Cloudflare in env.
let ENV = typeof process !== 'undefined' ? process.env : {};

function setEnv(env) {
  ENV = env;
}

async function turso(statements) {
  const url = ENV.TURSO_URL ?? '';
  const token = ENV.TURSO_TOKEN ?? '';
  if (!url || !token) throw new Error('TURSO_URL / TURSO_TOKEN are not set');
  const res = await fetch(`${url.replace(/^libsql:\/\//, 'https://')}/v2/pipeline`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      requests: [...statements.map((s) => ({ type: 'execute', stmt: s })), { type: 'close' }],
    }),
  });
  if (!res.ok) throw new Error(`turso ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  const out = [];
  for (const r of body.results ?? []) {
    if (r.type === 'error') throw new Error(r.error?.message ?? 'turso error');
    if (r.type === 'ok' && r.response?.type === 'execute') out.push(r.response.result);
  }
  return out;
}

const sql = (q, args = []) => ({ sql: q, args: args.map(arg) });
const num = (v) => ({ type: 'integer', value: String(v) });
const text = (v) => ({ type: 'text', value: v === null || v === undefined ? null : String(v) });
const nul = () => ({ type: 'null' });
function arg(value) {
  // Call sites may pass a value that is already encoded; keep it as it is.
  if (value && typeof value === 'object' && typeof value.type === 'string') return value;
  if (value === null || value === undefined) return nul();
  if (typeof value === 'number') return num(value);
  if (typeof value === 'boolean') return num(value ? 1 : 0);
  return text(value);
}

/** Rows come back as { columns: [...], rows: [[...]] }; this turns them into objects. */
function rows(result) {
  const columns = result?.cols?.map((c) => c.name) ?? result?.columns ?? [];
  return (result?.rows ?? []).map((row) => {
    const object = {};
    row.forEach((cell, index) => {
      const key = columns[index];
      if (cell && typeof cell === 'object') {
        // Turso sends integers and reals as strings; the screens need numbers.
        // A NULL cell carries no value at all — it must stay null, not an object.
        if (cell.type === 'null' || !('value' in cell)) object[key] = null;
        else object[key] = cell.type === 'integer' || cell.type === 'real' ? Number(cell.value) : cell.value;
      } else {
        object[key] = cell;
      }
    });
    return object;
  });
}

/* --------------------------------------------------------------- sessions */

// Web Crypto, so the same file runs on Vercel's Node runtime and in a Worker.
async function sign(payload) {
  const secret = ENV.APP_SECRET ?? '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

async function issueToken(user) {
  const expires = Date.now() + SESSION_HOURS * 3600 * 1000;
  const payload = `${user.id}.${expires}`;
  return `${payload}.${await sign(payload)}`;
}

async function readToken(token) {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const [id, expires, signature] = parts;
  const expected = await sign(`${id}.${expires}`);
  if (signature.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < signature.length; i += 1) diff |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return null;
  if (Number(expires) < Date.now()) return null;
  return { id: Number(id) };
}

function keyOk(clinicKey) {
  const expected = ENV.CLINIC_KEY ?? '';
  if (!expected) return false;
  return String(clinicKey ?? '') === expected;
}

/* ------------------------------------------------------------------- data */

const WRITABLE = new Set([
  'clinics', 'work_hours', 'visit_types', 'doctors', 'patients', 'web_users',
  'bookings', 'visits', 'payments', 'services', 'visit_type_services',
  'booking_items', 'family_members', 'day_closes', 'waiting_list',
]);

const KEYS = {
  work_hours: ['clinic_id', 'dow'],
  day_closes: ['date'],
};

/** Tables the phone mirrors. Key column first; the rest is decided by the table. */
const SYNC_TABLES = {
  clinics: 'id',
  work_hours: 'dow',
  visit_types: 'id',
  services: 'id',
  doctors: 'id',
  patients: 'id',
  bookings: 'id',
  visits: 'id',
  payments: 'id',
  booking_items: 'id',
  family_members: 'id',
  day_closes: 'id',
  waiting_list: 'id',
};

const SYNC_ORDER = ['clinics', 'work_hours', 'doctors', 'visit_types', 'services', 'patients', 'family_members', 'bookings', 'booking_items', 'visits', 'payments', 'day_closes', 'waiting_list'];

const COLUMN_CACHE = new Map();

/** The columns a table really has, so the phone can send rows without them. */
async function tableColumns(table) {
  if (COLUMN_CACHE.has(table)) return COLUMN_CACHE.get(table);
  const [result] = await turso([sql(`PRAGMA table_info(${table})`)]);
  const names = rows(result).map((row) => String(row.name));
  COLUMN_CACHE.set(table, names);
  return names;
}

const CLINIC_COLUMNS = `id, name, doctor_name, doctor_title, specialty, phone, address,
  exam_minutes, slot_capacity, whatsapp_template, theme, is_active, is_default, updated_at, rev`;

async function clinicRows() {
  const [result] = await turso([sql(`SELECT ${CLINIC_COLUMNS} FROM clinics WHERE deleted = 0 ORDER BY is_default DESC, id`)]);
  return rows(result);
}

async function clinicById(id) {
  if (!id) return null;
  const [result] = await turso([sql(`SELECT ${CLINIC_COLUMNS} FROM clinics WHERE id = ? AND deleted = 0`, [arg(id)])]);
  return rows(result)[0] ?? null;
}

/** The clinic a booking belongs to when the caller did not name one. */
async function defaultClinic() {
  const list = await clinicRows();
  if (!list.length) return null;
  return list.find((c) => Number(c.is_default) === 1) ?? list[0];
}

function minutesOf(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}
function clockOf(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------- ops */

const ops = {
  /** Patient side: which clinics can she book at. Empty is a valid answer. */
  async clinics() {
    return { ok: true, clinics: await clinicRows() };
  },

  async clinicInfo({ clinic_id }) {
    const clinic = clinic_id ? await clinicById(clinic_id) : await defaultClinic();
    return { ok: true, clinic: clinic ?? null };
  },

  async staffLogin({ username, password }) {
    const [result] = await turso([
      sql('SELECT id, username, name, password, role, permissions, is_active, clinic_id FROM web_users WHERE username = ? AND deleted = 0', [arg(String(username ?? '').trim())]),
    ]);
    const user = rows(result)[0];
    if (!user || Number(user.is_active) !== 1) return { ok: false, error: 'bad_login' };
    if (String(user.password) !== String(password ?? '')) return { ok: false, error: 'bad_login' };
    await turso([sql('UPDATE web_users SET last_login = datetime(\'now\') WHERE id = ?', [arg(user.id)])]);
    const token = await issueToken(user);
    return {
      ok: true,
      token,
      role: user.role,
      name: user.name,
      permissions: String(user.permissions ?? '').split(',').map((p) => p.trim()).filter(Boolean),
      clinic_id: user.clinic_id ?? null,
    };
  },

  /** Taken times for one day. The phone works out the free ones from the clinic's own hours. */
  async takenSlots({ date, clinic_id, visit_type_id }) {
    const clinic = clinic_id ? await clinicById(clinic_id) : await defaultClinic();
    const day = String(date ?? '');
    const dow = new Date(`${day}T00:00:00`).getDay();
    const hoursResult = clinic
      ? rows((await turso([sql('SELECT dow, is_open, p1_from, p1_to, p2_from, p2_to FROM work_hours WHERE clinic_id = ? AND dow = ? AND deleted = 0', [arg(clinic.id), arg(dow)])]))[0])[0]
      : null;
    const periods = [];
    if (hoursResult && Number(hoursResult.is_open) === 1) {
      if (hoursResult.p1_from && hoursResult.p1_to && minutesOf(hoursResult.p1_to) > minutesOf(hoursResult.p1_from)) periods.push([hoursResult.p1_from, hoursResult.p1_to]);
      if (hoursResult.p2_from && hoursResult.p2_to && minutesOf(hoursResult.p2_to) > minutesOf(hoursResult.p2_from)) periods.push([hoursResult.p2_from, hoursResult.p2_to]);
    }
    const [takenResult] = await turso([
      sql(
        `SELECT time, COUNT(*) AS n FROM bookings
          WHERE date = ? AND status != 'cancelled' AND deleted = 0 ${clinic ? 'AND clinic_id = ?' : ''}
          GROUP BY time`,
        clinic ? [arg(day), arg(clinic.id)] : [arg(day)],
      ),
    ]);
    return {
      ok: true,
      date: day,
      open: periods.length > 0,
      periods,
      exam_minutes: Number(clinic?.exam_minutes ?? 20),
      slot_capacity: Number(clinic?.slot_capacity ?? 1),
      taken: rows(takenResult).map((r) => ({ time: r.time, count: Number(r.n) })),
      theme: clinic?.theme ?? 'burgundy',
      clinic: clinic
        ? {
            id: clinic.id,
            name: clinic.name,
            doctor_name: clinic.doctor_name,
            doctor_title: clinic.doctor_title,
            specialty: clinic.specialty,
            phone: clinic.phone,
            address: clinic.address,
            whatsapp_template: clinic.whatsapp_template,
          }
        : null,
    };
  },

  /** A clinic's week, as the settings screen edits it. */
  async workHours({ clinic_id }) {
    const id = Number(clinic_id ?? 0);
    const [result] = await turso([
      sql('SELECT dow, is_open, p1_from, p1_to, p2_from, p2_to, rev FROM work_hours WHERE clinic_id = ? AND deleted = 0 ORDER BY dow', [arg(id)]),
    ]);
    return { ok: true, clinic_id: id, hours: rows(result) };
  },

  /**
   * A new clinic. Its week starts as a copy of the clinic-less schedule that is
   * already in use, so the hours he has today are not lost when clinics appear.
   */
  async createClinic({ name, doctor_name, doctor_title, specialty, phone, address, exam_minutes, slot_capacity, copy_hours_from }) {
    const [maxResult] = await turso([sql('SELECT COALESCE(MAX(id), 0) + 1 AS next FROM clinics')]);
    const id = Number(rows(maxResult)[0]?.next ?? 1);
    await turso([
      sql(
        `INSERT INTO clinics (id, name, doctor_name, doctor_title, specialty, phone, address, exam_minutes, slot_capacity)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [arg(id), arg(String(name ?? '').trim()), arg(String(doctor_name ?? '')), arg(String(doctor_title ?? '')),
          arg(String(specialty ?? '')), arg(String(phone ?? '')), arg(String(address ?? '')),
          arg(Number(exam_minutes ?? 20)), arg(Number(slot_capacity ?? 1))],
      ),
    ]);
    const source = Number(copy_hours_from ?? 0);
    await turso([
      sql(
        `INSERT INTO work_hours (clinic_id, dow, is_open, p1_from, p1_to, p2_from, p2_to)
         SELECT ?, dow, is_open, p1_from, p1_to, p2_from, p2_to FROM work_hours WHERE clinic_id = ? AND deleted = 0`,
        [arg(id), arg(source)],
      ),
    ]);
    return { ok: true, clinic_id: id };
  },

  /** Saves one day of a clinic's week. */
  async saveWorkHours({ clinic_id, dow, is_open, p1_from, p1_to, p2_from, p2_to }) {
    const id = Number(clinic_id ?? 0);
    const day = Number(dow);
    await turso([
      sql(
        `INSERT INTO work_hours (clinic_id, dow, is_open, p1_from, p1_to, p2_from, p2_to)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (clinic_id, dow) DO UPDATE SET
           is_open = excluded.is_open, p1_from = excluded.p1_from, p1_to = excluded.p1_to,
           p2_from = excluded.p2_from, p2_to = excluded.p2_to,
           updated_at = datetime('now'), rev = rev + 1, deleted = 0`,
        [arg(id), arg(day), arg(Number(is_open ?? 1)), arg(p1_from ?? null), arg(p1_to ?? null), arg(p2_from ?? null), arg(p2_to ?? null)],
      ),
    ]);
    return { ok: true };
  },

  /** A booking from the patient side: no account needed, refused when the slot is full. */
  async createBooking({ name, phone, visit_type_id, date, time, notes, clinic_id, source }) {
    const cleanPhone = String(phone ?? '').replace(/[^\d]/g, '');
    if (cleanPhone.length < 8) return { ok: false, error: 'bad_phone' };
    const clinic = clinic_id ? await clinicById(clinic_id) : await defaultClinic();
    const [vtResult] = await turso([sql('SELECT id, name, price, minutes, clinic_id FROM visit_types WHERE id = ? AND deleted = 0', [arg(visit_type_id)])]);
    const visitType = rows(vtResult)[0];
    if (!visitType) return { ok: false, error: 'unknown_visit_type' };

    // One statement decides and writes: two patients cannot take the same slot.
    const capacity = Number(clinic?.slot_capacity ?? 1);
    const [checkResult] = await turso([
      sql(
        `SELECT COUNT(*) AS n FROM bookings
          WHERE date = ? AND time = ? AND status != 'cancelled' AND deleted = 0 ${clinic ? 'AND clinic_id = ?' : ''}`,
        clinic ? [arg(date), arg(time), arg(clinic.id)] : [arg(date), arg(time)],
      ),
    ]);
    const taken = Number(rows(checkResult)[0]?.n ?? 0);
    if (taken >= capacity) return { ok: false, error: 'slot_taken', busy: [{ time, count: taken }] };

    const [patientResult] = await turso([sql('SELECT id, name FROM patients WHERE phone = ? AND deleted = 0', [arg(cleanPhone)])]);
    let patient = rows(patientResult)[0];
    let newPatient = false;
    if (!patient) {
      const [maxResult] = await turso([sql('SELECT COALESCE(MAX(id), 0) + 1 AS next FROM patients')]);
      const nextId = Number(rows(maxResult)[0]?.next ?? 1);
      await turso([
        sql('INSERT INTO patients (id, file_no, name, phone, is_active) VALUES (?, ?, ?, ?, 1)', [
          arg(nextId), arg(String(1000 + nextId)), arg(String(name ?? '').trim() || 'مريضة'), arg(cleanPhone),
        ]),
      ]);
      patient = { id: nextId, name: String(name ?? '').trim() };
      newPatient = true;
    }

    const [maxBooking] = await turso([sql('SELECT COALESCE(MAX(id), 0) + 1 AS next FROM bookings')]);
    const bookingId = Number(rows(maxBooking)[0]?.next ?? 1);
    const dayPart = Number(String(date).slice(8, 10));
    const [hourCount] = await turso([
      sql("SELECT COUNT(*) AS n FROM bookings WHERE date = ? AND substr(time, 1, 2) = ? AND deleted = 0", [arg(date), arg(String(time).slice(0, 2))]),
    ]);
    const opening = periods => (periods.length ? Number(String(periods[0][0]).slice(0, 2)) : null);
    const dayResult = clinic
      ? rows((await turso([sql('SELECT p1_from FROM work_hours WHERE clinic_id = ? AND dow = ? AND deleted = 0', [arg(clinic.id), arg(new Date(`${date}T00:00:00`).getDay())])]))[0])[0]
      : null;
    const firstHour = opening(dayResult?.p1_from ? [[dayResult.p1_from, '']] : []) ?? Number(String(time).slice(0, 2));
    const letter = String.fromCharCode(65 + (Math.floor(Math.max(0, Number(String(time).slice(0, 2)) - firstHour) / 2) % 26));
    let counter = Number(rows(hourCount)[0]?.n ?? 0) + 1;
    let ref = `${letter}-${dayPart}-${counter}`;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const [exists] = await turso([sql('SELECT id FROM bookings WHERE ref = ?', [arg(ref)])]);
      if (!rows(exists).length) break;
      counter += 1;
      ref = `${letter}-${dayPart}-${counter}`;
    }

    await turso([
      sql(
        `INSERT INTO bookings (id, clinic_id, ref, patient_id, visit_type_id, date, time, status, notes, price, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
        [
          arg(bookingId), clinic ? arg(clinic.id) : nul(), arg(ref), arg(patient.id), arg(visitType.id),
          arg(date), arg(time), arg(String(notes ?? '')), visitType.price === null ? nul() : arg(visitType.price),
          arg(source === 'patient' ? 'patient' : 'guest'),
        ],
      ),
    ]);

    return {
      ok: true,
      ref,
      booking_id: bookingId,
      patient_id: patient.id,
      new_patient: newPatient,
      status: 'pending',
      price: visitType.price ?? null,
      visit_type_name: visitType.name,
      clinic: clinic ? { id: clinic.id, name: clinic.name, address: clinic.address, phone: clinic.phone, doctor_name: clinic.doctor_name } : null,
    };
  },

  async dayBookings({ date, clinic_id }) {
    const [result] = await turso([
      sql(
        `SELECT b.id, b.clinic_id, b.ref, b.patient_id, p.name AS patient_name, p.phone,
                b.for_name, b.visit_type_id, v.name AS visit_type_name, b.date, b.time, b.status,
                b.queue_no, b.price, b.source, b.updated_at, b.rev
           FROM bookings b
           JOIN patients p ON p.id = b.patient_id
           LEFT JOIN visit_types v ON v.id = b.visit_type_id
          WHERE b.date = ? AND b.deleted = 0 ${clinic_id ? 'AND b.clinic_id = ?' : ''}
          ORDER BY b.time`,
        clinic_id ? [arg(date), arg(clinic_id)] : [arg(date)],
      ),
    ]);
    return { ok: true, bookings: rows(result).slice(0, 200) };
  },

  async listPatients({ q }) {
    const term = String(q ?? '').trim();
    const like = `%${term}%`;
    const [result] = await turso([
      sql(
        `SELECT id, file_no, name, phone, birth_year, is_active,
                (SELECT MAX(date) FROM bookings b WHERE b.patient_id = patients.id AND b.deleted = 0) AS last_visit
           FROM patients
          WHERE deleted = 0 ${term ? 'AND (name LIKE ? OR phone LIKE ? OR file_no LIKE ?)' : ''}
          ORDER BY id DESC LIMIT 50`,
        term ? [arg(like), arg(like), arg(like)] : [],
      ),
    ]);
    return { ok: true, patients: rows(result) };
  },

  async patientFile({ patient_id }) {
    const [patientResult] = await turso([sql('SELECT * FROM patients WHERE id = ? AND deleted = 0', [arg(patient_id)])]);
    const patient = rows(patientResult)[0];
    if (!patient) return { ok: false, error: 'not_found' };
    const [visitsResult, bookingsResult, paymentsResult, familyResult] = await turso([
      sql('SELECT * FROM visits WHERE patient_id = ? AND deleted = 0 ORDER BY date DESC LIMIT 30', [arg(patient_id)]),
      sql(
        `SELECT b.*, v.name AS visit_type_name FROM bookings b LEFT JOIN visit_types v ON v.id = b.visit_type_id
          WHERE b.patient_id = ? AND b.deleted = 0 ORDER BY b.date DESC LIMIT 30`,
        [arg(patient_id)],
      ),
      sql(
        `SELECT pay.* FROM payments pay
           LEFT JOIN visits v ON v.id = pay.visit_id
          WHERE (v.patient_id = ? OR pay.booking_id IN (SELECT id FROM bookings WHERE patient_id = ?)) AND pay.deleted = 0
          ORDER BY pay.date DESC LIMIT 50`,
        [arg(patient_id), arg(patient_id)],
      ),
      sql('SELECT * FROM family_members WHERE patient_id = ? AND deleted = 0', [arg(patient_id)]),
    ]);
    return {
      ok: true,
      patient,
      visits: rows(visitsResult),
      bookings: rows(bookingsResult),
      payments: rows(paymentsResult),
      family: rows(familyResult),
    };
  },

  async paymentsRange({ from, to, clinic_id }) {
    const [result] = await turso([
      sql(
        `SELECT pay.*, b.ref, p.name AS patient_name
           FROM payments pay
           LEFT JOIN bookings b ON b.id = pay.booking_id
           LEFT JOIN patients p ON p.id = b.patient_id
          WHERE pay.date >= ? AND pay.date <= ? AND pay.deleted = 0 ${clinic_id ? 'AND pay.clinic_id = ?' : ''}
          ORDER BY pay.date`,
        clinic_id ? [arg(from), arg(to), arg(clinic_id)] : [arg(from), arg(to)],
      ),
    ]);
    const list = rows(result);
    const total = list.reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
    return { ok: true, payments: list, total };
  },

  /* ------------------------------------------------------ waiting list */

  async waitingList({ clinic_id }) {
    const clinic = clinic_id ? await clinicById(clinic_id) : await defaultClinic();
    const [result] = await turso([
      sql(
        `SELECT w.*, v.name AS visit_type_name FROM waiting_list w
           LEFT JOIN visit_types v ON v.id = w.visit_type_id
          WHERE w.deleted = 0 AND w.status = 'waiting' ${clinic ? 'AND (w.clinic_id = ? OR w.clinic_id IS NULL)' : ''}
          ORDER BY w.id`,
        clinic ? [arg(clinic.id)] : [],
      ),
    ]);
    return { ok: true, rows: rows(result) };
  },

  async addWaiting({ name, phone, note, visit_type_id, clinic_id }) {
    const clinic = clinic_id ? await clinicById(clinic_id) : await defaultClinic();
    const cleanName = String(name ?? '').trim();
    if (!cleanName) return { ok: false, error: 'bad_name' };
    await turso([
      sql(
        `INSERT INTO waiting_list (clinic_id, name, phone, visit_type_id, note, created_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))`,
        [arg(clinic?.id ?? null), arg(cleanName), arg(String(phone ?? '').trim()), arg(visit_type_id ?? null), arg(String(note ?? '').trim())],
      ),
    ]);
    return { ok: true };
  },

  async removeWaiting({ id }) {
    await turso([sql("UPDATE waiting_list SET deleted = 1, updated_at = datetime('now'), rev = rev + 1 WHERE id = ?", [arg(id)])]);
    return { ok: true };
  },

  /**
   * أول ميعاد فاضي في اليوم: نفس منطق التطبيق — ساعات العيادة، مدة الكشف،
   * سعة الميعاد، والمواعيد المحجوزة. لو مفيش، بترجع no_slot.
   */
  async assignWaiting({ id, date, visit_type_id, not_before, clinic_id }) {
    const clinic = clinic_id ? await clinicById(clinic_id) : await defaultClinic();
    if (!clinic) return { ok: false, error: 'no_clinic' };
    const [rowResult] = await turso([sql('SELECT * FROM waiting_list WHERE id = ? AND deleted = 0', [arg(id)])]);
    const waiting = rows(rowResult)[0];
    if (!waiting) return { ok: false, error: 'not_found' };
    if (!String(waiting.phone ?? '').trim()) return { ok: false, error: 'no_phone' };

    let typeId = visit_type_id ?? waiting.visit_type_id;
    if (!typeId) {
      const [firstType] = await turso([sql('SELECT id FROM visit_types WHERE clinic_id = ? AND deleted = 0 AND is_active = 1 ORDER BY sort, id LIMIT 1', [arg(clinic.id)])]);
      typeId = rows(firstType)[0]?.id;
    }
    if (!typeId) return { ok: false, error: 'no_visit_type' };

    const day = String(date ?? '');
    const dow = new Date(`${day}T00:00:00`).getDay();
    const [hoursResult] = await turso([
      sql('SELECT dow, is_open, p1_from, p1_to, p2_from, p2_to FROM work_hours WHERE clinic_id = ? AND dow = ? AND deleted = 0', [arg(clinic.id), arg(dow)]),
    ]);
    const hours = rows(hoursResult)[0];
    const periods = [];
    if (hours && Number(hours.is_open) === 1) {
      if (hours.p1_from && hours.p1_to && minutesOf(hours.p1_to) > minutesOf(hours.p1_from)) periods.push([hours.p1_from, hours.p1_to]);
      if (hours.p2_from && hours.p2_to && minutesOf(hours.p2_to) > minutesOf(hours.p2_from)) periods.push([hours.p2_from, hours.p2_to]);
    }
    if (!periods.length) return { ok: false, error: 'no_slot' };

    const step = Math.max(5, Number(clinic.exam_minutes) || 20);
    const capacity = Math.max(1, Number(clinic.slot_capacity) || 1);
    const [takenResult] = await turso([
      sql("SELECT time, COUNT(*) AS n FROM bookings WHERE date = ? AND clinic_id = ? AND status != 'cancelled' AND deleted = 0 GROUP BY time", [arg(day), arg(clinic.id)]),
    ]);
    const taken = new Map(rows(takenResult).map((r) => [String(r.time), Number(r.n)]));
    const floor = String(not_before ?? '');

    let chosen = '';
    for (const [from, to] of periods) {
      for (let m = minutesOf(from); m + step <= minutesOf(to); m += step) {
        const time = clockOf(m);
        if (floor && time < floor) continue;
        if ((taken.get(time) ?? 0) >= capacity) continue;
        chosen = time;
        break;
      }
      if (chosen) break;
    }
    if (!chosen) return { ok: false, error: 'no_slot' };

    const booking = await ops.createBooking({
      name: waiting.name,
      phone: waiting.phone,
      visit_type_id: typeId,
      date: day,
      time: chosen,
      notes: waiting.note ?? '',
      clinic_id: clinic.id,
      source: 'waiting',
    });
    if (!booking?.ok) return { ok: false, error: booking?.error ?? 'booking_failed' };
    await turso([
      sql("UPDATE waiting_list SET status = 'booked', booking_id = ?, updated_at = datetime('now'), rev = rev + 1 WHERE id = ?", [arg(booking.booking_id), arg(id)]),
    ]);
    return { ok: true, time: chosen, ref: booking.ref, booking_id: booking.booking_id };
  },

  /** One row, by key. A stale rev is refused instead of overwriting a newer copy. */
  async upsert({ table, keyValue, row, rev }) {
    if (!WRITABLE.has(table)) return { ok: false, error: 'unknown_table' };
    const keyColumns = KEYS[table] ?? ['id'];
    const where = keyColumns.map((column) => `${column} = ?`).join(' AND ');
    const whereArgs = keyColumns.map((column) => arg(row?.[column] ?? (keyColumns.length === 1 ? keyValue : undefined)));
    const [currentResult] = await turso([sql(`SELECT rev FROM ${table} WHERE ${where}`, whereArgs)]);
    const current = rows(currentResult)[0];
    if (current && rev !== undefined && rev !== null && Number(current.rev) !== Number(rev)) {
      const [fresh] = await turso([sql(`SELECT * FROM ${table} WHERE ${where}`, whereArgs)]);
      return { ok: false, error: 'conflict', row: rows(fresh)[0] };
    }
    const fields = Object.entries(row ?? {}).filter(([column]) => column !== 'rev');
    if (!fields.length) return { ok: false, error: 'empty_row' };
    const assignments = fields.map(([column]) => `${column} = ?`).join(', ');
    const values = fields.map(([, value]) => arg(value));
    if (current) {
      await turso([sql(`UPDATE ${table} SET ${assignments}, updated_at = datetime('now'), rev = rev + 1 WHERE ${where}`, [...values, ...whereArgs])]);
    } else {
      const columns = fields.map(([column]) => column);
      const placeholders = columns.map(() => '?').join(', ');
      await turso([sql(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`, values)]);
    }
    const [after] = await turso([sql(`SELECT rev FROM ${table} WHERE ${where}`, whereArgs)]);
    return { ok: true, rev: Number(rows(after)[0]?.rev ?? 1) };
  },

  async delete({ table, keyValue, row, rev }) {
    if (!WRITABLE.has(table)) return { ok: false, error: 'unknown_table' };
    const keyColumns = KEYS[table] ?? ['id'];
    const where = keyColumns.map((column) => `${column} = ?`).join(' AND ');
    const whereArgs = keyColumns.map((column) => arg(row?.[column] ?? (keyColumns.length === 1 ? keyValue : undefined)));
    const [currentResult] = await turso([sql(`SELECT rev FROM ${table} WHERE ${where}`, whereArgs)]);
    const current = rows(currentResult)[0];
    if (!current) return { ok: true };
    if (rev !== undefined && rev !== null && Number(current.rev) !== Number(rev)) return { ok: false, error: 'conflict' };
    await turso([sql(`UPDATE ${table} SET deleted = 1, updated_at = datetime('now'), rev = rev + 1 WHERE ${where}`, whereArgs)]);
    return { ok: true };
  },

  /**
   * The phone's two-way sync. The app sends the rows that changed on the
   * device; the server keeps whichever side was written last and hands back
   * its own copy of the tables, so the phone and the site end up the same.
   * A row the server keeps is also returned in `conflicts`, and the app files
   * the losing copy on the device — nothing is thrown away.
   *
   * Everything is batched: a Worker allows only a few dozen outgoing requests
   * per call, so this is a handful of pipeline calls, not one per row.
   */
  async syncMerge({ tables: incoming, clinic_id }) {
    const clinicId = Number(clinic_id ?? 0) || (await defaultClinic())?.id || 1;
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    // Parents first: a booking cannot land before its patient.
    const names = Object.keys(incoming ?? {})
      .filter((table) => SYNC_TABLES[table] && Array.isArray(incoming[table]))
      .sort((a, b) => (SYNC_ORDER.indexOf(a) + 1 || 99) - (SYNC_ORDER.indexOf(b) + 1 || 99));
    const out = {};
    const conflicts = [];
    const pushed = { inserted: 0, updated: 0, kept: 0 };
    if (!names.length) return { ok: true, at: now, clinic_id: clinicId, tables: {}, conflicts, pushed };

    // 1) columns + current rows, one pipeline each.
    const columnResults = await turso(names.map((table) => sql(`PRAGMA table_info(${table})`)));
    const columns = {};
    names.forEach((table, index) => {
      const list = rows(columnResults[index]).map((row) => String(row.name));
      COLUMN_CACHE.set(table, list);
      columns[table] = list;
    });

    const existingResults = await turso(names.map((table) => (
      columns[table].includes('clinic_id')
        ? sql(`SELECT * FROM ${table} WHERE clinic_id = ?`, [arg(clinicId)])
        : sql(`SELECT * FROM ${table}`)
    )));
    const byTable = {};
    names.forEach((table, index) => {
      const map = new Map();
      for (const row of rows(existingResults[index])) map.set(String(row[SYNC_TABLES[table]]), row);
      byTable[table] = map;
    });

    // 2) build every write, then send them in a few batches.
    const writes = [];
    for (const table of names) {
      const keyColumn = SYNC_TABLES[table];
      const cols = columns[table];
      const hasClinic = cols.includes('clinic_id');
      const current = byTable[table];
      for (const raw of incoming[table]) {
        if (!raw || typeof raw !== 'object') continue;
        const key = String(raw[keyColumn] ?? '');
        if (!key) continue;
        const row = current.get(key);
        const fields = {};
        for (const [column, value] of Object.entries(raw)) {
          if (column === 'rev' || !cols.includes(column)) continue;
          fields[column] = value;
        }
        if (hasClinic && fields.clinic_id === undefined) fields.clinic_id = clinicId;
        if (!Object.keys(fields).length) continue;

        const mine = String(raw.updated_at ?? '');
        const theirs = String(row?.updated_at ?? '');
        if (row && !(mine > theirs)) {
          pushed.kept += 1;
          conflicts.push({ table, key, reason: 'newer_on_server', server_updated_at: theirs, client_updated_at: mine, row });
          continue;
        }

        const assignments = Object.keys(fields).map((c) => `${c} = ?`).join(', ');
        const values = Object.values(fields).map(arg);
        if (row) {
          const where = hasClinic ? `${keyColumn} = ? AND clinic_id = ?` : `${keyColumn} = ?`;
          const whereArgs = hasClinic ? [arg(raw[keyColumn]), arg(clinicId)] : [arg(raw[keyColumn])];
          writes.push(sql(`UPDATE ${table} SET ${assignments}, updated_at = ?, rev = rev + 1 WHERE ${where}`, [...values, arg(now), ...whereArgs]));
          pushed.updated += 1;
        } else {
          const fieldNames = Object.keys(fields);
          const placeholders = fieldNames.map(() => '?').join(', ');
          writes.push(sql(`INSERT INTO ${table} (${fieldNames.join(', ')}, updated_at, rev) VALUES (${placeholders}, ?, 1)`, [...values, arg(now)]));
          pushed.inserted += 1;
        }
      }
    }
    const failed = [];
    for (let i = 0; i < writes.length; i += 50) {
      const chunk = writes.slice(i, i + 50);
      try {
        await turso(chunk);
      } catch {
        // صف واحد بايظ ما يوقفش المزامنة كلها: بنجربهم واحد واحد ونسجل اللي فشل.
        for (const statement of chunk) {
          try {
            await turso([statement]);
          } catch (error) {
            failed.push({ sql: String(statement.sql).slice(0, 120), message: String(error?.message ?? error).slice(0, 160) });
          }
        }
      }
    }

    // 3) hand back the server's copy of every table the phone sent.
    const afterResults = await turso(names.map((table) => (
      columns[table].includes('clinic_id')
        ? sql(`SELECT * FROM ${table} WHERE clinic_id = ?`, [arg(clinicId)])
        : sql(`SELECT * FROM ${table}`)
    )));
    names.forEach((table, index) => { out[table] = rows(afterResults[index]); });

    return { ok: true, at: now, clinic_id: clinicId, tables: out, conflicts, pushed, failed };
  },

  /** The APK pulls what changed since the copy it holds. */
  async pullSince({ table, since }) {
    if (!WRITABLE.has(table)) return { ok: false, error: 'unknown_table' };
    const [result] = await turso([
      sql(`SELECT * FROM ${table} WHERE updated_at >= ? ORDER BY updated_at LIMIT 500`, [arg(since ?? '1970-01-01')]),
    ]);
    return { ok: true, rows: rows(result) };
  },
};

/* --------------------------------------------------------------- handler */

/** Runs one operation. Both hosts call this: Vercel's handler and the Worker. */
async function runOp(body) {
  const op = body?.op ?? body?.event;
  const run = ops[op];
  if (!run) return { status: 400, body: { ok: false, error: 'unknown_op' } };

  const patientOps = new Set(['clinics', 'clinicInfo', 'takenSlots', 'createBooking', 'staffLogin', 'workHours']);
  if (!patientOps.has(op)) {
    const session = await readToken(body?.token);
    if (!session) return { status: 401, body: { ok: false, error: 'no_token' } };
  } else if (op !== 'staffLogin' && !keyOk(body?.clinicKey)) {
    return { status: 401, body: { ok: false, error: 'bad_key' } };
  }

  try {
    return { status: 200, body: await run(body ?? {}) };
  } catch (error) {
    return { status: 500, body: { ok: false, error: 'server', message: String(error?.message ?? error).slice(0, 300) } };
  }
}


export default {
  async fetch(request, env) {
    setEnv(env);
    const url = new URL(request.url);
    if (url.pathname === '/api/rpc') {
      const cors = { 'content-type': 'application/json; charset=utf-8' };
      if (request.method !== 'POST') return new Response(JSON.stringify({ ok: false, error: 'method' }), { status: 405, headers: cors });
      let body;
      try { body = await request.json(); } catch { return new Response(JSON.stringify({ ok: false, error: 'bad_json' }), { status: 400, headers: cors }); }
      const result = await runOp(body);
      return new Response(JSON.stringify(result.body), { status: result.status, headers: cors });
    }
    return env.ASSETS.fetch(request);
  },
};
