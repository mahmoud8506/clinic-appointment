import type { SqlDriver } from './driver';
import { hashPassword } from './repo';
import { addDays, isoOf, parseISO, stamp, todayISO } from '../lib/format';

/** Starter rows for a brand new install: nothing clinic-specific, all editable in Settings. */
export async function seedDefaults(db: SqlDriver): Promise<void> {
  await db.run(`INSERT INTO clinic (id, name, doctor_name, doctor_title, specialty, phone, address, exam_minutes, slot_capacity, whatsapp_template, whatsapp_reminder)
    VALUES (1, '', '', 'د.', '' , '', '', 20, 1, 'أهلاً {الاسم}، تم تأكيد حجزك يوم {اليوم} الساعة {الوقت}. رقم الحجز {الرقم}.', 'تذكير بموعدك {اليوم} الساعة {الوقت}. رقم الحجز {الرقم}.')`);
  const week: Array<[number, number, string | null, string | null, string | null, string | null]> = [
    [0, 1, '10:00', '14:00', '17:00', '21:00'],
    [1, 1, '10:00', '14:00', '17:00', '21:00'],
    [2, 1, '10:00', '14:00', '17:00', '21:00'],
    [3, 1, '10:00', '14:00', '17:00', '21:00'],
    [4, 1, '10:00', '14:00', '17:00', '21:00'],
    [5, 0, null, null, null, null],
    [6, 1, '10:00', '14:00', '17:00', '21:00'],
  ];
  for (const [dow, open, p1f, p1t, p2f, p2t] of week) {
    await db.run('INSERT INTO work_hours (dow, is_open, p1_from, p1_to, p2_from, p2_to) VALUES (?, ?, ?, ?, ?, ?)',
      [dow, open, p1f, p1t, p2f, p2t]);
  }
  // No starter visit types: the first-run setup asks the clinic to add its own,
  // so the booking page never shows types nobody configured.
}

/**
 * Demo content for trying the app out. Every name, phone number and password is
 * invented — the public repo carries no real patient data.
 */
