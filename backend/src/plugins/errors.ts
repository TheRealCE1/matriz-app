import type { FastifyError, FastifyInstance } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../lib/errors.ts';

// Códigos extendidos de SQLite (https://sqlite.org/rescode.html).
const SQLITE_UNIQUE = new Set([2067, 1555]);
const SQLITE_FOREIGN_KEY = 787;

type SqliteError = Error & { code?: string; errcode?: number };

/**
 * Manejador central: convierte errores conocidos en `{ error: { code, message } }`
 * y nunca devuelve stack traces ni mensajes internos de errores 5xx.
 */
export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError | SqliteError, req, reply) => {
    if (err instanceof z.ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Datos inválidos',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
    }
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message } });
    }
    const sqlite = err as SqliteError;
    if (sqlite.code === 'ERR_SQLITE_ERROR' && sqlite.errcode !== undefined) {
      if (SQLITE_UNIQUE.has(sqlite.errcode)) {
        return reply.status(409).send({
          error: { code: 'CONFLICT', message: 'El registro ya existe' },
        });
      }
      if (sqlite.errcode === SQLITE_FOREIGN_KEY) {
        return reply.status(409).send({
          error: { code: 'IN_USE', message: 'El registro está relacionado con otros datos' },
        });
      }
    }
    // Errores de plugins (rate limit 429, CSRF 403, multipart 413, JSON mal formado 400…).
    const status = (err as FastifyError).statusCode ?? 500;
    if (status < 500) {
      const code = (err as FastifyError).code ?? 'ERROR';
      const message =
        status === 429
          ? 'Demasiadas solicitudes; espera un momento e intenta de nuevo'
          : status === 413
            ? 'El archivo o la solicitud excede el tamaño permitido'
            : code.startsWith('FST_CSRF')
              ? 'Token de seguridad inválido o expirado; recarga la página'
              : err.message;
      return reply.status(status).send({ error: { code, message } });
    }
    req.log.error({ err }, 'Error no controlado');
    return reply
      .status(500)
      .send({ error: { code: 'INTERNAL', message: 'Error interno del servidor' } });
  });
}
