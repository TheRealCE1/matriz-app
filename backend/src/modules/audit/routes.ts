import type { FastifyInstance } from 'fastify';
import { auditQuery } from '../../../../shared/schemas.ts';
import { requireAuth } from '../../plugins/auth.ts';
import { listAudit } from './service.ts';

/** GET /api/admin/audit — solo admin. Solo lectura: la bitácora no se edita ni se borra. */
export async function auditRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: requireAuth({ roles: ['admin'] }) }, async (req) => {
    const q = auditQuery.parse(req.query);
    const result = listAudit(app.db, {
      ...(q.action ? { action: q.action } : {}),
      limit: q.pageSize,
      offset: (q.page - 1) * q.pageSize,
    });
    return { ...result, page: q.page, pageSize: q.pageSize };
  });
}
