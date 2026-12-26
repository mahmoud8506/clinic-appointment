import { MIGRATIONS, SCHEMA_VERSION } from './schema';
import type { SqlDriver } from './driver';
import { SqlJsDriver } from './driver-sqljs';
import { seedDefaults } from './seed';

let driver: SqlDriver | null = null;
let sqlDriver: SqlJsDriver | null = null;

/** Opens the local database, applies pending migrations and seeds a first run. */
export async function openDatabase(): Promise<SqlDriver> {
  if (driver) return driver;
  const created = await SqlJsDriver.open();
  driver = created;
  sqlDriver = created;

  const versionRows = await driver.query<{ user_version: number }>('PRAGMA user_version');
  const current = Number(versionRows[0]?.user_version ?? 0);

  for (let v = current + 1; v <= SCHEMA_VERSION; v += 1) {
    const statements = MIGRATIONS[v] ?? [];
    await driver.transaction(async () => {
      for (const statement of statements) await driver!.run(statement);
    });
    await driver.run(`PRAGMA user_version = ${v}`);
  }

  const seeded = await driver.query<{ n: number }>('SELECT COUNT(*) AS n FROM clinic');
  if (!Number(seeded[0]?.n)) await seedDefaults(driver);

  await dropStarterTypes(driver);

  return driver;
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
    tx.objectStore('files').put(bytes, 'clinic.db');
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
