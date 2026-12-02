import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDataStore } from './db/store.ts';

const config = loadConfig();
const db = openDataStore(config);
const app = await buildApp(config, db);

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (err) {
  app.log.fatal({ err }, 'No se pudo iniciar el servidor');
  process.exit(1);
}

// Cierre ordenado: PM2 envía SIGINT al reiniciar o detener; se terminan las peticiones en curso
// y se cierra la base de datos (checkpoint del WAL) antes de salir.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    app.log.info({ signal }, 'Cerrando servidor');
    await app.close();
    db.close();
    process.exit(0);
  });
}
