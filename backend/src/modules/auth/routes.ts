import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  actorOf,
  clearSessionCookie,
  getSessionToken,
  requireAuth,
  setSessionCookie,
} from '../../plugins/auth.ts';
import { passwordSchema } from './password.ts';
import { changeOwnPassword, login, logout } from './service.ts';

const loginBody = z
  .object({
    username: z.string().trim().min(1).max(60),
    password: z.string().min(1).max(200),
  })
  .strict();

const changePasswordBody = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: passwordSchema,
  })
  .strict();

/** Rutas bajo /api/auth. */
export async function authRoutes(app: FastifyInstance) {
  // Token CSRF para el SPA; también fija la cookie secreta si no existe.
  app.get('/csrf', async (_req, reply) => ({ token: reply.generateCsrf() }));

  app.post(
    '/login',
    { config: { rateLimit: { max: app.config.LOGIN_RATE_LIMIT_MAX, timeWindow: '15 minutes' } } },
    async (req, reply) => {
      const body = loginBody.parse(req.body);
      const { token, expiresAt, user } = await login(app.db, app.config, body, req.ip);
      setSessionCookie(req, reply, token, expiresAt);
      req.log.info({ userId: user.id }, 'Inicio de sesión');
      return { user };
    },
  );

  app.post('/logout', async (req, reply) => {
    logout(app.db, getSessionToken(req));
    clearSessionCookie(req, reply);
    return reply.status(204).send();
  });

  app.get(
    '/me',
    { preHandler: requireAuth({ allowPendingPasswordChange: true }) },
    async (req) => ({
      user: req.user,
    }),
  );

  app.post(
    '/change-password',
    { preHandler: requireAuth({ allowPendingPasswordChange: true }) },
    async (req, reply) => {
      const body = changePasswordBody.parse(req.body);
      await changeOwnPassword(app.db, actorOf(req), getSessionToken(req) ?? '', body);
      return reply.status(204).send();
    },
  );
}
