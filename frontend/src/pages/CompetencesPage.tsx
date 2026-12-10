import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, Clock, Eraser, ListChecks } from 'lucide-react';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';
import {
  COMPETENCE_MATRICES,
  COMPETENCE_STATUS,
  type CompetenceMatrix,
  type CompetenceResult,
  type PlanResult,
} from '../../../shared/schemas.ts';
import { api, errorMessage } from '../api/client.ts';
import { Pager } from '../components/Pager.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useDebounced } from '../hooks/useFilterOptions.ts';
import bar from '../components/FilterBar.module.css';
import admin from './admin/admin.module.css';
import cert from './certifications.module.css';
import styles from './competences.module.css';

const PAGE_SIZE = 25;
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

/** Filtros en la URL (se conservan al recargar); la persona buscada solo en memoria. */
function useUrlFilters<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ''])) as Record<K, string>;
  const set = (patch: Partial<Record<K, string>>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch) as [string, string][]) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  return { values, set };
}

function Select({
  id,
  label,
  value,
  options,
  onChange,
  format = (v) => v,
}: {
  id: string;
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
  format?: (v: string) => string;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Todos</option>
        {value && !options.includes(value) && <option value={value}>{format(value)}</option>}
        {options.map((v) => (
          <option key={v} value={v}>
            {format(v)}
          </option>
        ))}
      </select>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className={cert.stat}>
      <span className={cert.statIcon} aria-hidden="true">
        {icon}
      </span>
      <span>
        <span className={cert.statValue}>{value}</span>
        <span className={cert.statLabel}>{label}</span>
      </span>
    </div>
  );
}

const Donut = ({ value }: { value: number }) => (
  <span className={styles.donut} style={{ '--p': value } as CSSProperties} aria-hidden="true" />
);

const Legend = () => (
  <div className={styles.legend}>
    <span>
      <i className={styles.doneKey} /> Completado
    </span>
    <span>
      <i className={styles.pendingKey} /> Pendiente
    </span>
    <span>
      <i className={styles.goalKey} /> Meta 80 %
    </span>
  </div>
);

// ── Matriz de competencias ──────────────────────────────────────────────────────────────────

const FILTERS = ['area', 'responsible', 'type', 'course', 'client', 'status'] as const;
const isMatrix = (m?: string): m is CompetenceMatrix => !!m && m in COMPETENCE_MATRICES;

/** Una matriz de competencias (indirectos, directos, auditores o CSR), como su página de Power BI. */
export function CompetencesPage() {
  const { matrix } = useParams();
  if (!isMatrix(matrix)) return <Navigate to="/competencias/indirectos" replace />;
  // La llave reinicia filtros y página al cambiar de matriz.
  return <Competences key={matrix} matrix={matrix} />;
}

