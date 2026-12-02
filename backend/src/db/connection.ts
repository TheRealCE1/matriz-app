import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

export type Db = DatabaseSync;
type Params = SQLInputValue[] | [Record<string, SQLInputValue>];

/** Abre la base SQLite con WAL (lecturas concurrentes) y llaves foráneas activas. */
export function openDatabase(file: string): Db {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  return db;
}

/** Ejecuta `fn` dentro de una transacción; hace ROLLBACK si lanza. */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Primera fila tipada o `undefined`. Siempre con parámetros enlazados (nunca concatenar SQL). */
export function one<T>(db: Db, sql: string, ...params: Params): T | undefined {
  return db.prepare(sql).get(...(params as SQLInputValue[])) as T | undefined;
}

/** Resultado de un `SELECT COUNT(*) AS n …`. */
export function count(db: Db, sql: string, ...params: Params): number {
  return one<{ n: number }>(db, sql, ...params)?.n ?? 0;
}

/** Todas las filas tipadas. */
export function all<T>(db: Db, sql: string, ...params: Params): T[] {
  return db.prepare(sql).all(...(params as SQLInputValue[])) as T[];
}

/** INSERT/UPDATE/DELETE; devuelve filas afectadas e id insertado. */
export function run(db: Db, sql: string, ...params: Params) {
  const r = db.prepare(sql).run(...(params as SQLInputValue[]));
  return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
}

export const nowIso = () => new Date().toISOString();
