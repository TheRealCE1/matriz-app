// Fecha y hora LOCAL de planta (zona del proceso: define TZ=America/Mexico_City en producción).
// Las certificaciones usan hora local sin zona, como el Excel.

const pad = (n: number) => String(n).padStart(2, '0');

/** 'AAAA-MM-DD' local. */
export const localDay = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'HH:MM' local. */
export const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** 'AAAA-MM-DDTHH:MM:SS' local (mismo formato que certifications.completed_at). */
export const localDateTime = (d: Date) => `${localDay(d)}T${localTime(d)}:${pad(d.getSeconds())}`;
