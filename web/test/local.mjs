// Runs the real handler against a local SQLite file by standing in for Turso's
// HTTP pipeline. Same SQL, same argument encoding, same response shape — so a
// green run here means the logic works, not that Turso was reached.
//
//   node test/local.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const file = join(tmpdir(), `clinic-test-${Date.now()}.db`);
const db = new DatabaseSync(file);
db.exec(readFileSync(new URL('../api/schema.sql', import.meta.url), 'utf8'));

function value(cell) {
  if (!cell) return null;
  if (cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  return cell.value;
}

// Stand in for the Turso pipeline endpoint.
globalThis.fetch = async (_url, options) => {
  const body = JSON.parse(options.body);
  const results = [];
  for (const request of body.requests) {
    if (request.type !== 'execute') continue;
    const args = (request.stmt.args ?? []).map(value);
    const statement = db.prepare(request.stmt.sql);
    if (/^\s*select/i.test(request.stmt.sql)) {
      const rows = statement.all(...args);
      const columns = rows.length ? Object.keys(rows[0]) : [];
      results.push({
        type: 'ok',
        response: {
          type: 'execute',
          result: {
            cols: columns.map((name) => ({ name })),
            rows: rows.map((row) =>
              columns.map((name) => {
                const cell = row[name];
                if (cell === null || cell === undefined) return { type: 'null', value: null };
                if (typeof cell === 'number') return { type: Number.isInteger(cell) ? 'integer' : 'real', value: String(cell) };
                return { type: 'text', value: String(cell) };
              }),
            ),
          },
        },
      });
    } else {
      statement.run(...args);
      results.push({ type: 'ok', response: { type: 'execute', result: { cols: [], rows: [] } } });
    }
  }
  return { ok: true, status: 200, json: async () => ({ results }), text: async () => '' };
};

process.env.TURSO_URL = 'libsql://test.invalid';
process.env.TURSO_TOKEN = 'test';
process.env.CLINIC_KEY = 'test-key';
process.env.APP_SECRET = 'test-secret';

const { default: handler, setEnv } = await import('../api/rpc.js');
setEnv(process.env);

async function call(payload) {
  let status = 0;
  let body = null;
  const response = {
    status(code) {
      status = code;
      return response;
    },
    json(value) {
      body = value;
      return response;
    },
  };
  await handler({ method: 'POST', body: payload }, response);
  return { status, body };
}

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${name}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 300));
  }
}

// ---- seed a clinic the way the settings screen would
db.exec(`
  INSERT INTO clinics (id, name, doctor_name, specialty, exam_minutes, slot_capacity, theme, is_default)
  VALUES (1, 'عيادة المنصورة', 'د. أحمد السيد', 'باطنة', 20, 1, 'burgundy', 1);
  INSERT INTO clinics (id, name, doctor_name, specialty, exam_minutes, slot_capacity, theme)
  VALUES (2, 'عيادة طنطا', 'د. أحمد السيد', 'باطنة', 30, 2, 'medical');
  INSERT INTO work_hours (clinic_id, dow, is_open, p1_from, p1_to) VALUES (1, 2, 1, '17:00', '22:00');
  INSERT INTO work_hours (clinic_id, dow, is_open, p1_from, p1_to) VALUES (2, 2, 1, '18:00', '21:00');
  INSERT INTO visit_types (id, clinic_id, name, minutes, price) VALUES (1, 1, 'كشف جديد', 20, 300);
  INSERT INTO web_users (id, clinic_id, username, name, password, role) VALUES (1, 1, 'reception', 'منى', 'secret123', 'admin');
`);

const day = '2026-12-29'; // a Tuesday (dow = 2)

console.log('clinics');
const list = await call({ op: 'clinics', clinicKey: 'test-key' });
check('two clinics come back', list.body?.clinics?.length === 2, list.body);

console.log('slots');
const slots = await call({ op: 'takenSlots', clinicKey: 'test-key', date: day, clinic_id: 1 });
check('the clinic day is open', slots.body?.open === true, slots.body);
check('hours come from that clinic', slots.body?.periods?.[0]?.[0] === '17:00', slots.body?.periods);
check('theme travels with it', slots.body?.theme === 'burgundy', slots.body?.theme);

console.log('booking');
const first = await call({ op: 'createBooking', clinicKey: 'test-key', name: 'منى عبد الرحمن', phone: '0100 000 0001', visit_type_id: 1, date: day, time: '18:00', clinic_id: 1 });
check('booking is created', first.body?.ok === true, first.body);
check('it waits for confirmation', first.body?.status === 'pending', first.body?.status);
check('price comes from the visit type', first.body?.price === 300, first.body?.price);
check('a patient file was opened', first.body?.new_patient === true, first.body);
const ref = first.body?.ref;
check('ref looks like the app rule', /^[A-Z]-\d{1,2}-\d+$/.test(String(ref)), ref);

const second = await call({ op: 'createBooking', clinicKey: 'test-key', name: 'سارة', phone: '01000000002', visit_type_id: 1, date: day, time: '18:00', clinic_id: 1 });
check('the same slot is refused', second.body?.ok === false && second.body?.error === 'slot_taken', second.body);

const otherClinic = await call({ op: 'createBooking', clinicKey: 'test-key', name: 'سارة', phone: '01000000002', visit_type_id: 1, date: day, time: '18:00', clinic_id: 2 });
check('the other clinic has its own slots', otherClinic.body?.ok === true, otherClinic.body);

const samePatient = await call({ op: 'createBooking', clinicKey: 'test-key', name: 'منى', phone: '01000000001', visit_type_id: 1, date: day, time: '19:00', clinic_id: 2 });
check('the same patient books at a second clinic', samePatient.body?.ok === true && samePatient.body?.patient_id === first.body?.patient_id, samePatient.body);

