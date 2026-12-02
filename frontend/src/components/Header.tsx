import type { ReactNode } from 'react';
import { Link } from 'react-router';
import styles from './Header.module.css';

/** Barra superior: logo ZF + nombre de la app + acciones (mismo estilo que portalRH). */
export function Header({ actions }: { actions?: ReactNode }) {
  return (
    <header className={styles.header}>
      <Link to="/" className={styles.brand} aria-label="Matriz de Habilidades, ir al inicio">
        <span className={styles.zf}>
          {/* Ruta relativa: se resuelve contra <base href> (BASE_PATH). */}
          <img src="zf-logo.svg" alt="" width={34} height={34} />
        </span>
        <span className={styles.divider} aria-hidden="true" />
        <span className={styles.names}>
          <span className={styles.title}>
            Matriz de <span className={styles.rh}>Habilidades</span>
          </span>
          <span className={styles.subtitle}>Smart Factory · ZF El Salto</span>
        </span>
      </Link>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