function Competences({ matrix }: { matrix: CompetenceMatrix }) {
  const filters = useUrlFilters(FILTERS);
  const [employee, setEmployee] = useState('');
  const person = useDebounced(employee.trim());
  const [page, setPage] = useState(1);
  const body = { matrix, ...filters.values, employee: person, page, pageSize: PAGE_SIZE };
  const data = useQuery({
    queryKey: ['competences', body],
    queryFn: () => api<CompetenceResult>('/competences', { method: 'POST', body }),
    placeholderData: keepPreviousData,
  });
  const set = (patch: Partial<Record<(typeof FILTERS)[number], string>>) => {
    filters.set(patch);
    setPage(1);
  };
  const o = data.data?.options;
  const filtering = Object.values(filters.values).some(Boolean) || !!person;

  return (
    <div className={styles.page}>
      <div className={admin.pageHead}>
        <div>
          <h1 className={admin.pageTitle}>Competencias · {COMPETENCE_MATRICES[matrix]}</h1>
          <p className={admin.pageSub}>
            Cursos completados (C) y programados (P) por persona. Los que no aplican (N/A) no se
            muestran.
          </p>
        </div>
      </div>

      <form
        className={bar.bar}
        role="search"
        aria-label="Filtros"
        onSubmit={(e) => e.preventDefault()}
      >
        <Select
          id="c-area"
          label="Área"
          value={filters.values.area}
          options={o?.areas ?? []}
          onChange={(area) => set({ area })}
        />
        <Select
          id="c-responsible"
          label="Responsable"
          value={filters.values.responsible}
          options={o?.responsibles ?? []}
          onChange={(responsible) => set({ responsible })}
        />
        {(o?.types.length ?? 0) > 0 && (
          <Select
            id="c-type"
            label="Tipo de curso"
            value={filters.values.type}
            options={o?.types ?? []}
            onChange={(type) => set({ type })}
          />
        )}
        {matrix === 'csr' && (
          <Select
            id="c-client"
            label="Cliente"
            value={filters.values.client}
            options={o?.clients ?? []}
            onChange={(client) => set({ client })}
          />
        )}
        <Select
          id="c-course"
          label="Curso"
          value={filters.values.course}
          options={o?.courses ?? []}
          onChange={(course) => set({ course })}
        />
        <Select
          id="c-status"
          label="Estatus"
          value={filters.values.status}
          options={['C', 'P']}
          format={(v) => COMPETENCE_STATUS[v as 'C' | 'P'] ?? v}
          onChange={(status) => set({ status })}
        />
        <div className="field">
          <label htmlFor="c-employee">Nómina o nombre</label>
          <input
            id="c-employee"
            type="search"
            className="input"
            value={employee}
            onChange={(e) => {
              setEmployee(e.target.value);
              setPage(1);
            }}
            placeholder="Nómina o nombre"
            autoComplete="off"
            maxLength={100}
          />
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            set(Object.fromEntries(FILTERS.map((k) => [k, ''])));
            setEmployee('');
          }}
        >
          <Eraser size={16} aria-hidden="true" /> Limpiar
        </button>
      </form>

      {data.isPending ? (
        <Spinner />
      ) : data.isError ? (
        <ErrorState message={errorMessage(data.error)} onRetry={() => void data.refetch()} />
      ) : data.data.total === 0 ? (
        <EmptyState title={filtering ? 'Sin resultados' : 'Aún no hay datos de esta matriz'}>
          {filtering
            ? 'Prueba con otros filtros o límpialos.'
            : 'Importa el Excel de esta matriz desde "Importar datos".'}
        </EmptyState>
      ) : (
        <CompetenceView
          data={data.data}
          busy={data.isFetching}
          area={filters.values.area}
          onArea={(area) => set({ area: area === filters.values.area ? '' : area })}
          onPage={setPage}
        />
      )}
    </div>
  );
}

