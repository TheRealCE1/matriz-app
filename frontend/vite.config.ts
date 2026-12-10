import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import pkg from './package.json' with { type: 'json' };

// En desarrollo Vite reenvía /api al servidor para trabajar en el mismo origen
// (las cookies SameSite=Strict y la CSP funcionan igual que en producción).
// IP y puerto salen de backend/.env, los mismos que usa el servidor (10.239.16.85:3013 por defecto).
// A 0.0.0.0 no se puede conectar en Windows: significa "esta PC", así que se usa 127.0.0.1.
const env = loadEnv('', path.resolve(import.meta.dirname, '../backend'), '');
const host = env.HOST === '0.0.0.0' ? '127.0.0.1' : env.HOST || '10.239.16.85';
const server = `http://${host}:${env.PORT || 3013}`;

export default defineConfig({
  plugins: [react()],
  // Rutas relativas: el servidor fija <base href> según BASE_PATH, así el mismo build sirve
  // en la raíz o bajo cualquier subpath (p. ej. /matriz/) sin recompilar.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5174, proxy: { '/api': server } },
  build: { sourcemap: false },
});
