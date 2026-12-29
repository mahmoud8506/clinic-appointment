import { getDriver } from '../data/db';
import { readSync, writeSync, syncReady } from '../data/sync-config';
import type { SqlValue } from '../data/driver';

/**
 * مزامنة الموبايل مع الموقع.
 *
 * التطبيق بيكتب على قاعدة الجهاز دايماً — يعني العيادة ما بتقفش لو النت قطع،
 * وكل اللي بيتكتب وقت الانقطاع بيتسجل عند الجهاز ويطلع للسيرفر أول ما النت
 * يرجع. المزامنة بتبعت الصفوف اللي اتغيّرت بس، والسيرفر بيرجّع نسخته كاملة
 * بعد ما يقرر مين أحدث. الصف اللي بيخسر ما بيتمسحش: بيتحفظ في sync_conflicts
 * على الجهاز عشان الدكتور يشوفه.
 */

interface TableMap {
  local: string;
  remote: string;
  key: string;
}

const TABLES: TableMap[] = [
  { local: 'clinic', remote: 'clinics', key: 'id' },
  { local: 'work_hours', remote: 'work_hours', key: 'dow' },
  { local: 'doctors', remote: 'doctors', key: 'id' },
  { local: 'visit_types', remote: 'visit_types', key: 'id' },
  { local: 'services', remote: 'services', key: 'id' },
  { local: 'patients', remote: 'patients', key: 'id' },
  { local: 'bookings', remote: 'bookings', key: 'id' },
  { local: 'visits', remote: 'visits', key: 'id' },
  { local: 'payments', remote: 'payments', key: 'id' },
  { local: 'booking_items', remote: 'booking_items', key: 'id' },
  { local: 'family_members', remote: 'family_members', key: 'id' },
  { local: 'day_closes', remote: 'day_closes', key: 'id' },
];

export interface SyncResult {
  ok: boolean;
  at: string;
  pushed: number;
  applied: number;
  conflicts: number;
  message: string;
}

const columnsCache = new Map<string, string[]>();

async function localColumns(table: string): Promise<string[]> {
  if (columnsCache.has(table)) return columnsCache.get(table) ?? [];
  const rows = await getDriver().query<{ name: string }>(`PRAGMA table_info(${table})`);
  const names = rows.map((row) => String(row.name));
  columnsCache.set(table, names);
  return names;
}

/** بصمة الصف: بتتغير لما أي قيمة فيه تتغير، وبس. */
function hashRow(row: Record<string, SqlValue>, columns: string[]): string {
  const parts = columns
    .filter((column) => column !== 'rev' && column !== 'updated_at')
    .sort()
    .map((column) => `${column}=${row[column] === null || row[column] === undefined ? '' : String(row[column])}`);
  let hash = 5381;
  const text = parts.join('|');
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return `${(hash >>> 0).toString(16)}-${text.length}`;
}

function nowStamp(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

async function callServer(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const config = readSync();
  const response = await fetch(`${config.server}/api/rpc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, token: config.token }),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(String(payload?.error ?? `HTTP ${response.status}`));
  return payload;
}

/** تسجيل الدخول مرة واحدة على الجهاز: بنجيب توكن الموظف ونحفظه. */
export async function connectSync(server: string, username: string, password: string): Promise<{ ok: boolean; name?: string; message?: string }> {
  const base = server.trim().replace(/\/+$/, '');
  try {
    const response = await fetch(`${base}/api/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'staffLogin', username: username.trim(), password }),
    });
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok || !payload?.ok) {
      return { ok: false, message: String(payload?.error ?? `HTTP ${response.status}`) };
    }
    writeSync({
      server: base,
      token: String(payload.token ?? ''),
      name: String(payload.name ?? username),
      clinicId: Number(payload.clinic_id ?? 1) || 1,
      enabled: true,
      lastSyncAt: readSync().lastSyncAt,
    });
    return { ok: true, name: String(payload.name ?? username) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'مش قادر أوصل للموقع' };
  }
}

export function disconnectSync(): void {
  const config = readSync();
  writeSync({ ...config, enabled: false, token: '' });
}

export function lastSyncAt(): string {
  return readSync().lastSyncAt;
}

/**
 * مزامنة كاملة: بنبعت اللي اتغيّر، وبنستقبل نسخة السيرفر.
 * لو النت قطع في النص، العملية بترجع بفشل وبيفضل كل حاجة على الجهاز زي ما هي.
 */
