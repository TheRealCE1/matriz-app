import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';

/** Política mínima de contraseña: longitud ≥ 12 (NIST 800-63B prioriza longitud sobre complejidad). */
export const passwordSchema = z
  .string()
  .min(12, 'La contraseña debe tener al menos 12 caracteres')
  .max(200, 'La contraseña es demasiado larga');

/** Hash argon2id con los parámetros por defecto de la librería. */
export const hashPassword = (password: string) => hash(password);

export const verifyPassword = (passwordHash: string, password: string) =>
  verify(passwordHash, password);

// Hash señuelo: se verifica cuando el usuario no existe para que el tiempo de respuesta
// no revele qué usuarios son válidos.
let dummyHash: Promise<string> | undefined;
export const getDummyHash = () => (dummyHash ??= hash('matriz-dummy-password'));
