import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type { SqlDriver, SqlValue } from './driver';

const IDB_NAME = 'clinic-appointment';
const IDB_STORE = 'files';
const DB_KEY = 'clinic.db';
/**
 * رقم إصدار الملف المحفوظ. كل كتابة بتزود الرقم، وأي نافذة بتحاول تكتب
 * برقم قديم بتترفض وتقرأ الملف من جديد قبل ما تعيد المحاولة — عشان نافذتين
 * مفتوحتين ما يكتبوش فوق بعض (حجز واحد يمسح التاني).
 */
const REV_KEY = 'clinic.rev';
const CHANNEL = 'clinic-db';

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

async function loadRev(): Promise<number> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(REV_KEY);
    req.onsuccess = () => resolve(Number(req.result ?? 0));
    req.onerror = () => reject(req.error);
  });
}

/**
 * كتابة الملف بشرط إن الرقم اللي في الذاكرة هو نفسه اللي في التخزين.
 * لو نافذة تانية كتبت قبله، بيرجع false من غير ما يكتب حاجة.
 */
async function saveBytes(bytes: Uint8Array, expectedRev: number): Promise<boolean> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    let ok = false;
    const cur = store.get(REV_KEY);
    cur.onsuccess = () => {
      const current = Number(cur.result ?? 0);
      if (current !== expectedRev) {
        ok = false;
        try { tx.abort(); } catch { /* already done */ }
        return;
      }
      store.put(bytes, DB_KEY);
      store.put(current + 1, REV_KEY);
      ok = true;
    };
    tx.oncomplete = () => resolve(ok);
    tx.onabort = () => resolve(false);
    tx.onerror = () => reject(tx.error);
  });
}

/** SQLite in WebAssembly, persisted as a file in IndexedDB. */
export class SqlJsDriver implements SqlDriver {
  private inTransaction = false;
  private loadedRev = 0;
  private stale = false;
  private channel: BroadcastChannel | null = null;

  private constructor(private db: Database) {}

  static async open(): Promise<SqlJsDriver> {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const bytes = await loadBytes();
    const driver = new SqlJsDriver(bytes ? new SQL.Database(bytes) : new SQL.Database());
    driver.loadedRev = await loadRev();
    driver.db.run('PRAGMA foreign_keys = ON;');
    driver.listen();
    return driver;
  }

  /** النوافذ التانية بتعرف إن في كتابة جديدة، وتقرأ قبل أي عملية بعد كده. */
  private listen(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(CHANNEL);
    this.channel.onmessage = () => { this.stale = true; };
  }

  /** بتتأكد إن الذاكرة هي آخر نسخة، ولو نافذة تانية كتبت بتقرأ من جديد. */
  private async ensureFresh(): Promise<void> {
    if (this.inTransaction) return;
    const stored = await loadRev();
    if (stored !== this.loadedRev || this.stale) {
      const SQL = await initSqlJs({ locateFile: () => wasmUrl });
      const bytes = await loadBytes();
      this.db = bytes ? new SQL.Database(bytes) : new SQL.Database();
      this.db.run('PRAGMA foreign_keys = ON;');
      this.loadedRev = stored;
      this.stale = false;
    }
  }

  async query<T = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    if (this.stale) await this.ensureFresh();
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
    if (!this.inTransaction) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        await this.ensureFresh();
        const rev = this.loadedRev;
        this.db.run(sql, params as never);
        if (await this.persist(rev)) return;
        await this.ensureFresh();
      }
      throw new Error('البيانات اتغيرت من نافذة تانية — جرّب تاني');
    }
    this.db.run(sql, params as never);
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.inTransaction) return work();
    let lastError: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await this.ensureFresh();
      const rev = this.loadedRev;
      this.db.run('BEGIN');
      this.inTransaction = true;
      try {
        const result = await work();
        this.db.run('COMMIT');
        this.inTransaction = false;
        if (await this.persist(rev)) return result;
        // نافذة تانية كتبت في نفس اللحظة: نقرأ نسختها ونعيد المحاولة،
        // فالفحص جوه العملية (زي سعة الموعد) بيشوف حجزها ويرفض.
        await this.ensureFresh();
        lastError = new Error('البيانات اتغيرت من نافذة تانية — جرّب تاني');
      } catch (error) {
        if (this.inTransaction) {
          this.db.run('ROLLBACK');
          this.inTransaction = false;
        }
        throw error;
      }
    }
    throw lastError ?? new Error('تعذر الحفظ — جرّب تاني');
  }

  private async persist(rev: number): Promise<boolean> {
    const ok = await saveBytes(this.db.export(), rev);
    if (ok) {
      this.loadedRev = rev + 1;
      this.stale = false;
      try { this.channel?.postMessage({ rev: this.loadedRev }); } catch { /* ignore */ }
    }
    return ok;
  }

  async flush(): Promise<void> {
    await this.persist(this.loadedRev);
  }

  /** Whole database file, for the backup/export screen. */
  export(): Uint8Array {
    return this.db.export();
  }
}
