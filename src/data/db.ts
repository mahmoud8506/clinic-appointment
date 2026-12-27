import { MIGRATIONS, SCHEMA_VERSION } from './schema';
import { dedupeSameDayBookings } from './repo';
import type { SqlDriver } from './driver';
import { SqlJsDriver } from './driver-sqljs';
import { TursoDriver } from './driver-turso';
import { readSharedDb, sharedDbReady } from './shared-db';
import { seedDefaults } from './seed';

let driver: SqlDriver | null = null;
let sqlDriver: SqlJsDriver | null = null;

/** Opens the local database, applies pending migrations and seeds a first run. */
export async function openDatabase(): Promise<SqlDriver> {
  if (driver) return driver;

  // المشاركة مقفولة افتراضياً: بتشتغل بس لو الدكتور فعّلها وحط رابط وتوكن.
  if (sharedDbReady()) {
    const config = readSharedDb();
    const remote = new TursoDriver(config.url, config.token);
    await prepare(remote);
    driver = remote;
    return driver;
  }

  const created = await SqlJsDriver.open();
  driver = created;
  sqlDriver = created;
  await prepare(created);
  return driver;
}

/** نفس الخطوات على أي قاعدة: محلية أو مشتركة. */
async function prepare(target: SqlDriver): Promise<void> {
  const versionRows = await target.query<{ user_version: number }>('PRAGMA user_version');
  const current = Number(versionRows[0]?.user_version ?? 0);

  for (let v = current + 1; v <= SCHEMA_VERSION; v += 1) {
    const statements = MIGRATIONS[v] ?? [];
    await target.transaction(async () => {
      for (const statement of statements) await target.run(statement);
    });
    await target.run(`PRAGMA user_version = ${v}`);
  }

  const seeded = await target.query<{ n: number }>('SELECT COUNT(*) AS n FROM clinic');
  if (!Number(seeded[0]?.n)) await seedDefaults(target);

  await dropStarterTypes(target);
  await rewriteLegacyRefs(target);
  await normalizeLegacyStatuses(target);
  await repairReversedPeriods(target);
  await ensureWorkHours(target);
  await defaultSlotCapacity(target);
  await backfillQueueOrder(target);
  // مريضة واحدة بحجز واحد في اليوم — تنظيف أي تكرار قديم في البيانات
  await dedupeSameDayBookings().catch(() => undefined);
}

export function getDriver(): SqlDriver {
  if (!driver) throw new Error('database not open');
  return driver;
}

export function databaseFile(): Uint8Array | null {
  return sqlDriver ? sqlDriver.export() : null;
}

/** Replaces the whole local file with an imported backup. */
export async function replaceDatabaseFile(bytes: Uint8Array): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('clinic-appointment', 2);
    req.onupgradeneeded = () => {
      const opened = req.result;
      if (!opened.objectStoreNames.contains('files')) opened.createObjectStore('files');
      if (!opened.objectStoreNames.contains('backups')) opened.createObjectStore('backups');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite');
    const store = tx.objectStore('files');
    store.put(bytes, 'clinic.db');
    // رقم إصدار جديد: النوافذ التانية هتقرأ الملف المستورد قبل أي عملية.
    const rev = store.get('clinic.rev');
    rev.onsuccess = () => store.put(Number(rev.result ?? 0) + 1, 'clinic.rev');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  driver = null;
  sqlDriver = null;
}

/**
 * Older installs were seeded with three placeholder visit types (كشف، متابعة،
 * استشارة) that nobody configured. They are removed once, and only while they
 * are still untouched: no price, no booking, no visit.
 */
const STARTER_TYPES = ['كشف', 'متابعة', 'استشارة'];

async function dropStarterTypes(driver: SqlDriver): Promise<void> {
  const done = await driver.query<{ value: number }>("SELECT value FROM counters WHERE name = 'starter_types_cleaned'");
  if (done.length) return;
  for (const name of STARTER_TYPES) {
    await driver.run(`DELETE FROM visit_types
      WHERE name = ? AND price IS NULL
        AND id NOT IN (SELECT visit_type_id FROM bookings)
        AND id NOT IN (SELECT visit_type_id FROM visits)`, [name]);
  }
  await driver.run("INSERT OR REPLACE INTO counters (name, value) VALUES ('starter_types_cleaned', 1)");
}

/**
 * Older installs printed references like OBG-4874. They are rewritten once into
 * the shape the doctor specified: a letter for the two-hour clinic block, the day
 * of the month, then a counter inside that block (A-27-1, A-27-2, B-27-1).
 */
