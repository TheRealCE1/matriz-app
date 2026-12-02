import { all, count, type Db, run } from '../../db/connection.ts';
import type { AuditAction, AuditItem } from '../../../../shared/schemas.ts';
import type { Actor } from '../../types.ts';

/**
 * Registra en la bitácora (solo inserción; la BD rechaza UPDATE/DELETE).
 * `target` y `detail` nunca deben llevar nombres de personas (LFPDPPP: minimización).
 */
export function recordAudit(
  db: Db,
  actor: Actor,
  action: AuditAction,
  target: string | null = null,
  detail: Record<string, unknown> | null = null,
) {
  run(
    db,
    'INSERT INTO audit_log (user_id, username, action, target, detail_json, ip) VALUES (?, ?, ?, ?, ?, ?)',
    actor.id,
    actor.username,
    action,
    target,
    detail ? JSON.stringify(detail) : null,
    actor.ip,
  );
}

interface AuditRow {
  id: number;
  username: string;
  action: string;
  target: string | null;
  detail_json: string | null;
  ip: string | null;
  created_at: string;
}

export function listAudit(db: Db, opts: { action?: string; limit: number; offset: number }) {
  const where = opts.action ? 'WHERE action = ?' : '';
  const filter = opts.action ? [opts.action] : [];
  const rows = all<AuditRow>(
    db,
    `SELECT id, username, action, target, detail_json, ip, created_at
     FROM audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    ...filter,
    opts.limit,
    opts.offset,
  );
  return {
    total: count(db, `SELECT COUNT(*) AS n FROM audit_log ${where}`, ...filter),
    items: rows.map((r): AuditItem => ({
      id: r.id,
      username: r.username,
      action: r.action as AuditAction,
      target: r.target,
      detail: r.detail_json ? (JSON.parse(r.detail_json) as unknown) : null,
      ip: r.ip,
      createdAt: r.created_at,
    })),
  };
}