export async function seedDemoData(db: SqlDriver): Promise<void> {
  for (const table of ['payments', 'visit_items', 'booking_items', 'visits', 'bookings', 'users', 'patients', 'visit_types', 'visit_type_services', 'services', 'doctors', 'notifications', 'audit_log', 'page_permissions', 'work_hours', 'clinic']) {
    await db.run(`DELETE FROM ${table}`);
  }
  await db.run('DELETE FROM sqlite_sequence');
  const today = todayISO();
  const now = stamp();

  await db.run(`INSERT INTO clinic (id, name, doctor_name, doctor_title, specialty, phone, address, exam_minutes, slot_capacity, whatsapp_template, whatsapp_reminder)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    'عيادة د. محمد عبد الحافظ',
    'محمد عبد الحافظ',
    'د.',
    'نساء وتوليد · حجز وإدارة المواعيد',
    '0100 555 1234',
    'شارع الجمهورية، المنصورة',
    20,
    1,
    'أهلاً {الاسم}، تم تأكيد حجزك في عيادة د. محمد عبد الحافظ يوم {اليوم} الساعة {الوقت}. رقم الحجز {الرقم}. امسحي الكارت عند الاستقبال.',
    'تذكير بموعدك بكرة {اليوم} الساعة {الوقت} في عيادة د. محمد عبد الحافظ. رقم الحجز {الرقم}. لو مش هتقدري تيجي كلمينا.',
  ]);

  // 0 = الأحد … 6 = السبت
  const week: Array<[number, number, string | null, string | null, string | null, string | null]> = [
    [0, 1, '10:00', '14:00', '17:00', '21:00'],
    [1, 1, '11:30', '14:30', null, null],
    [2, 1, '10:00', '14:00', '17:00', '21:00'],
    [3, 1, '10:00', '14:00', '17:00', '21:00'],
    [4, 1, '10:00', '14:00', '17:00', '21:00'],
    [5, 0, null, null, null, null],
    [6, 1, '10:00', '14:00', '17:00', '21:00'],
  ];
  for (const [dow, open, p1f, p1t, p2f, p2t] of week) {
    await db.run('INSERT INTO work_hours (dow, is_open, p1_from, p1_to, p2_from, p2_to) VALUES (?, ?, ?, ?, ?, ?)',
      [dow, open, p1f, p1t, p2f, p2t]);
  }

  await db.run('INSERT INTO doctors (name, title, specialty, phone) VALUES (?, ?, ?, ?)',
    ['محمد عبد الحافظ', 'د.', 'نساء وتوليد', '0100 555 1234']);

  const visitTypes: Array<[string, number, number | null]> = [
    ['كشف نساء وتوليد', 20, 300],
    ['متابعة حمل', 15, 200],
    ['سونار رباعي الأبعاد', 30, 500],
    ['كشف طارئ', 15, null],
    ['تركيب لوب', 20, 400],
    ['متابعة بعد الولادة', 15, 200],
  ];
  for (let i = 0; i < visitTypes.length; i += 1) {
    const [name, minutes, price] = visitTypes[i];
    await db.run('INSERT INTO visit_types (name, minutes, price, sort) VALUES (?, ?, ?, ?)', [name, minutes, price, i]);
  }

  const patients: Array<[string, string, string, number, string]> = [
    ['9918', 'ندى محمود إبراهيم', '01001234567', 1994, 'متابعة حمل — الأسبوع ٢٤'],
    ['9919', 'هبة سامي عبد الله', '01112345678', 1990, ''],
    ['9920', 'منى عبد الرحمن حسن', '01223456789', 1988, 'سونار رباعي الأبعاد'],
    ['9921', 'سارة فؤاد محمود', '01098765432', 1996, ''],
    ['9922', 'نورهان مصطفى كامل', '01145678901', 1999, ''],
    ['9923', 'إيمان طارق سعيد', '01234567890', 1992, 'متابعة حمل'],
    ['9924', 'أميرة حسن علي', '01278901234', 2001, 'تركيب لوب'],
    ['9925', 'فاطمة السيد عبد العال', '01011122233', 1993, 'متابعة بعد الولادة'],
  ];
  for (const [fileNo, name, phone, birthYear, notes] of patients) {
    await db.run('INSERT INTO patients (file_no, name, phone, birth_year, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [fileNo, name, phone, birthYear, notes, now]);
  }

  // Accounts
  await db.run('INSERT INTO users (role, username, password, pass_hash, name, patient_id) VALUES (?, ?, ?, ?, ?, NULL)',
    ['doctor', 'mohamed', 'clinic123', hashPassword('clinic123'), 'د. محمد عبد الحافظ']);
  await db.run('INSERT INTO users (role, username, password, pass_hash, name, patient_id, last_login) VALUES (?, ?, ?, ?, ?, NULL, ?)',
    ['secretary', 'maryam', 'clinic123', hashPassword('clinic123'), 'مريم أحمد', addDays(today, -1) + 'T19:40:00']);
  await db.run('INSERT INTO users (role, username, password, pass_hash, name, patient_id) VALUES (?, ?, ?, ?, ?, ?)',
    ['patient', '01001234567', '4821', hashPassword('4821'), 'ندى محمود إبراهيم', 1]);
  await db.run('INSERT INTO users (role, username, password, pass_hash, name, patient_id) VALUES (?, ?, ?, ?, ?, ?)',
    ['patient', '01098765432', '7315', hashPassword('7315'), 'سارة فؤاد محمود', 4]);

  // Today's agenda
  const todayBookings: Array<[number, number, string, string, string, number | null]> = [
    [2, 1, '11:00', 'booked', '', null],
    [3, 3, '11:30', 'arrived', 'سونار رباعي الأبعاد', 2],
    [4, 1, '12:00', 'pending', '', null],
    [5, 1, '12:30', 'in_room', '', 3],
    [6, 2, '12:30', 'done', '', null],
    [1, 2, '13:30', 'arrived', 'متابعة حمل — الأسبوع ٢٤', 1],
    [7, 5, '14:00', 'cancelled', 'A-26-1', null],
    [8, 6, '14:30', 'booked', 'A-26-2', null],
  ];
  // نفس شكل رقم الحجز اللي في التطبيق: حرف لكل ساعتين + يوم الشهر + رقم داخل البلوك
  const demoRef = (time: string, dayIso: string, n: number) => {
    const letter = String.fromCharCode(65 + Math.floor(Math.max(0, Number(time.slice(0, 2)) - 10) / 2));
    return `${letter}-${Number(dayIso.slice(8, 10))}-${n}`;
  };
  let refCounter = 1;
  for (const [patientId, typeId, time, status, notes, queueNo] of todayBookings) {
    const priceRows = await db.query<{ price: number | null }>('SELECT price FROM visit_types WHERE id = ?', [typeId]);
    await db.run(`INSERT INTO bookings (ref, patient_id, visit_type_id, doctor_id, date, time, status, queue_no, notes, price, source, created_at)
      VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 'staff', ?)`,
      [demoRef(time, today, refCounter), patientId, typeId, today, time, status, queueNo, notes, priceRows[0]?.price ?? null, now]);
    refCounter += 1;
  }

  // A few upcoming bookings for other days
  for (let i = 1; i <= 4; i += 1) {
    const date = addDays(today, i);
    await db.run(`INSERT INTO bookings (ref, patient_id, visit_type_id, doctor_id, date, time, status, notes, price, source, created_at)
      VALUES (?, ?, ?, 1, ?, ?, 'booked', '', (SELECT price FROM visit_types WHERE id = ?), 'patient', ?)`,
      [demoRef('10:00', date, i), ((i * 2) % 8) + 1, ((i % 3) + 1), date, '10:00', ((i % 3) + 1), now]);
    refCounter += 1;
  }

  // Visit history (feeds the patient files and the revenue report)
  const historyPattern = [
    [1, 5, 6], [1, 12, 3], [1, 26, 2], [1, 40, 2], [1, 55, 2], [1, 70, 1],
    [2, 8, 1], [2, 22, 4], [3, 3, 3], [3, 18, 3], [3, 33, 2], [3, 48, 3],
    [4, 10, 1], [5, 6, 1], [5, 20, 5], [5, 35, 1], [6, 15, 2], [6, 29, 2],
    [7, 2, 5], [7, 25, 1], [8, 4, 6], [8, 21, 6], [1, 88, 1], [3, 62, 2],
    [4, 44, 1], [5, 50, 1], [2, 36, 1], [6, 60, 1], [7, 40, 1], [8, 33, 1],
    [1, 100, 2], [2, 52, 1], [3, 75, 3], [4, 66, 1], [5, 80, 2],
  ];
  for (const [patientId, daysAgo, typeId] of historyPattern) {
    const date = addDays(today, -daysAgo);
    const priceRows = await db.query<{ price: number | null }>('SELECT price FROM visit_types WHERE id = ?', [typeId]);
    const price = priceRows[0]?.price ?? null;
    await db.run('INSERT INTO visits (patient_id, booking_id, visit_type_id, date, price, status) VALUES (?, NULL, ?, ?, ?, ?)',
      [patientId, typeId, date, price, 'done']);
    if (price) {
      const visitRows = await db.query<{ id: number }>('SELECT last_insert_rowid() AS id');
      await db.run('INSERT INTO payments (visit_id, amount, method, date) VALUES (?, ?, ?, ?)',
        [Number(visitRows[0].id), price, 'cash', date]);
    }
  }

  // Three visits already completed today (feeds today's revenue card)
  const todayVisits: Array<[number, number]> = [[2, 1], [3, 3], [4, 5]];
  for (const [patientId, typeId] of todayVisits) {
    const priceRows = await db.query<{ price: number | null }>('SELECT price FROM visit_types WHERE id = ?', [typeId]);
    const price = priceRows[0]?.price ?? null;
    await db.run('INSERT INTO visits (patient_id, booking_id, visit_type_id, date, price, status) VALUES (?, NULL, ?, ?, ?, ?)',
      [patientId, typeId, today, price, 'done']);
    if (price) {
      const visitRows = await db.query<{ id: number }>('SELECT last_insert_rowid() AS id');
      await db.run('INSERT INTO payments (visit_id, amount, method, date) VALUES (?, ?, ?, ?)',
        [Number(visitRows[0].id), price, 'cash', today]);
    }
  }

  // Bell
  await db.run('INSERT INTO notifications (at, kind, title, body) VALUES (?, ?, ?, ?)',
    [now, 'booking', 'حجز جديد: أميرة حسن علي', 'تركيب لوب · ٢:٠٠ م · من الاستقبال']);
  await db.run('INSERT INTO notifications (at, kind, title, body) VALUES (?, ?, ?, ?)',
    [now, 'arrival', 'وصلت نورهان مصطفى كامل', 'دور ٣ · كشف نساء وتوليد']);
  await db.run('INSERT INTO notifications (at, kind, title, body) VALUES (?, ?, ?, ?)',
    [now, 'account', 'تم إنشاء حساب مريضة', 'ندى محمود إبراهيم · أُرسلت البيانات على واتساب']);

  await db.run('INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)',
    [now, 'system', 'تهيئة قاعدة البيانات', 'clinic', '1', 'بيانات تجريبية']);
  await db.run('INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)',
    [now, 'د. محمد عبد الحافظ', 'تأكيد حجز', 'booking', '1', 'هبة سامي عبد الله']);
}
