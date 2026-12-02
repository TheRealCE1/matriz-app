import type { FastifyInstance } from 'fastify';
import { matrixBody } from '../../../../shared/schemas.ts';
import { requireAuth } from '../../plugins/auth.ts';
import { getFilters, getMatrix } from './service.ts';

/** Catálogo para los filtros y matriz persona × operación. Todos los roles. */
export async function matrixRoutes(app: FastifyInstance) {
  app.get('/filters', { preHandler: requireAuth() }, async () => getFilters(app.db));
  app.post('/matrix', { preHandler: requireAuth() }, async (req) =>
    getMatrix(app.db, matrixBody.parse(req.body)),
  );
}
