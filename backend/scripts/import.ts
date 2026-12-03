// npm run import -- <archivo> — carga la matriz general (.xlsx), las matrices en intranet (.xlsm),
// el historial de certificaciones (.xlsx) o, una sola vez, el employees.json de la versión 1.
// Reimportar el mismo archivo no duplica nada. Queda registrado en la bitácora.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';
import { loadConfig, maxImportBytes } from '../src/config.ts';
import { openDataStore } from '../src/db/store.ts';
import { recordAudit } from '../src/modules/audit/service.ts';
import { importLegacy, importWorkbook, type LegacyData } from '../src/modules/import/importer.ts';

const arg = process.argv[2];
if (!arg) {
  console.error('Uso: npm run import -- <archivo.xlsx | archivo.xlsm | employees.json>');
  process.exit(1);
}
// npm ejecuta el script dentro de backend/; la ruta se resuelve desde donde se invocó.
const file = path.resolve(process.env.INIT_CWD ?? process.cwd(), arg);
const config = loadConfig();
const db = openDataStore(config);
const actor = { id: null, username: `cli:${userInfo().username}`, ip: null };

try {
  if (statSync(file).size > maxImportBytes(config)) {
    throw new Error(`El archivo supera el máximo de ${config.MAX_IMPORT_MB} MB (MAX_IMPORT_MB)`);
  }
  const buf = readFileSync(file);
  const sha256 = createHash('sha256').update(buf).digest('hex');
  const result = file.endsWith('.json')
    ? {
        kind: 'Versión 1',
        counts: importLegacy(db, JSON.parse(buf.toString('utf8')) as LegacyData),
        errors: 0,
        errorRows: [],
      }
    : await importWorkbook(db, buf, { by: actor.username });
  const { kind, counts, errors, errorRows } = result;
  recordAudit(db, actor, 'import', path.basename(file), { sha256, kind, ...counts, errors });
  console.log(`Importación terminada: ${kind}`);
  for (const [label, n] of Object.entries(counts)) console.log(`  ${label}: ${n}`);
  console.log(`  Con error (omitidos): ${errors}`);
  for (const e of errorRows) console.log(`    ${e.where}: ${e.message}`);
} catch (err) {
  const message = (err as Error).message;
  recordAudit(db, actor, 'import_failed', path.basename(file), { message });
  console.error(`Error: ${message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
