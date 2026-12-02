import { createHash, randomBytes } from 'node:crypto';
import type { Config } from '../../config.ts';
import { type Db, nowIso } from '../../db/connection.ts';
import { HttpError } from '../../lib/errors.ts';
import type { Actor, SessionUser } from '../../types.ts';
import { recordAudit } from '../audit/service.ts';
import {
  findUserById,
  findUserByUsername,
  recordFailedLogin,
  recordSuccessfulLogin,
  setPassword,
  type UserRow,
} from '../users/repository.ts';
import { getDummyHash, hashPassword, verifyPassword } from './password.ts';
import {
  deleteExpiredSessions,
  deleteSession,
  deleteUserSessions,
  findUserBySession,
  insertSession,
  touchSession,
} from './repository.ts';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const idleSince = (config: Config) =>
  new Date(Date.now() - config.SESSION_IDLE_MINUTES * 60_000).toISOString();

export const toSessionUser = (u: UserRow): SessionUser => ({
  id: u.id,
  username: u.username,
  role: u.role,
  mustChangePassword: u.must_change_password === 1,
});

const INVALID = () => new HttpError(401, 'Usuario o contraseña incorrectos', 'INVALID_CREDENTIALS');

/**
 * Valida credenciales, aplica el bloqueo temporal por intentos fallidos y crea una sesión.
 * @returns el token en claro (solo viaja en la cookie) y el usuario.
 */
export async function login(
  db: Db,
  config: Config,
  input: { username: string; password: string },
  ip: string,
) {
  const user = findUserByUsername(db, input.username);
  if (!user || user.active !== 1) {
    await verifyPassword(await getDummyHash(), input.password);
    throw INVALID();
  }
  if (user.locked_until && user.locked_until > nowIso()) {
    throw new HttpError(
      423,
      'Cuenta bloqueada temporalmente por intentos fallidos. Intenta más tarde.',
      'ACCOUNT_LOCKED',
    );
  }
  const actor: Actor = { id: user.id, username: user.username, ip };
  if (!(await verifyPassword(user.password_hash, input.password))) {
    const lockUntil = new Date(Date.now() + config.LOGIN_LOCK_MINUTES * 60_000).toISOString();
    recordFailedLogin(db, user.id, config.LOGIN_MAX_ATTEMPTS, lockUntil);
    recordAudit(db, actor, 'login_failed');
    throw INVALID();
  }

  recordSuccessfulLogin(db, user.id);
  deleteExpiredSessions(db, idleSince(config));
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.SESSION_TTL_HOURS * 3_600_000);
  insertSession(db, hashToken(token), user.id, expiresAt.toISOString());
  recordAudit(db, actor, 'login');
  return { token, expiresAt, user: toSessionUser(user) };
}

export function logout(db: Db, token: string | undefined) {
  if (token) deleteSession(db, hashToken(token));
}

/**
 * Usuario de una sesión vigente. Cada uso renueva la inactividad; se escribe como mucho una vez
 * por minuto para no generar una escritura en SQLite por cada petición.
 */
export function getSessionUser(
  db: Db,
  config: Config,
  token: string | undefined,
): SessionUser | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const user = findUserBySession(db, tokenHash, idleSince(config));
  if (!user) return null;
  if (Date.parse(user.last_seen_at) < Date.now() - 60_000) touchSession(db, tokenHash);
  return toSessionUser(user);
}

/** Cambio de contraseña propio: exige la actual y cierra las demás sesiones del usuario. */
export async function changeOwnPassword(
  db: Db,
  actor: Actor & { id: number },
  currentToken: string,
  input: { currentPassword: string; newPassword: string },
) {
  const user = findUserById(db, actor.id);
  if (!user || !(await verifyPassword(user.password_hash, input.currentPassword))) {
    throw new HttpError(400, 'La contraseña actual no es correcta', 'INVALID_PASSWORD');
  }
  if (input.currentPassword === input.newPassword) {
    throw new HttpError(400, 'La nueva contraseña debe ser distinta a la actual', 'SAME_PASSWORD');
  }
  setPassword(db, user.id, await hashPassword(input.newPassword), false);
  deleteUserSessions(db, user.id, hashToken(currentToken));
  recordAudit(db, actor, 'change_password');
}
