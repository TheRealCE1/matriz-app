import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Grid3x3, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatDateTimeEs } from '../../../shared/format.ts';
import {
  type CertificationsResult,
  type CertificationsSummary,
  levelPct,
} from '../../../shared/schemas.ts';
import { api, errorMessage } from '../api/client.ts';
import { FilterBar, useFilters } from '../components/FilterBar.tsx';
import { Pager } from '../components/Pager.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { useDebounced } from '../hooks/useFilterOptions.ts';
import admin from './admin/admin.module.css';
import styles from './matrix.module.css';

const PAGE_SIZE = 50;

/** Certificaciones: línea y categoría, total por línea, horas y fecha de cada certificación. */
export function CertificationsPage() {
  const { user } = useAuth();
  const filters = useFilters();
  const [employee, setEmployee] = useState('');
  const person = useDebounced(employee.trim());
  const from = filters.params.get('from') ?? '';
  const to = filters.params.get('to') ?? '';
  const body = { ...filters.values, employee: person, from, to };

  const summary = useQuery({
    queryKey: ['certifications', 'summary', body],
    queryFn: () => api<CertificationsSummary>('/certifications/summary', { method: 'POST', body }),
    placeholderData: keepPreviousData,
  });
  const filtering = Object.values(body).some(Boolean);

  return (
    <>
      <div className={admin.pageHead}>
        <div>
          <h1 className={admin.pageTitle}>Certificaciones</h1>
          <p className={admin.pageSub}>Historial de certificaciones por línea, horas y fecha.</p>
        </div>
        <div className={admin.rowActions}>
          <Link to={`/${filters.query}`} className="btn">
            <Grid3x3 size={16} aria-hidden="true" /> Ir a la matriz
          </Link>
          {user && user.role !== 'consulta' && (
            <Link to="/certificaciones/nueva" className="btn btn-primary">
              <Plus size={16} aria-hidden="true" /> Registrar certificación
            </Link>
          )}
        </div>
      </div>

      <FilterBar filters={filters} employee={employee} onEmployee={setEmployee}>
        <div className="field">
          <label htmlFor="f-from">Realizado desde</label>
          <input
            id="f-from"
            type="date"
            className="input"
            value={from}
            max={to || undefined}
            onChange={(e) => filters.set({ from: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="f-to">Realizado hasta</label>
          <input
            id="f-to"
            type="date"
            className="input"
            value={to}
            min={from || undefined}
            onChange={(e) => filters.set({ to: e.target.value })}
          />
        </div>
      </FilterBar>

      {summary.isPending ? (
        <Spinner />
      ) : summary.isError ? (
        <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.refetch()} />
      ) : summary.data.people === 0 ? (
        <EmptyState title={filtering ? 'Sin resultados' : 'Aún no hay certificaciones'}>
          {filtering
            ? 'Cambia o limpia los filtros.'
            : 'Smart Factory puede importar el historial; las nuevas se registran desde esta página.'}
        </EmptyState>
      ) : (
        <div className={styles.grid} aria-busy={summary.isFetching}>
          <ByLine data={summary.data} />
          <Totals data={summary.data} />
          {/* La llave reinicia la paginación cuando cambian los filtros. */}
          <Hours key={`h${JSON.stringify(body)}`} body={body} />
          <Dates key={`d${JSON.stringify(body)}`} body={body} />
        </div>
      )}
    </>
  );
}

function ByLine({ data }: { data: CertificationsSummary }) {
  return (
    <section className={admin.panel} aria-labelledby="by-line">
      <div className={admin.tableHead}>
        <h2 id="by-line" className={admin.sectionTitle}>
          Línea y categoría
        </h2>
      </div>
      <p className="hint">Nivel más reciente de cada persona en la línea.</p>
      <div className={`${admin.tableWrap} ${styles.block}`}>
        <table className={admin.table}>
          <thead>
            <tr>
              <th scope="col">Línea</th>
              {[1, 2, 3, 4].map((l) => (
                <th key={l} scope="col" className={admin.num}>
                  {levelPct(l)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.lines.map((r) => (
              <tr key={r.line}>
                <td>{r.line}</td>
                {[r.l1, r.l2, r.l3, r.l4].map((n, i) => (
                  <td key={i} className={admin.num}>
                    {n || ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Totals({ data }: { data: CertificationsSummary }) {
  return (
    <section className={admin.panel} aria-labelledby="totals">
      <div className={admin.tableHead}>
        <h2 id="totals" className={admin.sectionTitle}>
          Total por línea
        </h2>
      </div>
      <p className="hint">El total cuenta una sola vez a quien se certificó en varias líneas.</p>
      <div className={`${admin.tableWrap} ${styles.block}`}>
        <table className={admin.table}>
          <thead>
            <tr>
              <th scope="col">Línea</th>
              <th scope="col" className={admin.num}>
                Total personas
              </th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map((r) => (
              <tr key={r.line}>
                <td>{r.line}</td>
                <td className={admin.num}>{r.people}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className={admin.num}>{data.people}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

type Body = Record<string, string>;

function useList(body: Body, sort: 'employee' | 'date') {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['certifications', sort, body, page],
    queryFn: () =>
      api<CertificationsResult>('/certifications/query', {
        method: 'POST',
        body: { ...body, sort, page, pageSize: PAGE_SIZE },
      }),
    placeholderData: keepPreviousData,
  });
  const pager = query.data && (
    <Pager
      page={page}
      pageSize={PAGE_SIZE}
      total={query.data.total}
      label="certificaciones"
      onChange={setPage}
    />
  );
  const state = query.isPending ? (
    <Spinner />
  ) : query.isError ? (
    <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
  ) : null;
  return { data: query.data, state, pager };
}

function Hours({ body }: { body: Body }) {
  const { data, state, pager } = useList(body, 'employee');
  return (
    <section className={admin.panel} aria-labelledby="hours">
      <div className={admin.tableHead}>
        <h2 id="hours" className={admin.sectionTitle}>
          Total de horas por certificación
        </h2>
      </div>
      {state}
      {data && (
        <div className={`${admin.tableWrap} ${styles.block}`}>
          <table className={admin.table}>
            <thead>
              <tr>
                <th scope="col">Núm. certificación</th>
                <th scope="col" className={admin.num}>
                  Hrs certificaciones
                </th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.employee} — {c.name} — {c.id}
                  </td>
                  <td className={admin.num}>{c.hours?.toFixed(2) ?? ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td className={admin.num}>{data.hours.toFixed(2)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {pager}
    </section>
  );
}

function Dates({ body }: { body: Body }) {
  const { data, state, pager } = useList(body, 'date');
  return (
    <section className={admin.panel} aria-labelledby="dates">
      <div className={admin.tableHead}>
        <h2 id="dates" className={admin.sectionTitle}>
          Fecha de certificación
        </h2>
      </div>
      {state}
      {data && (
        <div className={`${admin.tableWrap} ${styles.block}`}>
          <table className={admin.table}>
            <thead>
              <tr>
                <th scope="col">Código</th>
                <th scope="col">Nombre completo</th>
                <th scope="col" className={admin.num}>
                  ID certificación
                </th>
                <th scope="col">Certificación</th>
                <th scope="col">Realizada</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id} title={[c.line, c.operation, c.motive].filter(Boolean).join(' · ')}>
                  <td className={admin.mono}>{c.employee}</td>
                  <td>
                    <Link to={`/personas/${c.employee}`} className={admin.personLink}>
                      {c.name}
                    </Link>
                  </td>
                  <td className={admin.num}>{c.id}</td>
                  <td>
                    <span className={`${styles.level} ${styles[`l${c.level}`]}`}>
                      {levelPct(c.level)}
                    </span>
                  </td>
                  <td className={admin.nowrap}>{formatDateTimeEs(c.completedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pager}
    </section>
  );
}
