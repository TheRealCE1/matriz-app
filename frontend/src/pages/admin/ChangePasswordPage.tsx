import { KeyRound, ShieldCheck } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, errorMessage } from '../../api/client.ts';
import { PasswordInput } from '../../components/PasswordInput.tsx';
import { PasswordMeter } from '../../components/PasswordMeter.tsx';
import { useToast } from '../../components/Toast.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { MIN_PASSWORD } from '../../lib/passwordStrength.ts';
import styles from './admin.module.css';

/** Cambio de la propia contraseña (obligatorio en el primer inicio de sesión). */
export function ChangePasswordPage() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const forced = user?.mustChangePassword ?? false;

  const tooShort = next.length > 0 && next.length < MIN_PASSWORD;
  const sameAsCurrent = next.length > 0 && next === current;
  const mismatch = confirm.length > 0 && confirm !== next;
  const valid = current && next.length >= MIN_PASSWORD && !sameAsCurrent && confirm === next;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setError('');
    setBusy(true);
    try {
      await api('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: current, newPassword: next },
      });
      setCurrent('');
      setNext('');
      setConfirm('');
      await refresh();
      notify('Contraseña actualizada. Se cerraron tus otras sesiones.');
      if (forced) navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className={`${styles.login} ${styles.panel}`}
      style={{ margin: '24px auto' }}
      onSubmit={submit}
      aria-labelledby="pw-title"
    >
      <span className={styles.loginLogo} aria-hidden="true" style={{ color: 'var(--c-primary)' }}>
        <KeyRound size={32} />
      </span>
      <div>
        <h1 id="pw-title" className={styles.loginTitle}>
          Cambiar contraseña
        </h1>
        <p className={styles.loginSub}>Usa una frase larga que puedas recordar.</p>
      </div>
      {forced && (
        <p className="alert alert-info" role="alert">
          <ShieldCheck size={18} aria-hidden="true" />
          <span>Es tu primer acceso: define una contraseña personal para continuar.</span>
        </p>
      )}
      {error && (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="currentPassword">
          {forced ? 'Contraseña temporal' : 'Contraseña actual'}
        </label>
        <PasswordInput
          id="currentPassword"
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="newPassword">Contraseña nueva</label>
        <PasswordInput
          id="newPassword"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-invalid={tooShort || sameAsCurrent}
          aria-describedby="pw-meter pw-hint"
        />
        <PasswordMeter value={next} id="pw-meter" />
        <span id="pw-hint" className={sameAsCurrent ? 'field-error' : 'hint'}>
          {sameAsCurrent
            ? 'Debe ser distinta a la actual.'
            : `Mínimo ${MIN_PASSWORD} caracteres. Ej.: "Mi-perro-come-tacos-2026".`}
        </span>
      </div>
      <div className="field">
        <label htmlFor="confirm">Confirma la contraseña nueva</label>
        <PasswordInput
          id="confirm"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          aria-invalid={mismatch}
          aria-describedby="pw-match"
        />
        <span id="pw-match" className={mismatch ? 'field-error' : 'field-ok'} aria-live="polite">
          {mismatch
            ? 'No coincide con la contraseña nueva'
            : confirm && confirm === next
              ? '✓ Coinciden'
              : ''}
        </span>
      </div>
      <button type="submit" className="btn btn-primary" disabled={!valid || busy}>
        {busy ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </form>
  );
}