export async function syncNow(): Promise<SyncResult> {
  const config = readSync();
  const empty: SyncResult = { ok: false, at: '', pushed: 0, applied: 0, conflicts: 0, message: '' };
  if (!syncReady()) return { ...empty, message: 'المزامنة مش مفعّلة' };

  const driver = getDriver();
  const at = nowStamp();
  const payload: Record<string, Array<Record<string, SqlValue>>> = {};

  try {
    for (const map of TABLES) {
      const columns = await localColumns(map.local);
      if (!columns.length) continue;
      const rows = await driver.query<Record<string, SqlValue>>(`SELECT * FROM ${map.local}`);
      const mirror = await driver.query<{ key_value: string; hash: string; server_updated_at: string | null }>(
        'SELECT key_value, hash, server_updated_at FROM sync_mirror WHERE table_name = ?', [map.remote]);
      const known = new Map(mirror.map((row) => [String(row.key_value), row]));

      const changes: Array<Record<string, SqlValue>> = [];
      for (const row of rows) {
        const key = String(row[map.key] ?? '');
        if (!key) continue;
        const hash = hashRow(row, columns);
        const seen = known.get(key);
        if (seen && seen.hash === hash) continue;      // مفيش تغيير على الجهاز
        const outgoing: Record<string, SqlValue> = {};
        for (const column of columns) {
          if (column === 'rev') continue;
          outgoing[column] = row[column] ?? null;
        }
        // الطابع الزمني هو اللي بيحكم مين أحدث على السيرفر.
        outgoing.updated_at = at;
        changes.push(outgoing);
      }
      if (changes.length) payload[map.remote] = changes;
    }

    const response = await callServer({
      op: 'syncMerge',
      clinic_id: config.clinicId,
      tables: payload,
    });

    let applied = 0;
    const tables = (response.tables ?? {}) as Record<string, Array<Record<string, SqlValue>>>;
    for (const map of TABLES) {
      const remoteRows = tables[map.remote];
      if (!Array.isArray(remoteRows)) continue;
      const columns = await localColumns(map.local);
      for (const remoteRow of remoteRows) {
        const key = String(remoteRow[map.key] ?? '');
        if (!key) continue;
        const values: SqlValue[] = [];
        const names: string[] = [];
        for (const column of columns) {
          if (column === 'rev' || column === 'updated_at') continue;
          if (!(column in remoteRow)) continue;
          const value = remoteRow[column];
          names.push(column);
          values.push(value === undefined ? null : (value as SqlValue));
        }
        if (!names.length) continue;
        const updates = names.filter((column) => column !== map.key).map((column) => `${column} = ?`).join(', ');
        const setValues = names.filter((column) => column !== map.key).map((column) => (remoteRow[column] === undefined ? null : (remoteRow[column] as SqlValue)));
        const exists = await driver.query(`SELECT 1 FROM ${map.local} WHERE ${map.key} = ?`, [key]);
        if (exists.length && updates) {
          await driver.run(`UPDATE ${map.local} SET ${updates} WHERE ${map.key} = ?`, [...setValues, key]);
        } else if (!exists.length) {
          await driver.run(
            `INSERT INTO ${map.local} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
            values,
          );
        }
        applied += 1;

        const fresh = await driver.query<Record<string, SqlValue>>(`SELECT * FROM ${map.local} WHERE ${map.key} = ?`, [key]);
        const hash = fresh.length ? hashRow(fresh[0], columns) : '';
        await driver.run('DELETE FROM sync_mirror WHERE table_name = ? AND key_value = ?', [map.remote, key]);
        await driver.run(
          'INSERT INTO sync_mirror (table_name, key_value, hash, server_updated_at) VALUES (?, ?, ?, ?)',
          [map.remote, key, hash, String(remoteRow.updated_at ?? '')],
        );
      }
    }

    const conflicts = (response.conflicts ?? []) as Array<Record<string, unknown>>;
    for (const conflict of conflicts) {
      await driver.run(
        'INSERT INTO sync_conflicts (table_name, key_value, local_row, server_row, at) VALUES (?, ?, ?, ?, ?)',
        [
          String(conflict.table ?? ''),
          String(conflict.key ?? ''),
          JSON.stringify(payload[String(conflict.table ?? '')]?.find((row) => String(row[String(TABLES.find((map) => map.remote === conflict.table)?.key ?? 'id')] ?? '') === String(conflict.key ?? '')) ?? {}),
          JSON.stringify(conflict.row ?? {}),
          at,
        ],
      );
    }

    const pushed = Number((response.pushed as { inserted?: number; updated?: number } | undefined)?.inserted ?? 0)
      + Number((response.pushed as { inserted?: number; updated?: number } | undefined)?.updated ?? 0);

    await driver.run("INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('last_sync_at', ?)", [at]);
    await driver.flush();
    writeSync({ ...readSync(), lastSyncAt: at });

    return { ok: true, at, pushed, applied, conflicts: conflicts.length, message: '' };
  } catch (error) {
    return { ...empty, message: error instanceof Error ? error.message : 'المزامنة فشلت' };
  }
}

/** المزامنة التلقائية: أول ما التطبيق يفتح، وبعدها كل دقيقتين. */
export function startAutoSync(): () => void {
  if (!syncReady()) return () => undefined;
  syncNow().catch(() => undefined);
  const timer = setInterval(() => { syncNow().catch(() => undefined); }, 120000);
  return () => clearInterval(timer);
}

/** عدد الصفوف اللي لسه محتاجة تطلع للسيرفر. */
export async function pendingCount(): Promise<number> {
  const driver = getDriver();
  let total = 0;
  for (const map of TABLES) {
    const columns = await localColumns(map.local);
    if (!columns.length) continue;
    const rows = await driver.query<Record<string, SqlValue>>(`SELECT * FROM ${map.local}`);
    const mirror = await driver.query<{ key_value: string; hash: string }>(
      'SELECT key_value, hash FROM sync_mirror WHERE table_name = ?', [map.remote]);
    const known = new Map(mirror.map((row) => [String(row.key_value), row.hash]));
    for (const row of rows) {
      const key = String(row[map.key] ?? '');
      if (!key) continue;
      if (known.get(key) !== hashRow(row, columns)) total += 1;
    }
  }
  return total;
}
