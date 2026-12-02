import { passwordStrength } from '../lib/passwordStrength.ts';
import styles from '../pages/admin/admin.module.css';

const COLORS = ['#b42318', '#c27803', '#2f7d32', '#11703a'];
const WIDTHS = ['18%', '45%', '75%', '100%'];

/** Barra de fuerza de contraseña con texto (no depende solo del color). */
export function PasswordMeter({ value, id }: { value: string; id: string }) {
  if (!value) return null;
  const s = passwordStrength(value);
  return (
    <div id={id} aria-live="polite">
      <div className={styles.meter} aria-hidden="true">
        <div
          className={styles.meterBar}
          style={{ width: WIDTHS[s.score], background: COLORS[s.score] }}
        />
      </div>
      <span className="hint" style={{ color: COLORS[s.score], fontWeight: 700 }}>
        {s.label}
      </span>
    </div>
  );
}
