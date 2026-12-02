import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import csrf from '@fastify/csrf-protection';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cookies limitadas a la app. En la raíz del dominio: prefijo `__Host-` (Path=/, sin Domain).
 * Bajo un subpath: `__Secure-` con Path=BASE_PATH, para que otras apps del mismo host no la reciban.
 */
export const cookiePath = (c: Config) => c.BASE_PATH || '/';
export const cookieName = (base: string, c: Config) =>
  c.COOKIE_SECURE ? `${c.BASE_PATH ? '__Secure-' : '__Host-'}${base}` : base;

/** Registra cabeceras de seguridad, CORS, rate limiting y protección CSRF. */
export async function registerSecurity(app: FastifyInstance) {
  const { config } = app;

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        formAction: ["'self'"],
        // La app no se embebe: portalRH la abre en una pestaña nueva.
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        // qr-scanner decodifica en un worker que crea como blob.
        workerSrc: ["'self'", 'blob:'],
      },
    },
    // Navegadores antiguos sin frame-ancestors: tampoco se puede embeber.
    xFrameOptions: { action: 'deny' },
    // Resto de defaults de helmet: HSTS 1 año, nosniff, Referrer-Policy no-referrer.
  });

  // Sin orígenes configurados no se registra CORS: el navegador bloquea todo cruce de origen.
  if (config.CORS_ORIGIN.length > 0) {
    await app.register(cors, { origin: config.CORS_ORIGIN, credentials: true });
  }

  await app.register(rateLimit, { max: config.RATE_LIMIT_MAX, timeWindow: '1 minute' });

  await app.register(cookie);
  await app.register(csrf, {
    cookieKey: cookieName('matriz_csrf', config),
    cookieOpts: {
      path: cookiePath(config),
      sameSite: 'strict',
      httpOnly: true,
      secure: config.COOKIE_SECURE,
    },
  });

  // Toda petición que modifica datos en la API debe traer el header x-csrf-token válido.
  const api = `${config.BASE_PATH}/api/`;
  app.addHook('onRequest', (req, reply, done) => {
    if (SAFE_METHODS.has(req.method) || !req.url.startsWith(api)) return done();
    app.csrfProtection(req, reply, done);
  });
}
