import { CircleCheck, Info, X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import styles from './Toast.module.css';

type Kind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: Kind;
  message: string;
}

type Notify = (message: string, kind?: Kind) => void;
const ToastContext = createContext<Notify>(() => undefined);

const DURATION_MS = { success: 3500, info: 4000, error: 7000 } as const;

/** Avisos flotantes. Los errores duran más para dar tiempo a leerlos. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);

  const notify = useCallback<Notify>(
    (message, kind = 'success') => {
      const id = ++seq.current;
      // Máximo 3 en pantalla: el más viejo sale primero.
      setItems((l) => [...l.slice(-2), { id, kind, message }]);
      window.setTimeout(() => dismiss(id), DURATION_MS[kind]);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className={styles.region} role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`${styles.toast} ${styles[t.kind]}`}>
            {t.kind === 'success' ? (
              <CircleCheck size={20} aria-hidden="true" />
            ) : (
              <Info size={20} aria-hidden="true" />
            )}
            <span className={styles.msg}>{t.message}</span>
            <button
              type="button"
              className={styles.close}
              onClick={() => dismiss(t.id)}
              aria-label="Cerrar aviso"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** `notify(mensaje, 'success' | 'error' | 'info')`. */
export const useToast = () => useContext(ToastContext);
