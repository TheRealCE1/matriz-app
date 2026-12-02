import { type Db, nowIso, one, run } from '../../db/connection.ts';
import type { UserRow } from '../users/repository.ts';

export function insertSession(db: Db, tokenHash: string, userId: number, expiresAt: string) {
  run(
    db,
    'INSERT INTO sessions (token_hash, user_id, expires_at, last_seen_at) VALUES (?, ?, ?, ?)',
    tokenHash,
    userId,
    expiresAt,
    nowIso(),
  );
}

/** Usuario activo dueño de una sesión vigente (ni expirada ni inactiva desde `idleSince`). */
export const findUserBySession = (db: Db, tokenHash: string, idleSince: string) =>
  one<UserRow & { last_seen_at: string }>(
    db,
    `SELECT u.*, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND s.last_seen_at > ? AND u.active = 1`,
    tokenHash,
    nowIso(),
    idleSince,
  );

export const touchSession = (db: Db, tokenHash: string) =>
  run(db, 'UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?', nowIso(), tokenHash);

export const deleteSession = (db: Db, tokenHash: string) =>
  run(db, 'DELETE FROM sessions WHERE token_hash = ?', tokenHash);

export const deleteUserSessions = (db: Db, userId: number, exceptTokenHash = '') =>
  run(db, 'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', userId, exceptTokenHash);

export const deleteExpiredSessions = (db: Db, idleSince: string) =>
  run(db, 'DELETE FROM sessions WHERE expires_at <= ? OR last_seen_at <= ?', nowIso(), idleSince);
