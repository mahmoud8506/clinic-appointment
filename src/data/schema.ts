/**
 * Schema + migrations.
 *
 * The whole data layer is plain SQL over a single SQLite file, wrapped in a
 * Room-shaped API (entities, DAOs, a versioned database, migrations). The same
 * schema and the same DAO code run in the browser (sql.js) and in the Android
 * build (the WebView's SQLite engine), and the driver interface in driver.ts is
 * the only place a remote database is wired in later — Turso speaks the same
 * SQLite dialect, so moving there means adding a driver, not rewriting queries.
 */
export const SCHEMA_VERSION = 16;

export const MIGRATIONS: Record<number, string[]> = {
  1: [
    `CREATE TABLE clinic (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       name TEXT NOT NULL,
       doctor_name TEXT NOT NULL DEFAULT '',
       logo TEXT,
       doctor_title TEXT NOT NULL,
       specialty TEXT NOT NULL,
       phone TEXT NOT NULL,
       address TEXT NOT NULL,
       exam_minutes INTEGER NOT NULL DEFAULT 20,
       slot_capacity INTEGER NOT NULL DEFAULT 1,
       whatsapp_template TEXT NOT NULL DEFAULT ''
     )`,
    `CREATE TABLE work_hours (
       dow INTEGER PRIMARY KEY,             -- 0 = Sunday … 6 = Saturday
       is_open INTEGER NOT NULL DEFAULT 1,
       p1_from TEXT, p1_to TEXT,
       p2_from TEXT, p2_to TEXT
     )`,
    `CREATE TABLE doctors (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       title TEXT NOT NULL DEFAULT '',
       specialty TEXT NOT NULL DEFAULT '',
       phone TEXT NOT NULL DEFAULT '',
       is_active INTEGER NOT NULL DEFAULT 1
     )`,
    `CREATE TABLE visit_types (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       minutes INTEGER NOT NULL DEFAULT 20,
       price INTEGER,                        -- NULL = بدون سعر
       sort INTEGER NOT NULL DEFAULT 0,
       is_active INTEGER NOT NULL DEFAULT 1
     )`,
    `CREATE TABLE patients (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       file_no TEXT NOT NULL UNIQUE,
       name TEXT NOT NULL,
       phone TEXT NOT NULL UNIQUE,
       birth_year INTEGER,
       notes TEXT NOT NULL DEFAULT '',
       is_active INTEGER NOT NULL DEFAULT 1,
       created_at TEXT NOT NULL
     )`,
    `CREATE TABLE users (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       role TEXT NOT NULL,                   -- doctor | secretary | patient
       username TEXT NOT NULL UNIQUE,
       password TEXT NOT NULL,               -- clinic-issued, shown to staff so it can be resent
       pass_hash TEXT NOT NULL,
       name TEXT NOT NULL,
       patient_id INTEGER REFERENCES patients(id) ON DELETE CASCADE,
       is_active INTEGER NOT NULL DEFAULT 1,
       last_login TEXT
     )`,
    `CREATE TABLE bookings (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       ref TEXT NOT NULL UNIQUE,             -- OBG-1234
       patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
       visit_type_id INTEGER NOT NULL REFERENCES visit_types(id),
       doctor_id INTEGER REFERENCES doctors(id),
       date TEXT NOT NULL,                   -- YYYY-MM-DD
       time TEXT NOT NULL,                   -- HH:MM
       status TEXT NOT NULL,                 -- booked | arrived | in_room | done | cancelled (الحالات في الكود)
       queue_no INTEGER,                     -- sequential by arrival, per day
       notes TEXT NOT NULL DEFAULT '',
       price INTEGER,
       source TEXT NOT NULL DEFAULT 'staff', -- staff | patient | secretary
       created_at TEXT NOT NULL
     )`,
    `CREATE TABLE visits (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
       booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
       visit_type_id INTEGER NOT NULL REFERENCES visit_types(id),
       date TEXT NOT NULL,
       price INTEGER,
       status TEXT NOT NULL DEFAULT 'done',
       notes TEXT NOT NULL DEFAULT ''
     )`,
    `CREATE TABLE payments (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       visit_id INTEGER REFERENCES visits(id) ON DELETE CASCADE,
       amount INTEGER NOT NULL,
       method TEXT NOT NULL DEFAULT 'cash',
       date TEXT NOT NULL
     )`,
    `CREATE TABLE audit_log (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       at TEXT NOT NULL,
       actor TEXT NOT NULL,
       action TEXT NOT NULL,
       entity TEXT NOT NULL,
       entity_id TEXT NOT NULL,
       detail TEXT NOT NULL DEFAULT ''
     )`,
    `CREATE TABLE notifications (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       at TEXT NOT NULL,
       kind TEXT NOT NULL,
       title TEXT NOT NULL,
       body TEXT NOT NULL DEFAULT '',
       is_read INTEGER NOT NULL DEFAULT 0
     )`,
    `CREATE TABLE counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL)`,
    `CREATE INDEX idx_bookings_date ON bookings(date)`,
    `CREATE INDEX idx_bookings_patient ON bookings(patient_id)`,
    `CREATE INDEX idx_visits_patient ON visits(patient_id)`,
    `CREATE INDEX idx_visits_date ON visits(date)`,
  ],
  /**
   * 2 — extra line items (بنود) on a visit, and the page permissions table.
   * The booking keeps the base price of its visit type in bookings.price; the
   * بنود live beside it so the invoice can show why the total changed.
   */
  4: [
    `ALTER TABLE users ADD COLUMN password_enc TEXT`,
  ],
  /** ترتيب قائمة الانتظار بقى بيتسحب بالإيد، فهو محفوظ في عمود لوحده. */
  /** مواعيد الطبيب الشخصية: جدول لوحده، بعيد خالص عن حجوزات العيادة. */
  /** رسالة تذكير مستقلة + موقع العيادة (إحداثيات اختيارية لكود الباب). */
  /** لينك كود الباب: الطبيب يقدر يغيّره، والـQR بيتولد منه. */
  8: [
    `ALTER TABLE clinic ADD COLUMN door_link TEXT NOT NULL DEFAULT ''`,
  ],
  /**
   * 12 — الدفعات بقت بتتسجل على الحجز كمان، مش على الزيارة بس، عشان الاستقبال
   * يقدر يسجل «دفعت كذا» وقت الحجز ويعرف الباقي قبل ما الزيارة تخلص.
   */
  12: [
    `ALTER TABLE payments ADD COLUMN booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL`,
    `CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id)`,
    `CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(date)`,
  ],
  /**
   * 13 — أفراد العيلة: المريضة تضيف ابنها أو بنتها على ملفها، وتحجز باسمهم،
   * والحجز بيفضل على ملفها مع اسم اللي الزيارة له.
   */
  /**
   * 14 — الشيت: طابور الكتابة، وتقفيل اليوم كصف محفوظ، ورابط الـ Web App.
   */
  14: [
    `ALTER TABLE clinic ADD COLUMN sheet_url TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE clinic ADD COLUMN sheet_last_at TEXT`,
    `CREATE TABLE sync_outbox (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       at TEXT NOT NULL,
       table_name TEXT NOT NULL,
       key_name TEXT NOT NULL,
       key_value TEXT NOT NULL,
       payload TEXT NOT NULL DEFAULT '{}',
       deleted INTEGER NOT NULL DEFAULT 0,
       tries INTEGER NOT NULL DEFAULT 0,
       last_error TEXT NOT NULL DEFAULT '',
       sent_at TEXT
     )`,
    `CREATE INDEX IF NOT EXISTS idx_outbox_pending ON sync_outbox(sent_at)`,
    `CREATE TABLE day_closes (
       date TEXT PRIMARY KEY,
       attended INTEGER NOT NULL DEFAULT 0,
       absent INTEGER NOT NULL DEFAULT 0,
       cancelled INTEGER NOT NULL DEFAULT 0,
       bookings_total INTEGER NOT NULL DEFAULT 0,
       visits_done INTEGER NOT NULL DEFAULT 0,
       collected INTEGER NOT NULL DEFAULT 0,
       billed INTEGER NOT NULL DEFAULT 0,
       remaining INTEGER NOT NULL DEFAULT 0,
       closed_at TEXT NOT NULL
     )`,
  ],
  13: [
    `CREATE TABLE family_members (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
       name TEXT NOT NULL,
       relation TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL
     )`,
    `CREATE INDEX IF NOT EXISTS idx_family_patient ON family_members(patient_id)`,
    `ALTER TABLE bookings ADD COLUMN for_name TEXT NOT NULL DEFAULT ''`,
  ],
  /** رسايل الواتساب الافتراضية الجديدة — بتتحول مرة واحدة لو النص لسه على الرموز القديمة. */
  11: [
    `UPDATE clinic SET whatsapp_template = 'أهلاً {اسم المريضة} 🌸
تم تأكيد حجزك في {اسم العيادة} ✅
📅 {التاريخ}
🕐 {الميعاد}
🩺 {نوع الزيارة}
🔖 رقم الحجز: {رقم الحجز}
يرجى الحضور قبل الموعد بربع ساعة ⏰
لو حصل ظرف كلمينا: {تليفون العيادة}
— {اسم الطبيب}'
     WHERE whatsapp_template = '' OR (whatsapp_template LIKE '%{الاسم}%' AND whatsapp_template NOT LIKE '%{اسم المريضة}%')`,
    `UPDATE clinic SET whatsapp_reminder = 'تذكير بموعدك بكرة 🌸
{اسم المريضة}، موعدك في {اسم العيادة}
📅 {التاريخ} — 🕐 {الميعاد}
🔖 {رقم الحجز}
مستنيينك ⏰'
     WHERE whatsapp_reminder = '' OR (whatsapp_reminder LIKE '%{الاسم}%' AND whatsapp_reminder NOT LIKE '%{اسم المريضة}%')`,
  ],
  /** التخصص في شاشة الدخول: سطر واحد أو سطرين — الدكتور هو اللي بيقرر. */
  10: [
    `ALTER TABLE clinic ADD COLUMN specialty_lines INTEGER NOT NULL DEFAULT 1`,
  ],
  /** تنبيهات المريضة: تأكيد العيادة للحجز وتذكير قبل الموعد بساعتين. */
  9: [
    `CREATE TABLE patient_notifications (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       patient_id INTEGER NOT NULL,
       booking_id INTEGER NOT NULL,
       kind TEXT NOT NULL,
       at TEXT NOT NULL,
       title TEXT NOT NULL,
       body TEXT NOT NULL DEFAULT '',
       is_read INTEGER NOT NULL DEFAULT 0
     )`,
    `CREATE INDEX idx_patient_notifications ON patient_notifications (patient_id, id)`,
  ],
  7: [
    `ALTER TABLE clinic ADD COLUMN whatsapp_reminder TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE clinic ADD COLUMN lat REAL`,
    `ALTER TABLE clinic ADD COLUMN lng REAL`,
  ],
  6: [
    `CREATE TABLE personal_events (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       title TEXT NOT NULL,
       date TEXT NOT NULL,
       time TEXT NOT NULL,
       note TEXT NOT NULL DEFAULT '',
       created_at TEXT NOT NULL
     )`,
    `CREATE INDEX personal_events_date ON personal_events (date, time)`,
  ],
  5: [
    `ALTER TABLE bookings ADD COLUMN queue_order INTEGER`,
    `UPDATE bookings SET queue_order = queue_no WHERE queue_order IS NULL AND queue_no IS NOT NULL`,
  ],
  3: [
    `ALTER TABLE clinic ADD COLUMN theme TEXT NOT NULL DEFAULT 'burgundy'`,
  ],
  2: [
    `CREATE TABLE booking_items (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
       service_id INTEGER,                   -- NULL = بند كتبه الدكتور بنفسه
       label TEXT NOT NULL,
       amount INTEGER NOT NULL,
       created_at TEXT NOT NULL
     )`,
    `CREATE TABLE visit_type_services (
       visit_type_id INTEGER NOT NULL REFERENCES visit_types(id) ON DELETE CASCADE,
       service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
       PRIMARY KEY (visit_type_id, service_id)
     )`,
    `CREATE INDEX idx_booking_items ON booking_items(booking_id)`,
    `CREATE TABLE visit_items (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
       label TEXT NOT NULL,
       amount INTEGER NOT NULL
     )`,
    `CREATE INDEX idx_visit_items ON visit_items(visit_id)`,
    `CREATE TABLE services (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       price INTEGER,                        -- NULL = بدون سعر
       sort INTEGER NOT NULL DEFAULT 0,
       is_active INTEGER NOT NULL DEFAULT 1
     )`,
    `CREATE TABLE page_permissions (
       role TEXT NOT NULL,                  -- doctor | secretary
       page TEXT NOT NULL,                  -- dashboard | today | prices …
       can_view INTEGER NOT NULL DEFAULT 1,
       can_hide INTEGER NOT NULL DEFAULT 0,
       can_add INTEGER NOT NULL DEFAULT 0,
       can_edit INTEGER NOT NULL DEFAULT 0,
       PRIMARY KEY (role, page)
     )`,
  ],
  15: [
    // مزامنة الموبايل مع الموقع: بصمة كل صف عشان نعرف اللي اتغيّر، وآخر نسخة
    // من السيرفر عشان نقدر نقول مين أحدث، والخلافات محفوظة مش مضمونة.
    `CREATE TABLE sync_mirror (
       table_name TEXT NOT NULL,
       key_value TEXT NOT NULL,
       hash TEXT NOT NULL,
       server_updated_at TEXT,
       PRIMARY KEY (table_name, key_value)
     )`,
    `CREATE TABLE sync_meta (
       key TEXT PRIMARY KEY,
       value TEXT
     )`,
    `CREATE TABLE sync_conflicts (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       table_name TEXT NOT NULL,
       key_value TEXT NOT NULL,
       local_row TEXT,
       server_row TEXT,
       at TEXT NOT NULL
     )`,
  ],
  16: [
    // قائمة الانتظار: اليوم يبقى كامل، والمريضة تتسجل هنا وتاخد أول ميعاد يفضى.
    `CREATE TABLE waiting_list (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       phone TEXT NOT NULL DEFAULT '',
       visit_type_id INTEGER,
       note TEXT NOT NULL DEFAULT '',
       status TEXT NOT NULL DEFAULT 'waiting',
       booking_id INTEGER,
       created_at TEXT NOT NULL
     )`,
  ],
};
