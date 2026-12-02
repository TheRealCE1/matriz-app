import { mkdirSync } from 'node:fs';
import { type Config, dbFile } from '../config.ts';
import { type Db, openDatabase } from './connection.ts';
import { migrate } from './migrate.ts';

/** Crea la carpeta de datos, abre la BD y aplica migraciones pendientes. */
export function openDataStore(config: Config): Db {
  mkdirSync(config.DATA_DIR, { recursive: true });
  const db = openDatabase(dbFile(config));
  migrate(db);
  return db;
}
