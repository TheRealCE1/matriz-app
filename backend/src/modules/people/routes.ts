import type { FastifyInstance } from 'fastify';
import { employeeParam, personBody, searchBody } from '../../../../shared/schemas.ts';
import { actorOf, requireAuth } from '../../plugins/auth.ts';
import { recordAudit } from '../audit/service.ts';
import { getPerson, maskQuery, searchPeople, updatePerson } from './service.ts';

/** POST /api/search, GET /api/people/:id — todos los roles. PUT — supervisor y admin. */
export async function peopleRoutes(app: FastifyInstance) {
  app.post(
    '/search',
    {
      preHandler: requireAuth(),
      config: { rateLimit: { max: app.config.SEARCH_RATE_LIMIT_MAX, timeWindow: '1 minute' } },
    },
    async (req) => {
      const body = searchBody.parse(req.body);
      const result = searchPeople(app.db, body);
      recordAudit(app.db, actorOf(req), 'search', null, {
        q: maskQuery(body.q),
        page: body.page,
        results: result.total,
      });
      return result;
    },
  );

  app.get('/people/:id', { preHandler: requireAuth() }, async (req) => {
    const { id } = employeeParam.parse(req.params);
    const record = getPerson(app.db, id);
    recordAudit(app.db, actorOf(req), 'view_person', id);
    return record;
  });

  app.put(
    '/people/:id',
    { preHandler: requireAuth({ roles: ['admin', 'supervisor'] }) },
    async (req) => {
      const { id } = employeeParam.parse(req.params);
      const actor = actorOf(req);
      const levels = updatePerson(app.db, id, personBody.parse(req.body), actor.username);
      recordAudit(app.db, actor, 'person_update', id, { levels });
      return getPerson(app.db, id);
    },
  );
}
