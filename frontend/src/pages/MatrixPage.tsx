import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Award } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  LEVEL_NAME,
  levelPct,
  LEVELS,
  type MatrixResult,
  type Operation,
} from '../../../shared/schemas.ts';
import { api, errorMessage } from '../api/client.ts';
import { FilterBar, useFilters } from '../components/FilterBar.tsx';
import { Pager } from '../components/Pager.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useDebounced, useFilterOptions } from '../hooks/useFilterOptions.ts';
import admin from './admin/admin.module.css';
import styles from './matrix.module.css';

const PAGE_SIZE = 25;

/** Agrupa columnas contiguas con la misma llave para los encabezados de zona y línea. */
function groups(columns: Operation[], key: (o: Operation) => string) {
  const out: { code: string; label: string; key: string; span: number }[] = [];
  for (const o of columns) {
    const last = out.at(-1);
    if (last && last.key === key(o)) last.span++;
    else out.push({ code: o.code, label: key(o).split('\n')[0] ?? '', key: key(o), span: 1 });
  }
  return out;
}

/** Matriz de habilidades: personas por operación, agrupadas por zona y línea. */
export function MatrixPage() {
  const filters = useFilters();
  const options = useFilterOptions();
  const [employee, setEmployee] = useState('');
  const person = useDebounced(employee.trim());
  const body = { ...filters.values, employee: person };
  // La página vale solo para los filtros con los que se eligió; al cambiarlos vuelve a la 1.
  const key = JSON.stringify(body);
  const [paging, setPaging] = useState({ key, page: 1 });
  const page = paging.key === key ? paging.page : 1;

  const query = useQuery({
    queryKey: ['matrix', body, page],
    queryFn: () =>
      api<MatrixResult>('/matrix', {
        method: 'POST',
        body: { ...body, page, pageSize: PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
  const pg = filters.values.pg;

  return (
    <>
      <div className={admin.pageHead}>
        <div>
          <h1 className={admin.pageTitle}>Matriz de habilidades</h1>
          {options.data && (
            <p className={admin.pageSub}>
              {options.data.employees} colaboradores ·{' '}
              {new Set(options.data.operations.map((o) => o.line)).size} líneas ·{' '}
              {options.data.operations.length} operaciones
            </p>
          )}
        </div>
        <Link to={`/certificaciones${filters.query}`} className="btn btn-primary">
          <Award size={16} aria-hidden="true" /> Ir a certificaciones
        </Link>
      </div>

      <FilterBar filters={filters} employee={employee} onEmployee={setEmployee} />

      <div className={styles.pgs} role="group" aria-label="PG’s">
        {options.data?.pgs.map((name) => (
          <button
            key={name}
            type="button"
            className={`btn ${styles.pg}`}
            aria-pressed={pg === name}
            onClick={() => filters.set({ pg: pg === name ? '' : name, line: '', operation: '' })}
          >
            {name}
          </button>
        ))}
      </div>

      <div className={styles.legend} aria-label="Niveles">
        {LEVELS.map((l) => (
          <span key={l} className={`${styles.level} ${styles[`l${l}`]}`}>
            {levelPct(l)} · {LEVEL_NAME[l]}
          </span>
        ))}
      </div>

      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState title="Sin resultados">Cambia o limpia los filtros.</EmptyState>
      ) : (
        <div className={admin.panel} aria-busy={query.isFetching}>
          <Matrix data={query.data} />
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={query.data.total}
            label="personas"
            onChange={(p) => setPaging({ key, page: p })}
          />
        </div>
      )}
    </>
  );
}

function Matrix({ data: { columns, items } }: { data: MatrixResult }) {
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label="Matriz de habilidades">
      <table className={styles.matrix}>
        <thead>
          <tr>
            <th scope="row" className={styles.person}>
              Zonas
            </th>
            {groups(columns, (o) => `${o.zone}\n${o.line}`).map((g) => (
              <th key={g.code} colSpan={g.span} scope="colgroup">
                {g.label}
              </th>
            ))}
          </tr>
          <tr>
            <th scope="row" className={styles.person}>
              Línea
            </th>
            {groups(columns, (o) => o.line).map((g) => (
              <th key={g.code} colSpan={g.span} scope="colgroup">
                {g.label}
              </th>
            ))}
          </tr>
          <tr>
            <th scope="col" className={styles.person}>
              Operador
            </th>
            {columns.map((o) => (
              <th key={o.code} scope="col" className={styles.op} title={o.code}>
                {o.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((p) => (
            <tr key={p.id}>
              <th scope="row" className={styles.person}>
                <Link to={`/personas/${p.id}`}>
                  {p.id} — {p.name}
                </Link>
              </th>
              {columns.map((o) => {
                const level = p.levels[o.code];
                return (
                  <td key={o.code} className={level ? styles[`l${level}`] : undefined}>
                    {level ? levelPct(level) : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
