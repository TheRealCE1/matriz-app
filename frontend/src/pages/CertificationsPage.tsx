import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { CalendarDays, Clock, Grid3x3, Layers, Plus, Users } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import {
  type CertificationItem,
  type CertificationsResult,
  type CertificationsSummary,
  LEVEL_NAME,
  levelPct,
  LEVELS,
} from '../../../shared/schemas.ts';
import { LevelPie } from '../components/LevelPie.tsx';
import { api, errorMessage } from '../api/client.ts';
import { FilterBar, useFilters } from '../components/FilterBar.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { useDebounced } from '../hooks/useFilterOptions.ts';
import admin from './admin/admin.module.css';
import styles from './certifications.module.css';
import levels from './matrix.module.css';

const PAGE_SIZE = 20;
/** Líneas visibles antes de "Ver todas". */
const TOP_LINES = 8;

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Fecha 'AAAA-MM-DD' real; una inválida escrita en la URL se ignora en lugar de dar error. */
const validDay = (v: string | null) => {
  const d = v ? new Date(`${v}T00:00:00Z`) : null;
  return v &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    d &&
    !Number.isNaN(d.getTime()) &&
    d.toISOString().startsWith(v)
    ? v
    : '';
};

/** Rangos rápidos de fecha; `from` vacío = sin límite. */
function presets() {
  const today = new Date();
  const daysAgo = (n: number) => isoDay(new Date(Date.now() - n * 86_400_000));
  return [
    { label: 'Todo', from: '', to: '' },
    { label: 'Últimos 7 días', from: daysAgo(7), to: '' },
    { label: 'Últimos 30 días', from: daysAgo(30), to: '' },
    { label: 'Este mes', from: isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), to: '' },
    { label: 'Este año', from: `${today.getFullYear()}-01-01`, to: '' },
  ];
}

/** 'AAAA-MM-DDTHH:MM:SS' (hora local de planta) → fecha legible y "hace N días". */
function when(completedAt: string) {
  const [y = 0, mo = 1, d = 1, h = 0, mi = 0] = completedAt.split(/[-T:]/).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  const relative = days <= 0 ? 'Hoy' : days === 1 ? 'Ayer' : days < 31 ? `Hace ${days} días` : null;
  const text = date.toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const time = date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
  return { relative, text, time };
}

const initials = (name: string) =>
  name
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

const hoursText = (h: number) => `${Math.round(h * 100) / 100} h`;

/** Certificaciones: resumen, avance por línea y actividad, en tarjetas en lugar de tablas. */
export function CertificationsPage() {
  const { user } = useAuth();
  const filters = useFilters();
  const [employee, setEmployee] = useState('');
  const person = useDebounced(employee.trim());
  const from = validDay(filters.params.get('from'));
  const to = validDay(filters.params.get('to'));
  const body = { ...filters.values, employee: person, from, to };

  const summary = useQuery({
    queryKey: ['certifications', 'summary', body],
    queryFn: () => api<CertificationsSummary>('/certifications/summary', { method: 'POST', body }),
    placeholderData: keepPreviousData,
  });
  const filtering = Object.values(body).some(Boolean);
  const ranges = presets();
  const custom = !ranges.some((r) => r.from === from && r.to === to);

  return (
    <>
      <div className={admin.pageHead}>
        <div>
          <h1 className={admin.pageTitle}>Certificaciones</h1>
          <p className={admin.pageSub}>Quién se certificó, en qué línea y cuándo.</p>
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

      <FilterBar filters={filters} employee={employee} onEmployee={setEmployee} />

      <div className={styles.ranges} role="group" aria-label="Periodo">
        <CalendarDays size={16} aria-hidden="true" className={styles.rangesIcon} />
        {ranges.map((r) => (
          <button
            key={r.label}
            type="button"
            className={styles.range}
            aria-pressed={r.from === from && r.to === to}
            onClick={() => filters.set({ from: r.from, to: r.to })}
          >
            {r.label}
          </button>
        ))}
        <details className={styles.customRange} open={custom}>
          <summary className={styles.range} aria-pressed={custom}>
            Elegir fechas
          </summary>
          <div className={styles.customFields}>
            <label>
              Desde
              <input
                type="date"
                className="input"
                value={from}
                max={to || undefined}
                onChange={(e) => filters.set({ from: e.target.value })}
              />
            </label>
            <label>
              Hasta
              <input
                type="date"
                className="input"
                value={to}
                min={from || undefined}
                onChange={(e) => filters.set({ to: e.target.value })}
              />
            </label>
          </div>
        </details>
      </div>

      {summary.isPending ? (
        <Spinner />
      ) : summary.isError ? (
        <ErrorState message={errorMessage(summary.error)} onRetry={() => void summary.refetch()} />
      ) : summary.data.people === 0 ? (
        <EmptyState title={filtering ? 'Sin resultados' : 'Aún no hay certificaciones'}>
          {filtering
            ? 'Prueba con otro periodo o limpia los filtros.'
            : 'Smart Factory puede importar el historial; las nuevas se registran desde esta página.'}
        </EmptyState>
      ) : (
        <div aria-busy={summary.isFetching}>
          {/* La llave reinicia la lista cuando cambian los filtros. */}
          <Activity
            key={JSON.stringify(body)}
            body={body}
            summary={summary.data}
            onLine={(line) => filters.set({ line, operation: '' })}
          />
        </div>
      )}
    </>
  );
}

type Body = Record<string, string>;

