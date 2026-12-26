/**
 * Copies of the database kept inside the app, the way WhatsApp keeps its own
 * backups: one copy a day automatically, a «النسخ الآن» button for a copy right
 * now, and only the last few are kept.
 */
const DB = 'clinic-appointment';
const STORE = 'backups';
const KEEP = 5;
/** Same version as data/db.ts, so both stores are created in one upgrade. */
const VERSION = 2;

export interface BackupCopy {
  id: string;
  at: string;
  bytes: Uint8Array;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const backupsRepo = {
  async list(): Promise<Array<{ id: string; at: string; size: number }>> {
    const db = await open();
    const all = await new Promise<BackupCopy[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as BackupCopy[]);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return all
      .map((copy) => ({ id: copy.id, at: copy.at, size: copy.bytes.byteLength }))
      .sort((a, b) => (a.at < b.at ? 1 : -1));
  },

  async get(id: string): Promise<Uint8Array | null> {
    const db = await open();
    const copy = await new Promise<BackupCopy | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result as BackupCopy | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return copy ? copy.bytes : null;
  },

  async save(bytes: Uint8Array): Promise<string> {
    const at = new Date().toISOString();
    const id = at;
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id, at, bytes }, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const all = await new Promise<BackupCopy[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as BackupCopy[]);
      req.onerror = () => reject(req.error);
    });
    const extra = all.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(KEEP);
    if (extra.length) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        for (const copy of extra) tx.objectStore(STORE).delete(copy.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
    db.close();
    return id;
  },

  /** One automatic copy a day, at most. */
  async saveDaily(bytes: Uint8Array): Promise<boolean> {
    const today = new Date().toISOString().slice(0, 10);
    const copies = await backupsRepo.list();
    if (copies.some((copy) => copy.at.slice(0, 10) === today)) return false;
    await backupsRepo.save(bytes);
    return true;
  },
};
