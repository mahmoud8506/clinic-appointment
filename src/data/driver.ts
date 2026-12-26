export type SqlValue = string | number | null;

/**
 * The one seam between the app and where the data lives.
 *
 * Today: SqlJsDriver (browser) and CapacitorSqliteDriver (Android).
 * Later:  a TursoDriver implementing this same interface with @libsql/client,
 *         which takes the same SQL and the same parameters.
 */
export interface SqlDriver {
  query<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): Promise<T[]>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  transaction<T>(work: () => Promise<T>): Promise<T>;
  /** Flush the file to durable storage (IndexedDB in the browser). */
  flush(): Promise<void>;
}