function CompetenceView({
  data,
  busy,
  area,
  onArea,
  onPage,
}: {
  data: CompetenceResult;
  busy: boolean;
  area: string;
  onArea: (area: string) => void;
  onPage: (page: number) => void;
}) {
  const total = data.completed + data.pending;
  const done = pct(data.completed, total);
  const showQem = data.rows.some((r) => r.qem);
  const showClient = data.rows.some((r) => r.client);
  const showType = data.rows.some((r) => r.type);

  return (
    <div aria-busy={busy}>
      <div className={cert.stats}>
        <Stat
          icon={<CheckCircle2 size={20} />}
          label="Cursos completados"
          value={data.completed.toLocaleString('es-MX')}
        />
        <Stat
          icon={<Clock size={20} />}
          label="Cursos pendientes"
          value={data.pending.toLocaleString('es-MX')}
        />
        <div className={cert.stat}>
          <Donut value={done} />
          <span>
            <span className={cert.statValue}>{done} %</span>
            <span className={cert.statLabel}>Avance (completados / total)</span>
          </span>
        </div>
      </div>

      <div className={styles.layout}>
        <section className={`${admin.panel} ${styles.section}`} aria-labelledby="by-area">
          <h2 id="by-area" className={admin.sectionTitle}>
            Avance por área
          </h2>
          <Legend />
          <ul className={styles.areas}>
            {data.byArea.map((a) => {
              const p = pct(a.completed, a.completed + a.pending);
              return (
                <li key={a.area}>
                  <button
                    type="button"
                    className={styles.area}
                    aria-pressed={a.area === area}
                    title={a.area === area ? 'Quitar filtro' : 'Filtrar por esta área'}
                    onClick={() => onArea(a.area)}
                  >
                    <span className={styles.areaName}>
                      <span>{a.area || 'Sin área'}</span>
                      <strong>{p} %</strong>
                    </span>
                    <span
                      className={styles.bar}
                      role="img"
                      aria-label={`${a.completed} completados, ${a.pending} pendientes`}
                    >
                      <span style={{ width: `${p}%` }} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={admin.panel} aria-labelledby="detail">
          <div className={styles.section}>
            <h2 id="detail" className={admin.sectionTitle}>
              Detalle
            </h2>
          </div>
          <div className={admin.tableWrap}>
            <table className={admin.table}>
              <thead>
                <tr>
                  <th scope="col">Nómina</th>
                  <th scope="col">Nombre</th>
                  <th scope="col">Área</th>
                  <th scope="col">Responsable</th>
                  {showType && <th scope="col">Tipo</th>}
                  {showClient && <th scope="col">Cliente</th>}
                  <th scope="col">Curso</th>
                  {showQem && <th scope="col">ZF QEM – 5P</th>}
                  <th scope="col">Estatus</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={`${r.employee}|${r.course}`}>
                    <td className={admin.mono}>{r.employee}</td>
                    <td>
                      {r.name}
                      {r.position && (
                        <>
                          <br />
                          <span className="hint">{r.position}</span>
                        </>
                      )}
                    </td>
                    <td>{r.area}</td>
                    <td className={admin.nowrap}>{r.responsible}</td>
                    {showType && <td>{r.type}</td>}
                    {showClient && <td>{r.client}</td>}
                    <td>{r.course}</td>
                    {showQem && <td>{r.qem}</td>}
                    <td>
                      <span className={`${styles.status} ${styles[r.status]}`}>
                        {COMPETENCE_STATUS[r.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={styles.section}>
            <Pager
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              label="cursos"
              onChange={onPage}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

// ── Plan anual de capacitación ──────────────────────────────────────────────────────────────

const PLAN_FILTERS = ['course', 'classification', 'year', 'month'] as const;
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const monthName = (m: string, opts: Intl.DateTimeFormatOptions = { month: 'long' }) =>
  new Date(2000, Number(m) - 1, 1).toLocaleDateString('es-MX', opts);
/** 'AAAA-MM-DD' → '31 ene 2026' (sin pasar por UTC, que cambiaría el día). */
const dayText = (d: string) => {
  const [y = 0, m = 1, day = 1] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

/** Plan anual: cumplimiento por mes (completado / planeado) y los cursos programados. */
export function PlanPage() {
  const filters = useUrlFilters(PLAN_FILTERS);
  const data = useQuery({
    queryKey: ['competences', 'plan', filters.values],
    queryFn: () => api<PlanResult>('/competences/plan', { method: 'POST', body: filters.values }),
    placeholderData: keepPreviousData,
  });
  const o = data.data?.options;
  const filtering = Object.values(filters.values).some(Boolean);

  return (
    <div className={styles.page}>
      <div className={admin.pageHead}>
        <div>
          <h1 className={admin.pageTitle}>Plan anual de capacitación</h1>
          <p className={admin.pageSub}>
            Cumplimiento = completado / planeado. Solo cuentan los cursos con asistencia registrada.
          </p>
        </div>
      </div>

      <form
        className={bar.bar}
        role="search"
        aria-label="Filtros"
        onSubmit={(e) => e.preventDefault()}
      >
        <Select
          id="p-course"
          label="Curso"
          value={filters.values.course}
          options={o?.courses ?? []}
          onChange={(course) => filters.set({ course })}
        />
        <Select
          id="p-class"
          label="Clasificación"
          value={filters.values.classification}
          options={o?.classifications ?? []}
          onChange={(classification) => filters.set({ classification })}
        />
        <Select
          id="p-year"
          label="Año"
          value={filters.values.year}
          options={o?.years ?? []}
          onChange={(year) => filters.set({ year })}
        />
        <Select
          id="p-month"
          label="Mes"
          value={filters.values.month}
          options={MONTHS}
          format={(m) => monthName(m)}
          onChange={(month) => filters.set({ month })}
        />
        <button
          type="button"
          className="btn"
          onClick={() => filters.set({ course: '', classification: '', year: '', month: '' })}
        >
          <Eraser size={16} aria-hidden="true" /> Limpiar
        </button>
      </form>

      {data.isPending ? (
        <Spinner />
      ) : data.isError ? (
        <ErrorState message={errorMessage(data.error)} onRetry={() => void data.refetch()} />
      ) : data.data.rows.length === 0 ? (
        <EmptyState title={filtering ? 'Sin resultados' : 'Aún no hay plan anual'}>
          {filtering
            ? 'Prueba con otros filtros o límpialos.'
            : 'Importa el Excel del plan anual desde "Importar datos".'}
        </EmptyState>
      ) : (
        <PlanView data={data.data} busy={data.isFetching} />
      )}
    </div>
  );
}

function PlanView({ data, busy }: { data: PlanResult; busy: boolean }) {
  const average = data.average === null ? null : Math.round(data.average * 100);
  const planned = data.rows.reduce((n, r) => n + r.planned, 0);
  const completed = data.rows.reduce((n, r) => n + (r.completed ?? 0), 0);
  return (
    <div aria-busy={busy}>
      <div className={cert.stats}>
        <div className={cert.stat}>
          <Donut value={average ?? 0} />
          <span>
            <span className={cert.statValue}>{average === null ? '—' : `${average} %`}</span>
            <span className={cert.statLabel}>Cumplimiento promedio</span>
          </span>
        </div>
        <Stat
          icon={<CalendarDays size={20} />}
          label="Cursos programados"
          value={data.rows.length}
        />
        <Stat
          icon={<ListChecks size={20} />}
          label="Personas planeadas · completadas"
          value={`${planned.toLocaleString('es-MX')} · ${completed.toLocaleString('es-MX')}`}
        />
      </div>

      {data.byMonth.length > 0 && (
        <section className={`${admin.panel} ${styles.section}`} aria-labelledby="by-month">
          <h2 id="by-month" className={admin.sectionTitle}>
            Cumplimiento por mes
          </h2>
          <div className={styles.legend}>
            <span>
              <i className={styles.doneKey} /> Cumplimiento
            </span>
            <span>
              <i className={styles.goalKey} /> Meta 80 %
            </span>
          </div>
          <div className={styles.months}>
            {data.byMonth.map((m) => {
              const p = Math.round(m.average * 100);
              const [y = '', mo = '01'] = m.month.split('-');
              return (
                <div key={m.month} className={styles.month}>
                  <strong>{p} %</strong>
                  <span className={styles.column} role="img" aria-label={`${p} %`}>
                    <span style={{ height: `${p}%` }} />
                  </span>
                  <span className={styles.monthName}>
                    {monthName(mo, { month: 'short' })} {y.slice(2)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className={admin.panel} aria-labelledby="plan-rows">
        <div className={styles.section}>
          <h2 id="plan-rows" className={admin.sectionTitle}>
            Cursos
          </h2>
        </div>
        <div className={admin.tableWrap}>
          <table className={admin.table}>
            <thead>
              <tr>
                <th scope="col">Curso</th>
                <th scope="col">Clasificación</th>
                <th scope="col">Fecha</th>
                <th scope="col" className={admin.num}>
                  Planeado
                </th>
                <th scope="col" className={admin.num}>
                  Completado
                </th>
                <th scope="col" className={admin.num}>
                  %
                </th>
                <th scope="col">Instructor</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.course}</td>
                  <td>{r.classification}</td>
                  <td className={admin.nowrap}>{dayText(r.date)}</td>
                  <td className={admin.num}>{r.planned}</td>
                  <td className={admin.num}>{r.completed ?? '—'}</td>
                  <td className={`${admin.num} ${admin.nowrap}`}>
                    {r.completed === null || r.planned === 0
                      ? '—'
                      : `${Math.min(100, pct(r.completed, r.planned))} %`}
                  </td>
                  <td>{r.instructor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
