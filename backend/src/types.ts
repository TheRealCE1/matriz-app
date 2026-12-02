import type { Config } from './config.ts';
import type { Db } from './db/connection.ts';

import type { SessionUser } from '../../shared/schemas.ts';

export type { Role, SessionUser } from '../../shared/schemas.ts';

/** Quién hace algo; se pasa a los servicios para la bitácora. `id` es null para la CLI. */
export interface Actor {
  id: number | null;
  username: string;
  ip: string | null;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: Config;
  }
  interface FastifyRequest {
    user: SessionUser | null;
  }
}
