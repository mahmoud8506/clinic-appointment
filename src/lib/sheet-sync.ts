import { getDriver } from '../data/db';
import type { SqlValue } from '../data/driver';

/**
 * الكتابة في Google Sheet.
 *
 * الشيت مرآة للبرنامج: البرنامج هو الأصل، والشيت بيتقرا منه بس. كل تغيير
 * بيتحط في طابور محلي الأول (sync_outbox) وبعدين بيتبعت لوحده — فلو الشبكة
 * قطعت أو الشيت وقع، الحجز والدفعة بيتحفظوا عادي والصف بيفضل مستني دوره.
 */

const TABLES: Record<string, { tab: string; key: string }> = {
  patients: { tab: 'المرضى', key: 'id' },
  bookings: { tab: 'الحجوزات', key: 'id' },
  visits: { tab: 'الزيارات', key: 'id' },
  payments: { tab: 'الدفعات', key: 'id' },
  visit_types: { tab: 'أنواع الزيارة', key: 'id' },
  services: { tab: 'الخدمات', key: 'id' },
  visit_type_services: { tab: 'خدمات الأنواع', key: 'visit_type_id:service_id' },
  booking_items: { tab: 'بنود الحجز', key: 'id' },
  visit_items: { tab: 'بنود الزيارة', key: 'id' },
  doctors: { tab: 'الأطباء', key: 'id' },
  users: { tab: 'الفريق', key: 'id' },
  page_permissions: { tab: 'صلاحيات الصفحات', key: 'role:page' },
  family_members: { tab: 'أفراد العيلة', key: 'id' },
  work_hours: { tab: 'ساعات العمل', key: 'dow' },
  clinic: { tab: 'بيانات العيادة', key: 'id' },
  day_closes: { tab: 'تقفيل اليوم', key: 'date' },
};

/** الأعمدة اللي عمرها ما تخرج من البرنامج، حتى لو الجدول بيتنسخ. */
const NEVER: Record<string, string[]> = {
  users: ['password', 'pass_hash'],
  clinic: ['logo'],
};

export type SyncState = {
  url: string;
  pending: number;
  lastSentAt: string | null;
  lastError: string;
};

async function q<T = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  return (await getDriver()).query<T>(sql, params);
}

async function run(sql: string, params: SqlValue[] = []): Promise<void> {
  await (await getDriver()).run(sql, params);
}

function cleanRow(table: string, row: Record<string, SqlValue>): Record<string, SqlValue> {
  const drop = NEVER[table] ?? [];
  const out: Record<string, SqlValue> = {};
  for (const [key, value] of Object.entries(row)) {
    if (drop.includes(key)) continue;
    out[key] = value;
  }
  return out;
}

/** بيقرا الصف من قاعدة البيانات ويحطه في الطابور — مش بيبعت دلوقتي. */
export async function queueRow(table: string, keyValue: string | number, deleted = false): Promise<void> {
  const meta = TABLES[table];
  if (!meta) return;
  let row: Record<string, SqlValue> = {};
  if (!deleted) {
    const key = meta.key.split(':')[0];
    const rows = await q<Record<string, SqlValue>>(`SELECT * FROM ${table} WHERE ${key} = ? LIMIT 1`, [keyValue]);
    if (!rows.length) return;
    row = cleanRow(table, rows[0]);
  }
  await run(
    'INSERT INTO sync_outbox (at, table_name, key_name, key_value, payload, deleted) VALUES (?, ?, ?, ?, ?, ?)',
    [new Date().toISOString(), table, meta.key, String(keyValue), JSON.stringify(row), deleted ? 1 : 0]);
}

/** بيبعت اللي في الطابور. بيرجع عدد اللي اتبعت. */
export async function flushOutbox(limit = 40): Promise<number> {
  const clinic = await q<{ sheet_url: string }>('SELECT sheet_url FROM clinic WHERE id = 1');
  const url = (clinic[0]?.sheet_url ?? '').trim();
  if (!url) return 0;
  const rows = await q<{ id: number; table_name: string; key_name: string; key_value: string; payload: string; deleted: number; tries: number }>(
    'SELECT id, table_name, key_name, key_value, payload, deleted, tries FROM sync_outbox WHERE sent_at IS NULL ORDER BY id LIMIT ?', [limit]);
  let sent = 0;
  for (const row of rows) {
    const meta = TABLES[row.table_name];
    if (!meta) { await run('DELETE FROM sync_outbox WHERE id = ?', [row.id]); continue; }
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          event: row.deleted ? 'delete' : 'upsert',
          table: row.table_name,
          tab: meta.tab,
          key: row.key_name,
          keyValue: row.key_value,
          row: row.deleted ? {} : JSON.parse(row.payload || '{}'),
          deleted: Boolean(row.deleted),
          sentAt: new Date().toISOString(),
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await run('UPDATE sync_outbox SET sent_at = ? WHERE id = ?', [new Date().toISOString(), row.id]);
      sent += 1;
    } catch (err) {
      await run('UPDATE sync_outbox SET tries = tries + 1, last_error = ? WHERE id = ?',
        [(err as Error).message.slice(0, 200), row.id]);
      // خطأ شبكة: بنوقف المحاولة دلوقتي، ونحاول تاني في المرة الجاية
      break;
    }
  }
  if (sent) await run("UPDATE clinic SET sheet_last_at = ? WHERE id = 1", [new Date().toISOString()]);
  return sent;
}

/** حالة الشيت زي ما بتظهر في الإعدادات: آخر كتابة وكام صف مستني. */
export async function syncState(): Promise<SyncState> {
  const clinic = await q<{ sheet_url: string; sheet_last_at: string | null }>('SELECT sheet_url, sheet_last_at FROM clinic WHERE id = 1');
  const pending = await q<{ n: number }>('SELECT COUNT(*) AS n FROM sync_outbox WHERE sent_at IS NULL');
  const errors = await q<{ last_error: string }>("SELECT last_error FROM sync_outbox WHERE sent_at IS NULL AND last_error != '' ORDER BY id DESC LIMIT 1");
  return {
    url: clinic[0]?.sheet_url ?? '',
    pending: Number(pending[0]?.n ?? 0),
    lastSentAt: clinic[0]?.sheet_last_at ?? null,
    lastError: errors[0]?.last_error ?? '',
  };
}

/** مزامنة كاملة: بتحط كل صفوف تاب (أو كل التابات) في الطابور من الأول. */
export async function fullSync(table?: string): Promise<number> {
  const tables = table ? [table] : Object.keys(TABLES);
  let queued = 0;
  for (const name of tables) {
    const meta = TABLES[name];
    if (!meta) continue;
    const key = meta.key.split(':')[0];
    const rows = await q<Record<string, SqlValue>>(`SELECT * FROM ${name}`);
    for (const row of rows) {
      await run(
        'INSERT INTO sync_outbox (at, table_name, key_name, key_value, payload, deleted) VALUES (?, ?, ?, ?, ?, 0)',
        [new Date().toISOString(), name, meta.key, String(row[key] ?? ''), JSON.stringify(cleanRow(name, row))]);
      queued += 1;
    }
  }
  return queued;
}

export function sheetTabs(): Array<{ table: string; tab: string; key: string }> {
  return Object.entries(TABLES).map(([table, meta]) => ({ table, tab: meta.tab, key: meta.key }));
}
