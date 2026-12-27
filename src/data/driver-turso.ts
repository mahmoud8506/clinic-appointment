import type { SqlDriver, SqlValue } from './driver';

/**
 * نفس الواجهة اللي التطبيق بيستخدمها، بس على قاعدة Turso عن طريق HTTP.
 * مفيش أي SQL مختلف: نفس الجمل ونفس البارامترات — الفرق في المكان بس.
 */
type Cell = { type: string; value?: string | null };

function toArg(value: SqlValue): Record<string, unknown> {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'number') return Number.isInteger(value) ? { type: 'integer', value: String(value) } : { type: 'float', value: value };
  return { type: 'text', value: String(value) };
}

function fromCell(cell: Cell): SqlValue {
  if (cell.type === 'null' || cell.value === undefined || cell.value === null) return null;
  if (cell.type === 'integer' || cell.type === 'float') return Number(cell.value);
  return String(cell.value);
}

interface PipelineResult {
  type: string;
  response?: { type: string; result?: { cols: Array<{ name: string }>; rows: Cell[][] } };
  error?: { message: string };
}

export class TursoDriver implements SqlDriver {
  constructor(private readonly url: string, private readonly token: string) {}

  private endpoint(): string {
    const base = this.url.replace(/^libsql:\/\//, 'https://').replace(/\/+$/, '');
    return `${base}/v2/pipeline`;
  }

  private async send(statements: Array<{ sql: string; params: SqlValue[] }>): Promise<PipelineResult[]> {
    const response = await fetch(this.endpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}` },
      body: JSON.stringify({
        requests: [
          ...statements.map((statement) => ({
            type: 'execute',
            stmt: { sql: statement.sql, args: statement.params.map(toArg) },
          })),
          { type: 'close' },
        ],
      }),
    });
    if (!response.ok) throw new Error(`Turso ${response.status}`);
    const body = (await response.json()) as { results?: PipelineResult[] };
    const results = body.results ?? [];
    const failed = results.find((result) => result.type === 'error');
    if (failed) throw new Error(failed.error?.message ?? 'Turso error');
    return results;
  }

  async query<T = Record<string, SqlValue>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    const [result] = await this.send([{ sql, params }]);
    const rows = result?.response?.result?.rows ?? [];
    const cols = result?.response?.result?.cols ?? [];
    return rows.map((row) => {
      const record: Record<string, SqlValue> = {};
      cols.forEach((col, index) => { record[col.name] = fromCell(row[index]); });
      return record as T;
    });
  }

  async run(sql: string, params: SqlValue[] = []): Promise<void> {
    await this.send([{ sql, params }]);
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    await this.run('BEGIN');
    try {
      const result = await work();
      await this.run('COMMIT');
      return result;
    } catch (error) {
      await this.run('ROLLBACK').catch(() => undefined);
      throw error;
    }
  }

  async flush(): Promise<void> {
    // كل جملة بتوصل السيرفر وبتتحفظ هناك، فمفيش ملف محلي يتعمل له flush.
  }

  /** اختبار اتصال خفيف: بيقرأ رقم واحد من غير ما يلمس أي جدول. */
  static async ping(url: string, token: string): Promise<void> {
    const driver = new TursoDriver(url, token);
    await driver.query('SELECT 1 AS ok');
  }
}
