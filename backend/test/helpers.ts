import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import supertest from 'supertest';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { openDatabase } from '../src/db/connection.ts';
import { migrate } from '../src/db/migrate.ts';
import { hashPassword } from '../src/modules/auth/password.ts';
import { insertUser } from '../src/modules/users/repository.ts';
import type { Role } from '../src/types.ts';

export const PASSWORD = 'contraseña-segura-123';

/** App aislada: BD en memoria y carpeta de datos temporal. */
export async function makeTestApp(env: Record<string, string> = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    BASE_PATH: '',
    TRUST_PROXY: 'false',
    COOKIE_SECURE: 'false',
    DATA_DIR: mkdtempSync(path.join(tmpdir(), 'matriz-test-')),
    RATE_LIMIT_MAX: '10000',
    LOGIN_RATE_LIMIT_MAX: '10000',
    SEARCH_RATE_LIMIT_MAX: '10000',
    IMPORT_RATE_LIMIT_MAX: '10000',
    ...env,
  });
  const db = openDatabase(':memory:');
  migrate(db);
  const app = await buildApp(config, db);
  await app.ready();
  return { app, db, config, base: config.BASE_PATH };
}

export type TestApp = Awaited<ReturnType<typeof makeTestApp>>;

export async function createUser(t: TestApp, username: string, role: Role, mustChange = false) {
  return insertUser(t.db, {
    username,
    role,
    mustChangePassword: mustChange,
    passwordHash: await hashPassword(PASSWORD),
  });
}

/** Agente con cookies + token CSRF ya obtenido. */
export async function agentWithCsrf(t: TestApp) {
  const agent = supertest.agent(t.app.server);
  const res = await agent.get(`${t.base}/api/auth/csrf`).expect(200);
  return { agent, csrf: res.body.token as string };
}

/** Agente autenticado listo para hacer peticiones de escritura. */
export async function login(t: TestApp, username: string, password = PASSWORD) {
  const { agent, csrf } = await agentWithCsrf(t);
  await agent
    .post(`${t.base}/api/auth/login`)
    .set('x-csrf-token', csrf)
    .send({ username, password })
    .expect(200);
  return { agent, csrf };
}

/** Crea un usuario con ese rol y devuelve su agente autenticado. */
export async function loginAs(t: TestApp, role: Role, username: string = role) {
  await createUser(t, username, role);
  return login(t, username);
}
