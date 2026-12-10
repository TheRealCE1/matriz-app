import { levelPct } from '../../../shared/schemas.ts';

/** Círculo relleno al 25/50/75/100 % (mismo símbolo que la matriz en Excel). */
export function LevelPie({ level }: { level: number }) {
  const a = (level / 4) * 2 * Math.PI;
  const [x, y] = [Math.sin(a) * 8, -Math.cos(a) * 8];
  return (
    <svg
      viewBox="-10 -10 20 20"
      width="1.4em"
      height="1.4em"
      style={{ verticalAlign: 'middle', flexShrink: 0 }}
      role="img"
      aria-label={levelPct(level)}
    >
      <circle r="8" fill="#fff" stroke="currentColor" strokeWidth="1.5" />
      {level === 4 ? (
        <circle r="8" fill="currentColor" />
      ) : (
        <path d={`M0 0V-8A8 8 0 ${level > 2 ? 1 : 0} 1 ${x} ${y}Z`} fill="currentColor" />
      )}
    </svg>
  );
}
