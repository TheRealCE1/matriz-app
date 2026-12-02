import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  createUserBody,
  resetPasswordBody,
  type Role,
  updateUserBody,
  type UserItem,
} from '../../../../shared/schemas.ts';
import { count, type Db, nowIso, run } from '../../db/connection.ts';
import { HttpError } from '../../lib/errors.ts';
import { actorOf, requireAuth } from '../../plugins/auth.ts';
import { recordAudit } from '../audit/service.ts';
import { hashPassword } from '../auth/password.ts';
import { deleteUserSessions } from '../auth/repository.ts';
import {
  findUserById,
  findUserByUsername,
  insertUser,
  listUsers,
  setPassword,
  type UserRow,
} from './repository.ts';

const idParam = z.object({ id: z.coerce.number().int().positive() });

const activeAdmins = (db: Db) =>
  count(db, "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1");

/** Evita que Smart Factory se quede sin acceso: ni a sí mismo ni al último admin activo. */
function guardAdminAccess(
  db: Db,
  target: UserRow,
  actorId: number,
  next: { role: Role; active: boolean } | null,
) {
  const losesAdmin = next === null || next.role !== 'admin' || !next.active;
  if (!losesAdmin) return;
  if (target.id === actorId) {
    throw new HttpError(
      409,
      'No puedes quitarte tu propio acceso de Smart Factory',
      'SELF_LOCKOUT',
    );
  }
  if (target.role === 'admin' && target.active === 1 && activeAdmins(db) <= 1) {
    throw new HttpError(409, 'Debe quedar al menos un usuario Smart Factory activo', 'LAST_ADMIN');
  }
}

function loadUser(db: Db, id: number) {
  const u = findUserById(db, id);
  if (!u) throw new HttpError(404, 'Usuario no encontrado', 'NOT_FOUND');
  return u;
}

/** /api/admin/users — solo Smart Factory: alta, edición, restablecer contraseña y baja. */
export async function userRoutes(app: FastifyInstance) {
  const db = app.db;
  app.addHook('preHandler', requireAuth({ roles: ['admin'] }));

  app.get('/', async () => ({
    items: listUsers(db).map((u): UserItem => ({
      id: u.id,
      username: u.username,
      role: u.role,
      active: u.active === 1,
      mustChangePassword: u.must_change_password === 1,
      lastLoginAt: u.last_login_at,
      createdAt: u.created_at,
    })),
  }));

  app.post('/', async (req, reply) => {
    const body = createUserBody.parse(req.body);
    if (findUserByUsername(db, body.username)) {
      throw new HttpError(409, `El usuario "${body.username}" ya existe`, 'USER_EXISTS');
    }
    const id = insertUser(db, {
      username: body.username,
      passwordHash: await hashPassword(body.password),
      role: body.role,
      mustChangePassword: true,
    });
    recordAudit(db, actorOf(req), 'create_user', body.username, { role: body.role });
    return reply.code(201).send({ id });
  });

  /** Cambia rol y/o estado. Al desactivar se cierran sus sesiones al instante. */
  app.put('/:id', async (req) => {
    const actor = actorOf(req);
    const target = loadUser(db, idParam.parse(req.params).id);
    const body = updateUserBody.parse(req.body);
    guardAdminAccess(db, target, actor.id, body);
    run(
      db,
      'UPDATE users SET role = ?, active = ?, updated_at = ? WHERE id = ?',
      body.role,
      body.active ? 1 : 0,
      nowIso(),
      target.id,
    );
    if (!body.active) deleteUserSessions(db, target.id);
    recordAudit(db, actor, 'user_update', target.username, {
      role: body.role,
      active: body.active,
    });
    return { ok: true };
  });

  /** Nueva contraseña TEMPORAL: desbloquea la cuenta, cierra sus sesiones y obliga a cambiarla. */
  app.post('/:id/reset-password', async (req) => {
    const target = loadUser(db, idParam.parse(req.params).id);
    const { password } = resetPasswordBody.parse(req.body);
    setPassword(db, target.id, await hashPassword(password), true);
    deleteUserSessions(db, target.id);
    recordAudit(db, actorOf(req), 'user_reset_password', target.username);
    return { ok: true };
  });

  /** Baja definitiva; la bitácora conserva su nombre de usuario. */
  app.delete('/:id', async (req) => {
    const actor = actorOf(req);
    const target = loadUser(db, idParam.parse(req.params).id);
    guardAdminAccess(db, target, actor.id, null);
    run(db, 'DELETE FROM users WHERE id = ?', target.id); // sus sesiones de login se borran en cascada
    recordAudit(db, actor, 'user_delete', target.username, { role: target.role });
    return { ok: true };
  });
}
