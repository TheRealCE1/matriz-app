import path from 'node:path';
import { z } from 'zod';

// Mensajes de validación en español para toda la API.
z.config(z.locales.es());

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

/** Lista separada por comas → arreglo en minúsculas, sin vacíos. */
const csv = z.string().transform((s) =>
  s
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean),
);

const EnvSchema = z.object({
  // Obligatorias (sin valor por defecto): definen cómo se publica la app y no deben adivinarse.
  NODE_ENV: z.enum(['development', 'production', 'test']),
  // Subpath donde se monta la app, p. ej. "/matriz"; vacío = raíz del dominio.
  BASE_PATH: z
    .string()
    .regex(/^(\/[a-z0-9-]+)*$/, 'Debe ser vacío o como "/matriz" (sin "/" final)'),
  // 'false' | 'true' | IP/CIDR del proxy separadas por coma (recomendado: '127.0.0.1').
  TRUST_PROXY: z
    .string()
    .min(1)
    .transform((v): boolean | string => (v === 'true' ? true : v === 'false' ? false : v)),
  COOKIE_SECURE: bool,

  // Servidor de producción eslv00010. Solo arranca en la máquina que tiene esa IP; en otra, HOST=0.0.0.0.
  HOST: z.string().default('10.239.16.85'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3013),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATA_DIR: z.string().default(path.resolve(import.meta.dirname, '../data')),
  BACKUP_DIR: z.string().optional(),
  FRONTEND_DIST: z.string().default(path.resolve(import.meta.dirname, '../../frontend/dist')),
  CORS_ORIGIN: csv.default([]),
  SESSION_TTL_HOURS: z.coerce.number().positive().max(24).default(8),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).max(480).default(30),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
  SEARCH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
  IMPORT_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(5),
  MAX_IMPORT_MB: z.coerce.number().positive().max(50).default(20),
});

export type Config = z.infer<typeof EnvSchema>;

/**
 * Lee y valida las variables de entorno. Falla al arrancar si falta o es inválida alguna,
 * para no descubrir un error de configuración en producción a media operación.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Configuración inválida en .env:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

export const dbFile = (c: Config) => path.join(c.DATA_DIR, 'matriz.db');
export const backupsDir = (c: Config) => c.BACKUP_DIR ?? path.join(c.DATA_DIR, 'backups');
export const maxImportBytes = (c: Config) => Math.floor(c.MAX_IMPORT_MB * 1024 * 1024);
