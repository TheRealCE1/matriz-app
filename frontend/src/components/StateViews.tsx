import { CircleCheck, RefreshCw, SearchX, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './StateViews.module.css';

/** Esqueleto de carga con aviso para lectores de pantalla. */
export function LoadingGrid({ count = 6 }: { count?: number }) {
  return (
    <div className={styles.grid} role="status" aria-live="polite">
      <span className="visually-hidden">Cargando aplicaciones…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={styles.skeleton} aria-hidden="true" />
      ))}
    </div>
  );
}

export function Spinner({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className={styles.center} role="status">
      <span className={styles.spinner} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

interface EmptyProps {
  title: string;
  children?: ReactNode;
  /** Botones o enlaces que ayudan a salir del estado vacío. */
  actions?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({ title, children, actions, icon }: EmptyProps) {
  return (
    <div className={styles.box}>
      <span className={styles.iconWrap} aria-hidden="true">
        {icon ?? <SearchX size={32} />}
      </span>
      <h2 className={styles.title}>{title}</h2>
      {children && <div className={styles.text}>{children}</div>}
      {actions && <div className={styles.actions}>{actions}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className={`${styles.box} ${styles.error}`} role="alert">
      <span className={styles.iconWrap} aria-hidden="true">
        <WifiOff size={32} />
      </span>
      <h2 className={styles.title}>No se pudo cargar la información</h2>
      <p className={styles.text}>{message}</p>
      <p className={styles.text}>
        Revisa tu conexión a la red de la empresa. Si el problema continúa, avisa al equipo de Smart
        Factory.
      </p>
      {onRetry && (
        <div className={styles.actions}>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            <RefreshCw size={16} aria-hidden="true" /> Reintentar
          </button>
        </div>
      )}
    </div>
  );
}

export function SuccessNote({ children }: { children: ReactNode }) {
  return (
    <p className="alert alert-success" role="status">
      <CircleCheck size={18} aria-hidden="true" /> <span>{children}</span>
    </p>
  );
}
