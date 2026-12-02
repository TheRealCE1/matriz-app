import type { FastifyReply, FastifyRequest } from 'fastify';
import { HttpError } from '../lib/errors.ts';
import { getSessionUser } from '../modules/auth/service.ts';
import type { Actor, Role } from '../types.ts';
import { cookieName, cookiePath } from './security.ts';

export const sessionCookie = (req: FastifyRequest) => cookieName('matriz_sid', req.server.config);

export const getSessionToken = (req: FastifyRequest) => req.cookies[sessionCookie(req)];

const cookieOpts = (req: FastifyRequest) => ({
  path: cookiePath(req.server.config),
  httpOnly: true,
  secure: req.server.config.COOKIE_SECURE,
  sameSite: 'strict' as const,
});

export function setSessionCookie(
  req: FastifyRequest,
  reply: FastifyReply,
  token: string,
  expires: Date,
) {
  reply.setCookie(sessionCookie(req), token, { ...cookieOpts(req), expires });
}

export function clearSessionCookie(req: FastifyRequest, reply: FastifyReply) {
  reply.clearCookie(sessionCookie(req), cookieOpts(req));
}

/**
 * preHandler que exige sesión válida y, opcionalmente, uno de los roles dados. TODAS las rutas
 * de datos lo usan: el frontend solo oculta botones, la autorización real ocurre aquí.
 * Mientras el usuario deba cambiar su contraseña solo pasa por rutas con
 * `allowPendingPasswordChange` (me, logout, change-password).
 */
export function requireAuth(opts: { roles?: Role[]; allowPendingPasswordChange?: boolean } = {}) {
  return async (req: FastifyRequest) => {
    const user = getSessionUser(req.server.db, req.server.config, getSessionToken(req));
    if (!user) throw new HttpError(401, 'Inicia sesión para continuar', 'UNAUTHENTICATED');
    if (user.mustChangePassword && !opts.allowPendingPasswordChange) {
      throw new HttpError(
        403,
        'Debes cambiar tu contraseña antes de continuar',
        'PASSWORD_CHANGE_REQUIRED',
      );
    }
    if (opts.roles && !opts.roles.includes(user.role)) {
      throw new HttpError(403, 'No tienes permiso para esta acción', 'FORBIDDEN');
    }
    req.user = user;
  };
}

/** Actor para la bitácora; solo válido después de `requireAuth`. */
export function actorOf(req: FastifyRequest): Actor & { id: number } {
  if (!req.user) throw new HttpError(401, 'Inicia sesión para continuar', 'UNAUTHENTICATED');
  return { id: req.user.id, username: req.user.username, ip: req.ip };
}