function Activity({
  body,
  summary,
  onLine,
}: {
  body: Body;
  summary: CertificationsSummary;
  onLine: (line: string) => void;
}) {
  const [sort, setSort] = useState<'date' | 'employee'>('date');
  const list = useInfiniteQuery({
    queryKey: ['certifications', 'list', sort, body],
    queryFn: ({ pageParam }) =>
      api<CertificationsResult>('/certifications/query', {
        method: 'POST',
        body: { ...body, sort, page: pageParam, pageSize: PAGE_SIZE },
      }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
  });
  const first = list.data?.pages[0];
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      <div className={styles.stats}>
        <Stat icon={<Users size={20} />} label="Personas certificadas" value={summary.people} />
        <Stat icon={<Layers size={20} />} label="Certificaciones" value={first?.total ?? '…'} />
        <Stat
          icon={<Clock size={20} />}
          label="Horas de certificación"
          value={first ? hoursText(first.hours) : '…'}
        />
        <Stat icon={<Grid3x3 size={20} />} label="Líneas" value={summary.lines.length} />
      </div>

      <div className={styles.layout}>
        <Lines summary={summary} onLine={onLine} />

        <section className={`${admin.panel} ${styles.feed}`} aria-labelledby="activity">
          <div className={styles.feedHead}>
            <h2 id="activity" className={admin.sectionTitle}>
              Actividad
            </h2>
            <div className={styles.toggle} role="group" aria-label="Ordenar">
              {(
                [
                  ['date', 'Más recientes'],
                  ['employee', 'Por persona'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={sort === value}
                  onClick={() => setSort(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {list.isPending ? (
            <Spinner />
          ) : list.isError ? (
            <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
          ) : (
            <>
              <ul className={styles.cards}>
                {items.map((c) => (
                  <Card key={c.id} c={c} />
                ))}
              </ul>
              <div className={styles.more}>
                <span className="hint">
                  {items.length} de {first?.total ?? 0}
                </span>
                {list.hasNextPage && (
                  <button
                    type="button"
                    className="btn"
                    disabled={list.isFetchingNextPage}
                    onClick={() => void list.fetchNextPage()}
                  >
                    {list.isFetchingNextPage ? 'Cargando…' : 'Ver más'}
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statIcon} aria-hidden="true">
        {icon}
      </span>
      <span>
        <span className={styles.statValue}>{value}</span>
        <span className={styles.statLabel}>{label}</span>
      </span>
    </div>
  );
}

/** Avance por línea: barra con el nivel más reciente de cada persona. */
function Lines({
  summary,
  onLine,
}: {
  summary: CertificationsSummary;
  onLine: (line: string) => void;
}) {
  const [all, setAll] = useState(false);
  const sorted = [...summary.lines].sort((a, b) => b.people - a.people);
  const shown = all ? sorted : sorted.slice(0, TOP_LINES);

  return (
    <section className={`${admin.panel} ${styles.lines}`} aria-labelledby="by-line">
      <h2 id="by-line" className={admin.sectionTitle}>
        Por línea
      </h2>
      <p className="hint">Cada persona cuenta una vez, con su nivel más reciente.</p>
      <div className={styles.legend}>
        {LEVELS.map((l) => (
          <span key={l}>
            <LevelPie level={l} /> {levelPct(l)} {LEVEL_NAME[l]}
          </span>
        ))}
      </div>
      <ul className={styles.lineList}>
        {shown.map((r) => {
          const counts = [r.l1, r.l2, r.l3, r.l4];
          return (
            <li key={r.line}>
              <button
                type="button"
                className={styles.line}
                onClick={() => onLine(r.line)}
                title="Filtrar por esta línea"
              >
                <span className={styles.lineName}>
                  <span>{r.line}</span>
                  <strong>
                    {r.people} {r.people === 1 ? 'persona' : 'personas'}
                  </strong>
                </span>
                <span
                  className={styles.bar}
                  role="img"
                  aria-label={counts.map((n, i) => `${n} en ${levelPct(i + 1)}`).join(', ')}
                >
                  {counts.map(
                    (n, i) =>
                      n > 0 && (
                        <span key={i} className={levels[`l${i + 1}`]} style={{ flexGrow: n }} />
                      ),
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {sorted.length > TOP_LINES && (
        <button type="button" className="btn btn-sm" onClick={() => setAll((a) => !a)}>
          {all ? 'Ver menos' : `Ver las ${sorted.length} líneas`}
        </button>
      )}
    </section>
  );
}

function Card({ c }: { c: CertificationItem }) {
  const w = when(c.completedAt);
  return (
    <li className={styles.card}>
      <span className={styles.avatar} aria-hidden="true">
        {initials(c.name)}
      </span>
      <div className={styles.cardBody}>
        <div className={styles.cardTop}>
          <Link to={`/personas/${c.employee}`} className={styles.name}>
            {c.name}
          </Link>
          <span className={`${levels.level} ${levels[`l${c.level}`]}`}>
            <LevelPie level={c.level} />
            {levelPct(c.level)} · {LEVEL_NAME[c.level]}
          </span>
        </div>
        <p className={styles.what}>
          {c.operation ? (
            <>
              {c.operation} <span className={styles.muted}>en</span> {c.line}
            </>
          ) : (
            c.line
          )}
        </p>
        <div className={styles.meta}>
          <span title={`${w.text} ${w.time}`}>
            <CalendarDays size={14} aria-hidden="true" /> {w.relative ?? w.text}
            {w.relative && <span className={styles.muted}> · {w.text}</span>}
          </span>
          {c.hours !== null && (
            <span>
              <Clock size={14} aria-hidden="true" /> {hoursText(c.hours)}
            </span>
          )}
          {c.motive && <span className="chip">{c.motive}</span>}
          <span className={styles.muted}>
            Nómina {c.employee} · Folio {c.id}
          </span>
        </div>
      </div>
    </li>
  );
}
