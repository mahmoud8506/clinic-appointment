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
  { local: 'family_members', remote: 'family_members', key: 'id' },
  { local: 'bookings', remote: 'bookings', key: 'id' },
  { local: 'booking_items', remote: 'booking_items', key: 'id' },
  { local: 'visits', remote: 'visits', key: 'id' },
  { local: 'payments', remote: 'payments', key: 'id' },
  { local: 'day_closes', remote: 'day_closes', key: 'id' },
  { local: 'waiting_list', remote: 'waiting_list', key: 'id' },
];

export interface SyncResult {
  ok: boolean;
  at: string;
  pushed: number;
  applied: number;
  conflicts: number;
  tablesSeen: number;
  message: string;
}

const TABLE_KEYS: Record<string, string> = { work_hours: 'dow' };

const columnsCache = new Map<string, string[]>();

async function localColumns(table: string): Promise<string[]> {
  if (columnsCache.has(table)) return columnsCache.get(table) ?? [];
  const rows = await getDriver().query<{ name: string }>(`PRAGMA table_info(${table})`);
  const names = rows.map((row) => String(row.name));
  // القاعدة ممكن تكون لسه ما فتحتش: النتيجة الفاضية ما تتخزنش، وإلا الجدول
  // يفضل «مش موجود» لآخر الجلسة والمزامنة تبقى فاضية.
  if (names.length) columnsCache.set(table, names);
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
  if (!response.ok) throw new Error(String(payload?.message ?? payload?.error ?? `HTTP ${response.status}`));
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
  const empty: SyncResult = { ok: false, at: '', pushed: 0, applied: 0, conflicts: 0, tablesSeen: 0, message: '' };
  if (!syncReady()) return { ...empty, message: 'المزامنة مش مفعّلة' };

  const driver = getDriver();
  const at = nowStamp();
  let stage = 'push';
  const payload: Record<string, Array<Record<string, SqlValue>>> = {};
  const sent: Array<{ remote: string; local: string; key: string }> = [];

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
      payload[map.remote] = changes;
      if (changes.length) {
        for (const change of changes) {
          sent.push({ remote: map.remote, local: map.local, key: String(change[map.key] ?? '') });
        }
      }
    }

    stage = 'send';
    const response = await callServer({
      op: 'syncMerge',
      clinic_id: config.clinicId,
      tables: payload,
    });

    stage = 'apply';
    // السيرفر بيتحقق من المراجع قبل ما يحفظ، فبنطبق نسخته كلها مرة واحدة من
    // غير ما ترتيب الجداول يوقف صف.
    await driver.run('PRAGMA foreign_keys = OFF');
    let applied = 0;
    let skipped = 0;
    const retry: Array<{ map: TableMap; key: string; names: string[]; values: SqlValue[]; updates: string; setValues: SqlValue[] }> = [];
    let failure = '';
    const tables = (response.tables ?? {}) as Record<string, Array<Record<string, SqlValue>>>;
    for (const map of TABLES) {
      const remoteRows = tables[map.remote];
      if (!Array.isArray(remoteRows)) continue;
      const columns = await localColumns(map.local);
      for (const remoteRow of remoteRows) {
        const key = String(remoteRow[map.key] ?? '');
        if (!key) continue;
        const known = await driver.query<{ server_updated_at: string | null }>(
          'SELECT server_updated_at FROM sync_mirror WHERE table_name = ? AND key_value = ?', [map.remote, key]);
        if (known.length && String(known[0].server_updated_at ?? '') === String(remoteRow.updated_at ?? '')) continue;
        const values: SqlValue[] = [];
        const names: string[] = [];
        for (const column of columns) {
          if (column === 'rev' || column === 'updated_at') continue;
          if (!(column in remoteRow)) continue;
          const raw = remoteRow[column] as unknown;
          // قاعدة البيانات بترجع بعض القيم كأوبجكت (تاريخ/بلوب): بنحولها لنص
          // بدل ما الربط يفشل ويضيع الصف.
          const value: SqlValue = raw === null || raw === undefined
            ? null
            : typeof raw === 'object'
              ? JSON.stringify(raw)
              : (raw as SqlValue);
          names.push(column);
          values.push(value);
        }
        if (!names.length) continue;
        const updates = names.filter((column) => column !== map.key).map((column) => `${column} = ?`).join(', ');
        const setValues = names.filter((column) => column !== map.key).map((column, index) => values[index + (names[0] === map.key ? 1 : 0)] ?? null);
        try {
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
        } catch (error) {
          // صف واحد ما ينفعش يتحفظ هنا (مثلاً مرجع لسه ما نزلش): بنأجله لآخر
          // المزامنة بدل ما نضيعه.
          retry.push({ map, key, names, values, updates, setValues });
          if (!failure) failure = `${map.local}: ${(error as { message?: string })?.message ?? 'error'}`;
          continue;
        }

        const fresh = await driver.query<Record<string, SqlValue>>(`SELECT * FROM ${map.local} WHERE ${map.key} = ?`, [key]);
        const hash = fresh.length ? hashRow(fresh[0], columns) : '';
        await driver.run('DELETE FROM sync_mirror WHERE table_name = ? AND key_value = ?', [map.remote, key]);
        await driver.run(
          'INSERT INTO sync_mirror (table_name, key_value, hash, server_updated_at) VALUES (?, ?, ?, ?)',
          [map.remote, key, hash, String(remoteRow.updated_at ?? '')],
        );
      }
    }

    // محاولة تانية للصفوف اللي فشلت في الأول (مراجع جت متأخرة).
    for (const item of retry) {
      try {
        const exists = await driver.query(`SELECT 1 FROM ${item.map.local} WHERE ${item.map.key} = ?`, [item.key]);
        if (exists.length && item.updates) {
          await driver.run(`UPDATE ${item.map.local} SET ${item.updates} WHERE ${item.map.key} = ?`, [...item.setValues, item.key]);
        } else if (!exists.length) {
          await driver.run(
            `INSERT INTO ${item.map.local} (${item.names.join(', ')}) VALUES (${item.names.map(() => '?').join(', ')})`,
            item.values,
          );
        }
        applied += 1;
      } catch {
        skipped += 1;
      }
    }

    // اللي اتبعت واتقبل على السيرفر ما يفضلش «محتاج يطلع» كل مرة، حتى لو
    // نسخة السيرفر منه ما اتحفظتش هنا (مرجع ناقص مثلاً) — الأصل عندنا.
    stage = 'mark';
    for (const item of sent) {
      const already = await driver.query('SELECT 1 FROM sync_mirror WHERE table_name = ? AND key_value = ?', [item.remote, item.key]);
      if (already.length) continue;
      const columns = await localColumns(item.local);
      const fresh = await driver.query<Record<string, SqlValue>>(`SELECT * FROM ${item.local} WHERE ${TABLE_KEYS[item.local] ?? 'id'} = ?`, [item.key]);
      const hash = fresh.length ? hashRow(fresh[0], columns) : '';
      await driver.run(
        'INSERT INTO sync_mirror (table_name, key_value, hash, server_updated_at) VALUES (?, ?, ?, ?)',
        [item.remote, item.key, hash, at],
      );
    }

    stage = 'conflicts';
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

    await driver.run('PRAGMA foreign_keys = ON');
    stage = 'finish';
    await driver.run("INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('last_sync_at', ?)", [at]);
    await driver.flush();
    writeSync({ ...readSync(), lastSyncAt: at });

    return { ok: true, at, pushed, applied, conflicts: conflicts.length, tablesSeen: Object.keys(tables).length, message: skipped ? `${skipped} صف ما اتحفظش (${failure})` : '' };
  } catch (error) {
    await getDriver().run('PRAGMA foreign_keys = ON').catch(() => undefined);
    return { ...empty, message: `${stage}: ${error instanceof Error ? error.message : 'failed'}` };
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
