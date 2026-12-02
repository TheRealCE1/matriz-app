import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AUDIT_ACTIONS,
  type AuditAction,
  type AuditItem,
  type Paged,
} from '../../../../shared/schemas.ts';
import { api, errorMessage } from '../../api/client.ts';
import { Pager } from '../../components/Pager.tsx';
import { EmptyState, ErrorState, Spinner } from '../../components/StateViews.tsx';
import styles from './admin.module.css';

const PAGE_SIZE = 50;
const ACTION: Record<AuditAction, string> = {
  login: 'Inició sesión',
  login_failed: 'Intento de acceso fallido',
  change_password: 'Cambió su contraseña',
  search: 'Buscó',
  view_person: 'Consultó perfil',
  person_update: 'Modificó perfil',
  certification_create: 'Registró certificación',
  import: 'Importó datos',
  import_failed: 'Importación fallida',
  create_user: 'Creó usuario',
  user_update: 'Modificó usuario',
  user_reset_password: 'Restableció contraseña',
  user_delete: 'Eliminó usuario',
};

const detailText = (v: unknown) => (v === null ? '' : JSON.stringify(v));

/** Bitácora de auditoría de solo lectura (solo admin). */
export function AuditPage() {
  const [action, setAction] = useState<AuditAction | ''>('');
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (action) qs.set('action', action);
  const query = useQuery({
    queryKey: ['audit', action, page],
    queryFn: () => api<Paged<AuditItem>>(`/admin/audit?${qs}`),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Bitácora de auditoría</h1>
          <p className={styles.pageSub}>Registro permanente: no se puede editar ni borrar.</p>
        </div>
        <div className="field" style={{ minWidth: 220 }}>
          <label htmlFor="action">Tipo de evento</label>
          <select
            id="action"
            className="select"
            value={action}
            onChange={(e) => {
              setAction(e.target.value as AuditAction | '');
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {ACTION[a]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : query.data.items.length === 0 ? (
        <EmptyState title="Sin registros" />
      ) : (
        <div className={`${styles.panel} ${styles.tableWrap}`}>
          <table className={styles.table}>
            <caption className="visually-hidden">Eventos de la bitácora</caption>
            <thead>
              <tr>
                <th scope="col">Fecha</th>
                <th scope="col">Usuario</th>
                <th scope="col">Evento</th>
                <th scope="col">Objeto</th>
                <th scope="col">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((i) => (
                <tr key={i.id}>
                  <td className={styles.nowrap}>{new Date(i.createdAt).toLocaleString('es-MX')}</td>
                  <td>
                    {i.username}
                    {i.ip && <div className={styles.slug}>{i.ip}</div>}
                  </td>
                  <td>{ACTION[i.action] ?? i.action}</td>
                  <td className={styles.mono}>{i.target ?? '—'}</td>
                  <td>
                    <code className={styles.detail}>{detailText(i.detail)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={query.data.total}
            label="registros"
            onChange={setPage}
          />
        </div>
      )}
    </>
  );
}
