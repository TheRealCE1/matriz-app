import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { type Config, maxImportBytes } from './config.ts';
import type { Db } from './db/connection.ts';
import { auditRoutes } from './modules/audit/routes.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { certificationRoutes } from './modules/certifications/routes.ts';
import { competenceRoutes } from './modules/competences/routes.ts';
import { importRoutes } from './modules/import/routes.ts';
import { matrixRoutes } from './modules/matrix/routes.ts';
import { peopleRoutes } from './modules/people/routes.ts';
import { userRoutes } from './modules/users/routes.ts';
import { registerErrorHandler } from './plugins/errors.ts';
import { registerSecurity } from './plugins/security.ts';
import './types.ts';

/**
 * Construye la instancia de Fastify sin escuchar en ningún puerto (las pruebas la usan directo).
 * Todo cuelga de BASE_PATH (p. ej. /matriz) para publicarse bajo un subpath del proxy.
 */
export async function buildApp(config: Config, db: Db) {
  const app = Fastify({
    logger:
      config.NODE_ENV === 'test'
        ? false
        : {
            level: config.LOG_LEVEL,
            // Fastify no registra headers ni bodies; la búsqueda va por POST, así que ningún
            // nombre de persona llega a los logs. Defensa en profundidad para lo demás:
            redact: {
              paths: [
                'req.headers.cookie',
                'req.headers.authorization',
                'req.headers["x-csrf-token"]',
                'res.headers["set-cookie"]',
                '*.password',
                '*.currentPassword',
                '*.newPassword',
              ],
              censor: '[REDACTED]',
            },
          },
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 100 * 1024,
  });

  app.decorate('db', db);
  app.decorate('config', config);
  app.decorateRequest('user', null);

  registerErrorHandler(app);
  await registerSecurity(app);
  await app.register(multipart, {
    limits: { fileSize: maxImportBytes(config) + 1, files: 1, fields: 0, parts: 1 },
  });

  const base = config.BASE_PATH;
  // Las respuestas de la API llevan datos personales: el navegador y los proxies no las guardan.
  app.addHook('onSend', async (req, reply) => {
    if (req.url.startsWith(`${base}/api/`)) reply.header('Cache-Control', 'no-store');
  });
  app.get(`${base}/health`, async () => ({ status: 'ok' }));
  await app.register(authRoutes, { prefix: `${base}/api/auth` });
  await app.register(peopleRoutes, { prefix: `${base}/api` });
  await app.register(matrixRoutes, { prefix: `${base}/api` });
  await app.register(certificationRoutes, { prefix: `${base}/api/certifications` });
  await app.register(competenceRoutes, { prefix: `${base}/api/competences` });
  await app.register(importRoutes, { prefix: `${base}/api/admin/import` });
  await app.register(auditRoutes, { prefix: `${base}/api/admin/audit` });
  await app.register(userRoutes, { prefix: `${base}/api/admin/users` });

  // En producción el mismo proceso sirve el build del frontend (un solo puerto).
  const indexFile = path.join(config.FRONTEND_DIST, 'index.html');
  const serveFrontend = existsSync(indexFile) && config.NODE_ENV !== 'test';
  // El build usa rutas relativas; <base href> se ajusta aquí al BASE_PATH configurado.
  const indexHtml = serveFrontend
    ? readFileSync(indexFile, 'utf8').replace('<base href="/" />', `<base href="${base}/" />`)
    : '';
  const sendIndex = (_req: FastifyRequest, reply: FastifyReply) =>
    reply.header('Cache-Control', 'no-cache').type('text/html; charset=utf-8').send(indexHtml);
  if (serveFrontend) {
    app.get(`${base}/`, sendIndex);
    if (base) app.get(base, (_req, reply) => reply.redirect(`${base}/`));
    await app.register(fastifyStatic, {
      root: config.FRONTEND_DIST,
      prefix: `${base}/`,
      index: false,
      // index.html solo se sirve transformado (con <base href> correcto), nunca tal cual.
      allowedPath: (p) => p !== '/index.html',
      setHeaders: (reply, filePath) => {
        // Los assets de Vite llevan hash en el nombre: se pueden cachear para siempre.
        reply.header(
          'Cache-Control',
          /[\\/]assets[\\/]/.test(filePath) ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    });
  }

  app.setNotFoundHandler((req, reply) => {
    // Rutas del SPA (/personas/…, /admin/…) devuelven index.html; la API devuelve 404 JSON.
    const inApp = req.url === base || req.url.startsWith(`${base}/`);
    if (serveFrontend && req.method === 'GET' && inApp && !req.url.startsWith(`${base}/api/`)) {
      return sendIndex(req, reply);
    }
    return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } });
  });

  return app;
}
