import type { FastifyInstance } from 'fastify';
import { certificationsBody, newCertificationBody, STAFF } from '../../../../shared/schemas.ts';
import { actorOf, requireAuth } from '../../plugins/auth.ts';
import { recordAudit } from '../audit/service.ts';
import { createCertification, listCertifications, summarize } from './service.ts';

/** /api/certifications — consulta: todos los roles; registro: supervisor y admin. */
export async function certificationRoutes(app: FastifyInstance) {
  app.post('/query', { preHandler: requireAuth({ roles: STAFF }) }, async (req) =>
    listCertifications(app.db, certificationsBody.parse(req.body)),
  );

  app.post('/summary', { preHandler: requireAuth({ roles: STAFF }) }, async (req) =>
    summarize(app.db, certificationsBody.parse(req.body)),
  );

  app.post(
    '/',
    { preHandler: requireAuth({ roles: ['admin', 'supervisor'] }) },
    async (req, reply) => {
      const body = newCertificationBody.parse(req.body);
      const id = createCertification(app.db, body);
      recordAudit(app.db, actorOf(req), 'certification_create', String(id), {
        employee: body.employee,
        code: body.code,
        level: body.level,
      });
      return reply.code(201).send({ id });
    },
  );
}
