import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { SqlDriver, SqlValue } from './driver';

const IDB_NAME = 'clinic-appointment';
const IDB_STORE = 'files';
const DB_KEY = 'clinic.db';

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      // نسخ البيانات المحفوظة جوه التطبيق (زي الواتس)
      if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadBytes(): Promise<Uint8Array | null> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(DB_KEY);
    req.onsuccess = () => resolve((req.result as Uint8Array) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function saveBytes(bytes: Uint8Array): Promise<void> {
  const db = await idb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(bytes, DB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** SQLite in WebAssembly, persisted as a file in IndexedDB. */
export class SqlJsDriver implements SqlDriver {
  private inTransaction = false;

  private constructor(private db: Database) {}

  static async open(): Promise<SqlJsDriver> {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const bytes = await loadBytes();
    const driver = new SqlJsDriver(bytes ? new SQL.Database(bytes) : new SQL.Database());
    driver.db.run('PRAGMA foreign_keys = ON;');
    return driver;
  }

  async query<T = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params as never);
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
      return rows;
    } finally {
      stmt.free();
    }
  }

  async run(sql: string, params: SqlValue[] = []): Promise<void> {
    this.db.run(sql, params as never);
    if (!this.inTransaction) await this.flush();
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.inTransaction) return work();
    this.db.run('BEGIN');
    this.inTransaction = true;
    try {
      const result = await work();
      this.db.run('COMMIT');
      this.inTransaction = false;
      await this.flush();
      return result;
    } catch (error) {
      this.db.run('ROLLBACK');
      this.inTransaction = false;
      throw error;
    }
  }

  async flush(): Promise<void> {
    await saveBytes(this.db.export());
  }

  /** Whole database file, for the backup/export screen. */
  export(): Uint8Array {
    return this.db.export();
  }
}
