import { useInfiniteQuery } from '@tanstack/react-query';
import { Award, ChevronDown, Grid3x3, Layers, Users } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import {
  LEVEL_NAME,
  levelPct,
  LEVELS,
  type MatrixResult,
  type Operation,
} from '../../../shared/schemas.ts';
import { LevelPie } from '../components/LevelPie.tsx';
import { api, errorMessage } from '../api/client.ts';
import { FilterBar, useFilters } from '../components/FilterBar.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useDebounced, useFilterOptions } from '../hooks/useFilterOptions.ts';
import admin from './admin/admin.module.css';
import cert from './certifications.module.css';
import styles from './matrix.module.css';

const PAGE_SIZE = 24;

type Person = MatrixResult['items'][number];
type Skill = Operation & { level: number };

const initials = (name: string) =>
  name
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

/** Cuántas habilidades hay en cada nivel (índice 0 = 25 %). */
const countLevels = (skills: { level: number }[]) =>
  LEVELS.map((l) => skills.filter((s) => s.level === l).length);

/** Barra de colores con el reparto por nivel. */
function LevelBar({ counts }: { counts: number[] }) {
  return (
    <span
      className={cert.bar}
      role="img"
      aria-label={counts.map((n, i) => `${n} en ${levelPct(i + 1)}`).join(', ')}
    >
      {counts.map(
        (n, i) => n > 0 && <span key={i} className={styles[`l${i + 1}`]} style={{ flexGrow: n }} />,
      )}
    </span>
  );
}

/** Matriz de habilidades en tarjetas: una por persona, con sus operaciones agrupadas por línea. */
export function MatrixPage() {
  const filters = useFilters();
  const options = useFilterOptions();
  const [employee, setEmployee] = useState('');
  const person = useDebounced(employee.trim());
  const body = { ...filters.values, employee: person };
  const pg = filters.values.pg;

  const query = useInfiniteQuery({
    queryKey: ['matrix', body],
    queryFn: ({ pageParam }) =>
      api<MatrixResult>('/matrix', {
        method: 'POST',
        body: { ...body, page: pageParam, pageSize: PAGE_SIZE },
      }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
  });
  const first = query.data?.pages[0];
  const people = query.data?.pages.flatMap((p) => p.items) ?? [];
  const operations = new Map(first?.columns.map((o) => [o.code, o]));

  return (
    <>
      <div className={admin.pageHead}>
        <div>
          <h1 className={admin.pageTitle}>Matriz de habilidades</h1>
          <p className={admin.pageSub}>Qué sabe hacer cada persona y en qué nivel.</p>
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

      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : !first || first.total === 0 ? (
        <EmptyState title="Sin resultados">Cambia o limpia los filtros.</EmptyState>
      ) : (
        <>
          <div className={cert.stats}>
            <Stat icon={<Users size={20} />} label="Personas" value={first.total} />
            <Stat
              icon={<Grid3x3 size={20} />}
              label="Líneas"
              value={new Set(first.columns.map((o) => o.line)).size}
            />
            <Stat icon={<Layers size={20} />} label="Operaciones" value={first.columns.length} />
          </div>

          <div className={cert.legend} style={{ marginBottom: 14 }}>
            {LEVELS.map((l) => (
              <span key={l}>
                <LevelPie level={l} /> {levelPct(l)} {LEVEL_NAME[l]}
              </span>
            ))}
          </div>

          <ul className={styles.people}>
            {people.map((p) => (
              <PersonCard key={p.id} person={p} operations={operations} />
            ))}
          </ul>

          <div className={cert.more}>
            <span className="hint">
              {people.length} de {first.total} personas
            </span>
            {query.hasNextPage && (
              <button
                type="button"
                className="btn"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? 'Cargando…' : 'Ver más'}
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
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

function PersonCard({
  person,
  operations,
}: {
  person: Person;
  operations: Map<string, Operation>;
}) {
  const skills: Skill[] = Object.entries(person.levels).flatMap(([code, level]) => {
    const op = operations.get(code);
    return op ? [{ ...op, level }] : [];
  });
  const lines = [...new Set(skills.map((s) => s.line))];

  return (
    <li className={styles.personCard}>
      <div className={styles.personHead}>
        <span className={cert.avatar} aria-hidden="true">
          {initials(person.name)}
        </span>
        <div className={styles.personName}>
          <Link to={`/personas/${person.id}`} className={cert.name}>
            {person.name}
          </Link>
          <span className="hint">
            Nómina {person.id} · {skills.length} {skills.length === 1 ? 'operación' : 'operaciones'}
          </span>
        </div>
      </div>

      <LevelBar counts={countLevels(skills)} />

      <ul className={styles.personLines}>
        {lines.map((line) => {
          const inLine = skills.filter((s) => s.line === line);
          return (
            <li key={line}>
              <details>
                <summary className={styles.lineSummary}>
                  <ChevronDown size={16} aria-hidden="true" className={styles.chevron} />
                  <span className={styles.lineLabel}>{line}</span>
                  <span className={styles.dots} aria-hidden="true">
                    {countLevels(inLine).map(
                      (n, i) =>
                        n > 0 && (
                          <span key={i} className={`${styles.dot} ${styles[`l${i + 1}`]}`}>
                            {n}
                          </span>
                        ),
                    )}
                  </span>
                </summary>
                <ul className={styles.skills}>
                  {inLine.map((s) => (
                    <li key={s.code}>
                      <span>{s.name}</span>
                      <span className={`${styles.level} ${styles[`l${s.level}`]}`}>
                        <LevelPie level={s.level} />
                        {levelPct(s.level)} · {LEVEL_NAME[s.level]}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </li>
  );
}
