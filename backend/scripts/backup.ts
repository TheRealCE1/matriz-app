// npm run backup — copia consistente de la BD (API de backup de SQLite, segura con el servidor
// en marcha) en <BACKUP_DIR>/AAAA-MM-DD_HHmmss/.
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { backupsDir, dbFile, loadConfig } from '../src/config.ts';

const config = loadConfig();
if (!existsSync(dbFile(config))) {
  console.error(`No existe la base de datos en ${dbFile(config)}`);
  process.exit(1);
}

const d = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const dest = path.join(backupsDir(config), stamp);
mkdirSync(dest, { recursive: true });

const source = new DatabaseSync(dbFile(config), { readOnly: true });
const target = path.join(dest, 'matriz.db');
await backup(source, target);
source.close();

// Verifica que la copia sea legible e íntegra antes de darla por buena.
const copy = new DatabaseSync(target, { readOnly: true });
const { integrity_check } = copy.prepare('PRAGMA integrity_check').get() as {
  integrity_check: string;
};
copy.close();
if (integrity_check !== 'ok') {
  console.error(`La copia no pasó integrity_check: ${integrity_check}`);
  process.exit(1);
}
console.log(`Respaldo creado en ${dest}`);