/** أي حجز قديم عنده رقم دور من غير ترتيب بياخد نفس رقمه ترتيباً. */
async function backfillQueueOrder(driver: SqlDriver): Promise<void> {
  await driver.run('UPDATE bookings SET queue_order = queue_no WHERE queue_order IS NULL AND queue_no IS NOT NULL');
}

/** سعة الموعد الافتراضية بقت 1: أي عيادة لسه على القديم (2) بترجع لواحد مرة واحدة. */
async function defaultSlotCapacity(driver: SqlDriver): Promise<void> {
  const done = await driver.query<{ value: number }>("SELECT value FROM counters WHERE name = 'slot_capacity_default'");
  if (done.length) return;
  await driver.run('UPDATE clinic SET slot_capacity = 1 WHERE slot_capacity = 2');
  await driver.run("INSERT OR REPLACE INTO counters (name, value) VALUES ('slot_capacity_default', 1)");
}

/** كل يوم لازم يكون له صف في work_hours، وإلا التعديل بيضيع من غير ما يشتكي. */
async function ensureWorkHours(driver: SqlDriver): Promise<void> {
  for (let dow = 0; dow <= 6; dow += 1) {
    await driver.run('INSERT OR IGNORE INTO work_hours (dow, is_open, p1_from, p1_to, p2_from, p2_to) VALUES (?, 0, NULL, NULL, NULL, NULL)', [dow]);
  }
}

/** أي فترة اتخزنت بالعكس (النهاية قبل البداية) بتتصلح مرة واحدة. */
async function repairReversedPeriods(driver: SqlDriver): Promise<void> {
  const rows = await driver.query<{ dow: number; p1_from: string | null; p1_to: string | null; p2_from: string | null; p2_to: string | null }>(
    'SELECT dow, p1_from, p1_to, p2_from, p2_to FROM work_hours');
  for (const row of rows) {
    const fixes: string[] = [];
    const values: Array<string | number> = [];
    if (row.p1_from && row.p1_to && row.p1_from > row.p1_to) {
      fixes.push('p1_from = ?, p1_to = ?'); values.push(row.p1_to, row.p1_from);
    }
    if (row.p2_from && row.p2_to && row.p2_from > row.p2_to) {
      fixes.push('p2_from = ?, p2_to = ?'); values.push(row.p2_to, row.p2_from);
    }
    if (!fixes.length) continue;
    values.push(row.dow);
    await driver.run(`UPDATE work_hours SET ${fixes.join(', ')} WHERE dow = ?`, values);
  }
}

/** الحالات القديمة (مؤكد / لم تحضر) تتترجم للحالات الستة اللي في الكود. */
async function normalizeLegacyStatuses(driver: SqlDriver): Promise<void> {
  await driver.run("UPDATE bookings SET status = 'booked' WHERE status = 'confirmed'");
  await driver.run("UPDATE bookings SET status = 'cancelled' WHERE status = 'no_show'");
}

async function rewriteLegacyRefs(driver: SqlDriver): Promise<void> {
  const done = await driver.query<{ value: number }>("SELECT value FROM counters WHERE name = 'refs_rewritten'");
  if (done.length) return;
  const rows = await driver.query<{ id: number; ref: string; date: string; time: string }>(
    "SELECT id, ref, date, time FROM bookings WHERE ref LIKE 'OBG-%' ORDER BY date, time, id");
  const used = new Set<string>(
    (await driver.query<{ ref: string }>('SELECT ref FROM bookings')).map((row) => row.ref));
  const counters: Record<string, number> = {};
  for (const row of rows) {
    const hour = Number(String(row.time).slice(0, 2));
    const letter = String.fromCharCode(65 + Math.floor(Math.max(0, hour - 10) / 2));
    const day = Number(String(row.date).slice(8, 10));
    const blockKey = `${row.date}-${letter}`;
    let n = (counters[blockKey] ?? 0) + 1;
    let candidate = `${letter}-${day}-${n}`;
    while (used.has(candidate)) { n += 1; candidate = `${letter}-${day}-${n}`; }
    counters[blockKey] = n;
    used.delete(row.ref);
    used.add(candidate);
    await driver.run('UPDATE bookings SET ref = ? WHERE id = ?', [candidate, row.id]);
  }
  await driver.run("INSERT OR REPLACE INTO counters (name, value) VALUES ('refs_rewritten', 1)");
}
