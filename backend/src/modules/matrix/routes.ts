import type { FastifyInstance } from 'fastify';
import { lineBody, matrixBody, STAFF } from '../../../../shared/schemas.ts';
import { requireAuth } from '../../plugins/auth.ts';
import { getFilters, getLineOverview, getMatrix } from './service.ts';

/** Catálogo para los filtros y matriz persona × operación. Todos los roles. */
export async function matrixRoutes(app: FastifyInstance) {
  app.get('/filters', { preHandler: requireAuth({ roles: STAFF }) }, async () =>
    getFilters(app.db),
  );
  app.post('/matrix', { preHandler: requireAuth({ roles: STAFF }) }, async (req) =>
    getMatrix(app.db, matrixBody.parse(req.body)),
  );
  app.post('/line', { preHandler: requireAuth({ roles: STAFF }) }, async (req) =>
    getLineOverview(app.db, lineBody.parse(req.body).line),
  );
}
