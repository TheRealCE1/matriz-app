import { all, type Db, nowIso, one, run } from '../../db/connection.ts';
import type { Role } from '../../types.ts';

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: Role;
  must_change_password: number;
  failed_attempts: number;
  locked_until: string | null;
  active: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export const findUserById = (db: Db, id: number) =>
  one<UserRow>(db, 'SELECT * FROM users WHERE id = ?', id);

export const findUserByUsername = (db: Db, username: string) =>
  one<UserRow>(db, 'SELECT * FROM users WHERE username = ?', username);

export const listUsers = (db: Db) => all<UserRow>(db, 'SELECT * FROM users ORDER BY username');

export function insertUser(
  db: Db,
  u: { username: string; passwordHash: string; role: Role; mustChangePassword: boolean },
) {
  return run(
    db,
    'INSERT INTO users (username, password_hash, role, must_change_password) VALUES (?, ?, ?, ?)',
    u.username,
    u.passwordHash,
    u.role,
    u.mustChangePassword ? 1 : 0,
  ).lastId;
}

export function setPassword(db: Db, id: number, passwordHash: string, mustChange: boolean) {
  run(
    db,
    `UPDATE users SET password_hash = ?, must_change_password = ?, failed_attempts = 0,
       locked_until = NULL, updated_at = ? WHERE id = ?`,
    passwordHash,
    mustChange ? 1 : 0,
    nowIso(),
    id,
  );
}

export function setActive(db: Db, id: number, active: boolean) {
  run(db, 'UPDATE users SET active = ?, updated_at = ? WHERE id = ?', active ? 1 : 0, nowIso(), id);
}

export function recordFailedLogin(db: Db, id: number, maxAttempts: number, lockUntil: string) {
  // Al llegar al máximo se bloquea y se reinicia el contador para el siguiente ciclo.
  run(
    db,
    `UPDATE users SET
       locked_until = CASE WHEN failed_attempts + 1 >= ? THEN ? ELSE locked_until END,
       failed_attempts = CASE WHEN failed_attempts + 1 >= ? THEN 0 ELSE failed_attempts + 1 END
     WHERE id = ?`,
    maxAttempts,
    lockUntil,
    maxAttempts,
    id,
  );
}

export function recordSuccessfulLogin(db: Db, id: number) {
  run(
    db,
    'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
    nowIso(),
    id,
  );
}
