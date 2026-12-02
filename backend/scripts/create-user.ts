// Alta y mantenimiento de usuarios por consola (también hay pantalla de usuarios).
//   npm run create-user -- --role consulta     → crea un usuario de consulta (solo lectura)
//   npm run create-user -- --role supervisor   → registra certificaciones y edita perfiles
//   npm run create-user -- --role admin        → crea un administrador
//   npm run create-user -- --reset             → nueva contraseña temporal y desbloqueo
//   npm run create-user -- --disable           → desactiva al usuario y cierra sus sesiones
// La contraseña es TEMPORAL: el usuario debe cambiarla en su primer inicio de sesión.
// Sin terminal interactiva lee MATRIZ_USERNAME y MATRIZ_PASSWORD.
// Nunca guardes esas variables en .env de forma permanente.
import { createInterface } from 'node:readline/promises';
import { ROLES } from '../../shared/schemas.ts';
import { loadConfig } from '../src/config.ts';
import { openDataStore } from '../src/db/store.ts';
import { hashPassword, passwordSchema } from '../src/modules/auth/password.ts';
import { deleteUserSessions } from '../src/modules/auth/repository.ts';
import {
  findUserByUsername,
  insertUser,
  setActive,
  setPassword,
} from '../src/modules/users/repository.ts';
import type { Role } from '../src/types.ts';

/** Lee una línea sin mostrar lo que se escribe. */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const done = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      stdout.write('\n');
    };
    const onData = (chunk: string) => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n') return (done(), resolve(value));
        if (c === '\u0003') return (done(), reject(new Error('Cancelado')));
        value = c === '\u007f' || c === '\b' ? value.slice(0, -1) : value + c;
      }
    };
    stdin.on('data', onData);
  });
}

async function readCredentials() {
  const envUser = process.env.MATRIZ_USERNAME;
  const envPass = process.env.MATRIZ_PASSWORD;
  if (envUser && envPass) return { username: envUser.trim(), password: envPass };
  if (!process.stdin.isTTY) {
    throw new Error('Sin terminal interactiva: define MATRIZ_USERNAME y MATRIZ_PASSWORD');
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const username = (await rl.question('Usuario: ')).trim();
  rl.close();
  const password = await askHidden('Contraseña temporal (mín. 12 caracteres): ');
  const confirm = await askHidden('Confirma la contraseña: ');
  if (password !== confirm) throw new Error('Las contraseñas no coinciden');
  return { username, password };
}

const args = process.argv.slice(2);
const roleArg = args[args.indexOf('--role') + 1];
const db = openDataStore(loadConfig());
try {
  if (args.includes('--disable')) {
    const username = process.env.MATRIZ_USERNAME?.trim() ?? (await askUsername());
    const user = findUserByUsername(db, username);
    if (!user) throw new Error(`No existe el usuario "${username}"`);
    setActive(db, user.id, false);
    deleteUserSessions(db, user.id);
    console.log(`Usuario "${username}" desactivado.`);
  } else {
    const reset = args.includes('--reset');
    if (!reset && !ROLES.some((r) => r === roleArg)) {
      throw new Error('Indica el rol: --role consulta | supervisor | admin');
    }
    const { username, password } = await readCredentials();
    if (!/^[a-zA-Z0-9._-]{3,60}$/.test(username))
      throw new Error('Usuario inválido (3-60: letras, números, . _ -)');
    const check = passwordSchema.safeParse(password);
    if (!check.success) throw new Error(check.error.issues[0]?.message ?? 'Contraseña inválida');

    const existing = findUserByUsername(db, username);
    const hash = await hashPassword(password);
    if (reset) {
      if (!existing) throw new Error(`No existe el usuario "${username}"`);
      setPassword(db, existing.id, hash, true);
      setActive(db, existing.id, true);
      deleteUserSessions(db, existing.id);
      console.log(`Contraseña temporal asignada y cuenta reactivada para "${username}".`);
    } else {
      if (existing) throw new Error(`El usuario "${username}" ya existe (usa --reset)`);
      const role = roleArg as Role;
      insertUser(db, { username, passwordHash: hash, role, mustChangePassword: true });
      console.log(`Usuario "${username}" (${role}) creado. Cambiará su contraseña al entrar.`);
    }
  }
} catch (err) {
  console.error(`Error: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  db.close();
}

async function askUsername() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('Usuario: ')).trim();
  rl.close();
  return answer;
}
