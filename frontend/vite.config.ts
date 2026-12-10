import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import pkg from './package.json' with { type: 'json' };

// En desarrollo Vite reenvía /api al servidor para trabajar en el mismo origen
// (las cookies SameSite=Strict y la CSP funcionan igual que en producción).
// El puerto sale de backend/.env, el mismo que usa el servidor.
const server = `http://127.0.0.1:${loadEnv('', path.resolve(import.meta.dirname, '../backend'), '').PORT || 3001}`;

export default defineConfig({
  plugins: [react()],
  // Rutas relativas: el servidor fija <base href> según BASE_PATH, así el mismo build sirve
  // en la raíz o bajo cualquier subpath (p. ej. /matriz/) sin recompilar.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5174, proxy: { '/api': server } },
  build: { sourcemap: false },
});