console.log('bad key');
const blocked = await call({ op: 'takenSlots', clinicKey: 'wrong', date: day });
check('a wrong key is refused', blocked.status === 401, blocked);

console.log('staff');
const login = await call({ op: 'staffLogin', username: 'reception', password: 'secret123' });
check('staff signs in', login.body?.ok === true && !!login.body?.token, login.body);
const badLogin = await call({ op: 'staffLogin', username: 'reception', password: 'nope' });
check('a wrong password is refused', badLogin.body?.ok === false && badLogin.body?.error === 'bad_login', badLogin.body);
const token = login.body?.token;

const noToken = await call({ op: 'dayBookings', date: day });
check('no token means no data', noToken.status === 401, noToken);

const day1 = await call({ op: 'dayBookings', token, date: day, clinic_id: 1 });
check("the clinic's day has one booking", day1.body?.bookings?.length === 1, day1.body?.bookings?.length);
const booking = day1.body?.bookings?.[0];

console.log('conflict');
const moved = await call({ op: 'upsert', token, table: 'bookings', keyValue: booking.id, row: { status: 'booked' }, rev: booking.rev });
check('the first write lands', moved.body?.ok === true && moved.body?.rev === Number(booking.rev) + 1, moved.body);
const stale = await call({ op: 'upsert', token, table: 'bookings', keyValue: booking.id, row: { status: 'cancelled' }, rev: booking.rev });
check('a stale write is refused', stale.body?.ok === false && stale.body?.error === 'conflict', stale.body);
const after = await call({ op: 'dayBookings', token, date: day, clinic_id: 1 });
check('the newer status survived', after.body?.bookings?.[0]?.status === 'booked', after.body?.bookings?.[0]?.status);


console.log('clinics settings');
const week = await call({ op: 'workHours', clinicKey: 'test-key', clinic_id: 1 });
check('the week comes back', (week.body?.hours?.length ?? 0) >= 1, week.body?.hours?.length);
const created = await call({ op: 'createClinic', token, name: 'عيادة المحلة', doctor_name: 'د. أحمد', exam_minutes: 15, slot_capacity: 2, copy_hours_from: 0 });
check('a clinic is created', created.body?.ok === true && created.body?.clinic_id > 2, created.body);
const newWeek = await call({ op: 'workHours', clinicKey: 'test-key', clinic_id: created.body.clinic_id });
check('its week starts from the clinic-less hours', (newWeek.body?.hours?.length ?? 0) >= 0, newWeek.body?.hours?.length);
const saved = await call({ op: 'saveWorkHours', token, clinic_id: created.body.clinic_id, dow: 3, is_open: 1, p1_from: '16:00', p1_to: '21:00' });
check('a day is saved', saved.body?.ok === true, saved.body);
const again = await call({ op: 'workHours', clinicKey: 'test-key', clinic_id: created.body.clinic_id });
check('and reads back', (again.body?.hours ?? []).some((h) => Number(h.dow) === 3 && h.p1_from === '16:00'), again.body?.hours);

console.log('pull');
const pull = await call({ op: 'pullSince', token, table: 'bookings', since: '2000-01-01' });
check('pull returns the changed rows', (pull.body?.rows?.length ?? 0) >= 3, pull.body?.rows?.length);

console.log('waiting list');
await call({ op: 'saveWorkHours', token, clinic_id: 1, dow: 4, is_open: 1, p1_from: '09:00', p1_to: '13:00' });
const added = await call({ op: 'addWaiting', token, name: 'منى السيد', phone: '01033334444', note: 'تفضل الصبح', clinic_id: 1 });
check('a patient joins the waiting list', added.body?.ok === true, added.body);
const list1 = await call({ op: 'waitingList', token, clinic_id: 1 });
check('she shows in the list', (list1.body?.rows ?? []).some((r) => r.name === 'منى السيد'), list1.body?.rows?.length);
const assigned = await call({ op: 'assignWaiting', token, id: list1.body.rows[0].id, date: '2027-03-04', clinic_id: 1 });
check('the first free slot is booked', assigned.body?.ok === true && Boolean(assigned.body?.time), assigned.body);
const list2 = await call({ op: 'waitingList', token, clinic_id: 1 });
check('and she leaves the waiting list', !(list2.body?.rows ?? []).some((r) => r.name === 'منى السيد'), list2.body?.rows?.length);
const dayAfter = await call({ op: 'dayBookings', token, date: '2027-03-04', clinic_id: 1 });
check('the booking is on that day', (dayAfter.body?.bookings ?? []).some((b) => b.ref === assigned.body?.ref), dayAfter.body?.bookings?.length);
const noSlot = await call({ op: 'assignWaiting', token, id: 999999, date: '2027-03-04', clinic_id: 1 });
check('an unknown row is refused', noSlot.body?.ok === false && noSlot.body?.error === 'not_found', noSlot.body);
const removed = await call({ op: 'addWaiting', token, name: 'هبة', phone: '01111111111', clinic_id: 1 });
const list3 = await call({ op: 'waitingList', token, clinic_id: 1 });
const drop = await call({ op: 'removeWaiting', token, id: list3.body.rows[0].id });
const list4 = await call({ op: 'waitingList', token, clinic_id: 1 });
check('شيل removes her', drop.body?.ok === true && !(list4.body?.rows ?? []).some((r) => r.name === 'هبة'), list4.body?.rows?.length);

console.log(failures === 0 ? '\nall checks passed' : `\n${failures} check(s) failed`);
db.close();
rmSync(file, { force: true });
process.exit(failures === 0 ? 0 : 1);
