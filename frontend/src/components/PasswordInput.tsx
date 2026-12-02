import { Eye, EyeOff } from 'lucide-react';
import { type InputHTMLAttributes, type KeyboardEvent, useState } from 'react';
import styles from './PasswordInput.module.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { id: string };

/**
 * Campo de contraseña con botón mostrar/ocultar y aviso de Bloq Mayús activado,
 * las dos causas más comunes de "mi contraseña no funciona".
 */
export function PasswordInput({ id, className, onKeyUp, onKeyDown, ...rest }: Props) {
  const [visible, setVisible] = useState(false);
  const [caps, setCaps] = useState(false);
  const checkCaps = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState('CapsLock'));

  return (
    <div className={styles.wrap}>
      <div className={styles.box}>
        <input
          {...rest}
          id={id}
          type={visible ? 'text' : 'password'}
          className={`input ${styles.input} ${className ?? ''}`}
          onKeyUp={(e) => {
            checkCaps(e);
            onKeyUp?.(e);
          }}
          onKeyDown={(e) => {
            checkCaps(e);
            onKeyDown?.(e);
          }}
          onBlur={() => setCaps(false)}
          spellCheck={false}
        />
        <button
          type="button"
          className={styles.toggle}
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          aria-controls={id}
          title={visible ? 'Ocultar' : 'Mostrar'}
        >
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
      {caps && (
        <span className={styles.caps} role="status">
          Bloq Mayús está activado
        </span>
      )}
    </div>
  );
}
