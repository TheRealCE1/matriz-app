import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { STAFF } from '../../../../shared/schemas.ts';
import { maxImportBytes } from '../../config.ts';
import { HttpError } from '../../lib/errors.ts';
import { actorOf, requireAuth } from '../../plugins/auth.ts';
import { recordAudit } from '../audit/service.ts';
import { importWorkbook } from './importer.ts';

/** Nombre del archivo solo para la bitácora: sin rutas ni caracteres de control, máx. 120. */
const safeName = (name: string) =>
  (name.split(/[\\/]/).pop() ?? '').replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 120) ||
  'archivo';

/**
 * POST /api/admin/import — multipart, campo `file`. Smart Factory y RH.
 * El archivo se procesa en memoria: nunca se escribe a disco ni se sirve de vuelta.
 */
export async function importRoutes(app: FastifyInstance) {
  const max = maxImportBytes(app.config);
  app.post(
    '/',
    {
      preHandler: requireAuth({ roles: STAFF }),
      config: { rateLimit: { max: app.config.IMPORT_RATE_LIMIT_MAX, timeWindow: '1 hour' } },
    },
    async (req) => {
      const actor = actorOf(req);
      // Se lee 1 byte de más: busboy puede recortar al límite sin marcar el archivo como truncado.
      const file = await req.file({ limits: { fileSize: max + 1, files: 1, fields: 0 } });
      if (!file) throw new HttpError(400, 'No se recibió ningún archivo', 'NO_FILE');
      const name = safeName(file.filename);
      const buf = await file.toBuffer();
      if (buf.length > max || file.file.truncated) {
        throw new HttpError(
          413,
          `El archivo supera el máximo de ${app.config.MAX_IMPORT_MB} MB`,
          'FILE_TOO_LARGE',
        );
      }
      const sha256 = createHash('sha256').update(buf).digest('hex');
      try {
        // ?preview=1: el headcount solo se revisa; los demás archivos se aplican siempre.
        const apply = (req.query as { preview?: string }).preview !== '1';
        const summary = await importWorkbook(app.db, buf, { by: actor.username, apply });
        const { kind, counts, errors } = summary;
        if (!summary.pending) {
          recordAudit(app.db, actor, 'import', name, { sha256, kind, ...counts, errors });
        }
        return summary;
      } catch (err) {
        const message = err instanceof HttpError ? err.message : 'Error interno';
        recordAudit(app.db, actor, 'import_failed', name, { sha256, bytes: buf.length, message });
        throw err;
      }
    },
  );
}
