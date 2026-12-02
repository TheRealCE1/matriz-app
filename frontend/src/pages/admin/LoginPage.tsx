import { LogIn } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError, errorMessage } from '../../api/client.ts';
import { Header } from '../../components/Header.tsx';
import { PasswordInput } from '../../components/PasswordInput.tsx';
import { useToast } from '../../components/Toast.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import styles from './admin.module.css';

/** Inicio de sesión del panel. */
export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const notify = useToast();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={from} replace />;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return; // evita doble envío
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const u = await login(String(form.get('username')).trim(), String(form.get('password')));
      notify(`Bienvenido(a), ${u.username}`);
      navigate(u.mustChangePassword ? '/password' : from, { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Usuario o contraseña incorrectos. Revisa que Bloq Mayús esté desactivado.'
          : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Header />
      <main id="contenido" className={styles.loginPage}>
        <form
          className={styles.login}
          onSubmit={submit}
          aria-labelledby="login-title"
          noValidate={false}
        >
          <span className={styles.loginLogo}>
            <img src="zf-logo.svg" alt="" width={50} height={50} />
          </span>
          <div>
            <h1 id="login-title" className={styles.loginTitle}>
              Matriz de Habilidades
            </h1>
            <p className={styles.loginSub}>
              Habilidades y certificaciones operativas · ZF El Salto
            </p>
          </div>
          {error && (
            <p className="alert alert-error" role="alert">
              {error}
            </p>
          )}
          <div className="field">
            <label htmlFor="username">Usuario</label>
            <input
              id="username"
              name="username"
              className="input"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="password">Contraseña</label>
            <PasswordInput id="password" name="password" autoComplete="current-password" required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <LogIn size={17} aria-hidden="true" />
            {busy ? 'Verificando…' : 'Entrar'}
          </button>
          <p className="hint" style={{ textAlign: 'center' }}>
            ¿Olvidaste tu contraseña? Pide a un administrador que la restablezca.
          </p>
        </form>
      </main>
    </>
  );
}
