/**
 * Texto para búsqueda: sin acentos ni diéresis (la Ñ queda como N), minúsculas, solo letras y
 * dígitos separados por un espacio. "  Peña  GARCÍA-López " → "pena garcia lopez".
 */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Palabras de búsqueda únicas, en cualquier orden. */
export const searchTokens = (q: string) => [
  ...new Set(normalizeText(q).split(' ').filter(Boolean)),
];
