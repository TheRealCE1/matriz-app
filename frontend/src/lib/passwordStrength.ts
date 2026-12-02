export const MIN_PASSWORD = 12;

export interface Strength {
  /** 0 = no cumple el mínimo … 3 = fuerte. */
  score: 0 | 1 | 2 | 3;
  label: string;
}

/**
 * Estimación simple y explicable: la longitud pesa más que los símbolos
 * (mismo criterio que la política del backend: mínimo 12 caracteres).
 */
export function passwordStrength(pw: string): Strength {
  if (pw.length < MIN_PASSWORD) {
    return { score: 0, label: `Faltan ${MIN_PASSWORD - pw.length} caracteres` };
  }
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  const repetitive = /^(.)\1+$/.test(pw) || new Set(pw).size < 5;
  if (repetitive) return { score: 1, label: 'Débil: demasiados caracteres repetidos' };
  if (pw.length >= 20 || (pw.length >= 16 && kinds >= 3)) return { score: 3, label: 'Fuerte' };
  if (pw.length >= 14 || kinds >= 3) return { score: 2, label: 'Buena' };
  return { score: 1, label: 'Aceptable; más larga sería mejor' };
}
