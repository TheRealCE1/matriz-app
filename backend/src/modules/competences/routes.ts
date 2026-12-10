import type { FastifyInstance } from 'fastify';
import { competenceBody, planBody, STAFF } from '../../../../shared/schemas.ts';
import { requireAuth } from '../../plugins/auth.ts';
import { getCompetences, getPlan } from './service.ts';

/** Matriz de competencias y plan anual. POST: el nombre buscado no queda en URLs ni logs. */
export async function competenceRoutes(app: FastifyInstance) {
  app.post('/', { preHandler: requireAuth({ roles: STAFF }) }, async (req) =>
    getCompetences(app.db, competenceBody.parse(req.body)),
  );
  app.post('/plan', { preHandler: requireAuth({ roles: STAFF }) }, async (req) =>
    getPlan(app.db, planBody.parse(req.body)),
  );
}
