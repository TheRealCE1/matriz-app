// npm run migrate — aplica migraciones pendientes (el servidor también lo hace al arrancar).
import { loadConfig } from '../src/config.ts';
import { openDataStore } from '../src/db/store.ts';

const db = openDataStore(loadConfig());
const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
console.log(`Esquema en la versión ${user_version}`);
db.close();
