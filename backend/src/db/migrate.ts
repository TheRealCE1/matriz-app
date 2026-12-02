import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { type Db, transaction } from './connection.ts';

export const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../migrations');

/**
 * Aplica en orden los archivos `NNN_nombre.sql` cuyo número sea mayor que
 * `PRAGMA user_version`. Cada migración corre en su propia transacción.
 * @returns versión final del esquema.
 */
export function migrate(db: Db, dir = MIGRATIONS_DIR): number {
  let version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  const files = readdirSync(dir)
    .filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f))
    .sort();
  for (const file of files) {
    const v = Number(file.slice(0, 3));
    if (v <= version) continue;
    const sql = readFileSync(path.join(dir, file), 'utf8');
    transaction(db, () => {
      db.exec(sql);
      // v es un entero validado por la regex; PRAGMA no admite parámetros enlazados.
      db.exec(`PRAGMA user_version = ${v}`);
    });
    version = v;
  }
  return version;
}
