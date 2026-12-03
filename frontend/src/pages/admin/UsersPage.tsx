import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ROLE_LABEL, ROLES, type Role, type UserItem } from '../../../../shared/schemas.ts';
import { api, errorMessage } from '../../api/client.ts';
import { PasswordInput } from '../../components/PasswordInput.tsx';
import { PasswordMeter } from '../../components/PasswordMeter.tsx';
import { ErrorState, Spinner } from '../../components/StateViews.tsx';
import { useToast } from '../../components/Toast.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { MIN_PASSWORD } from '../../lib/passwordStrength.ts';
import styles from './admin.module.css';

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString('es-MX') : '—');

/** Alta de usuarios (solo admin; el servidor también lo valida). */
export function UsersPage() {
  const notify = useToast();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('consulta');

  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => api<{ items: UserItem[] }>('/admin/users'),
  });
  const create = useMutation({
    mutationFn: () =>
      api('/admin/users', { method: 'POST', body: { username: username.trim(), password, role } }),
    onSuccess: () => {
      notify(`Usuario "${username.trim()}" creado. Cambiará su contraseña al entrar.`);
      setUsername('');
      setPassword('');
      setRole('consulta');
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const valid = username.trim().length >= 3 && password.length >= MIN_PASSWORD;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid && !create.isPending) create.mutate();
  };

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Usuarios</h1>
          <p className={styles.pageSub}>
            Usuario solo busca personas y ve su perfil. RH además ve la matriz, la vista por línea y
            las certificaciones, registra certificaciones, edita perfiles e importa los Excel. Smart
            Factory también ve la bitácora y administra usuarios.
          </p>
        </div>
      </div>

      <form className={`${styles.panel} ${styles.stack}`} onSubmit={submit} aria-labelledby="new">
        <h2 id="new" className={styles.sectionTitle}>
          <UserPlus size={18} aria-hidden="true" /> Nuevo usuario
        </h2>
        {create.isError && (
          <p className="alert alert-error" role="alert">
            {errorMessage(create.error)}
          </p>
        )}
        <div className="field">
          <label htmlFor="username">Usuario</label>
          <input
            id="username"
            className="input"
            autoComplete="off"
            required
            pattern="[a-zA-Z0-9._\-]{3,60}"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            aria-describedby="username-hint"
          />
          <span id="username-hint" className="hint">
            3 a 60 caracteres: letras, números, punto, guion o guion bajo.
          </span>
        </div>
        <div className="field">
          <label htmlFor="password">Contraseña temporal</label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            required
            minLength={MIN_PASSWORD}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-describedby="pw-meter pw-hint"
          />
          <PasswordMeter value={password} id="pw-meter" />
          <span id="pw-hint" className="hint">
            Mínimo {MIN_PASSWORD} caracteres. El usuario deberá cambiarla en su primer acceso.
          </span>
        </div>
        <div className="field">
          <label htmlFor="role">Rol</label>
          <select
            id="role"
            className="select"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!valid || create.isPending}>
          {create.isPending ? 'Creando…' : 'Crear usuario'}
        </button>
      </form>

      {users.isPending ? (
        <Spinner />
      ) : users.isError ? (
        <ErrorState message={errorMessage(users.error)} onRetry={() => void users.refetch()} />
      ) : (
        <div className={`${styles.panel} ${styles.tableWrap}`}>
          <table className={styles.table}>
            <caption className="visually-hidden">Usuarios registrados</caption>
            <thead>
              <tr>
                <th scope="col">Usuario</th>
                <th scope="col">Rol</th>
                <th scope="col">Estado</th>
                <th scope="col">Último acceso</th>
                <th scope="col">Creado</th>
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.data.items.map((u) => (
                <UserRowView key={u.id} u={u} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Fila editable: rol y estado se guardan al cambiar; contraseña y baja piden confirmación. */
function UserRowView({ u }: { u: UserItem }) {
  const { user: me } = useAuth();
  const notify = useToast();
  const queryClient = useQueryClient();
  const self = me?.id === u.id;
  const change = useMutation({
    mutationFn: ({
      path,
      method,
      body,
    }: {
      path: string;
      method: 'PUT' | 'POST' | 'DELETE';
      body?: unknown;
      done: string;
    }) => api(`/admin/users/${u.id}${path}`, { method, body }),
    onSuccess: (_r, v) => {
      notify(v.done);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => notify(errorMessage(err), 'error'),
  });
  const update = (role: Role, active: boolean, done: string) =>
    change.mutate({ path: '', method: 'PUT', body: { role, active }, done });

  const resetPassword = () => {
    const password = window.prompt(
      `Nueva contraseña TEMPORAL para "${u.username}" (mínimo ${MIN_PASSWORD} caracteres). Deberá cambiarla al entrar:`,
    );
    if (password === null) return;
    if (password.length < MIN_PASSWORD) {
      notify(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`, 'error');
      return;
    }
    change.mutate({
      path: '/reset-password',
      method: 'POST',
      body: { password },
      done: `Contraseña temporal asignada a "${u.username}"; su cuenta quedó desbloqueada`,
    });
  };

  return (
    <tr>
      <td>
        {u.username}
        {self && <span className="hint"> (tú)</span>}
      </td>
      <td>
        <select
          className="select"
          aria-label={`Rol de ${u.username}`}
          value={u.role}
          disabled={self || change.isPending}
          onChange={(e) => update(e.target.value as Role, u.active, 'Rol actualizado')}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      </td>
      <td>
        {!u.active
          ? 'Desactivado'
          : u.mustChangePassword
            ? 'Pendiente de cambiar contraseña'
            : 'Activo'}
      </td>
      <td className={styles.nowrap}>{date(u.lastLoginAt)}</td>
      <td className={styles.nowrap}>{date(u.createdAt)}</td>
      <td className={styles.rowActions}>
        <button
          type="button"
          className="btn btn-sm"
          disabled={self || change.isPending}
          onClick={() =>
            update(u.role, !u.active, u.active ? 'Usuario desactivado' : 'Usuario activado')
          }
        >
          {u.active ? 'Desactivar' : 'Activar'}
          <span className="visually-hidden"> a {u.username}</span>
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={change.isPending}
          onClick={resetPassword}
        >
          <KeyRound size={14} aria-hidden="true" /> Contraseña
          <span className="visually-hidden"> de {u.username}</span>
        </button>
        <button
          type="button"
          className="btn btn-sm btn-danger"
          disabled={self || change.isPending}
          onClick={() => {
            if (window.confirm(`¿Eliminar definitivamente al usuario "${u.username}"?`)) {
              change.mutate({
                path: '',
                method: 'DELETE',
                done: `Usuario "${u.username}" eliminado`,
              });
            }
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
          <span className="visually-hidden">Eliminar a {u.username}</span>
        </button>
      </td>
    </tr>
  );
}
