// Formatos de la interfaz.

/** 1.3 → "1.3", 0.25 → "0.25", 2 → "2" (sin ceros sobrantes). */
export const formatHours = (h: number) => String(Math.round(h * 10_000) / 10_000);

/**
 * 'AAAA-MM-DDTHH:MM:SS' → "26/04/2025 02:23". Se formatea como texto: la fecha del Excel es hora
 * local de planta sin zona horaria, y convertirla con Date la desfasaría.
 */
export function formatDateTimeEs(completedAt: string, withTime = true) {
  const [date = '', time = ''] = completedAt.split('T');
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y}${withTime ? ` ${time.slice(0, 5)}` : ''}`;
}
