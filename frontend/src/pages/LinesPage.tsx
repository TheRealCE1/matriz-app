import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  CATEGORY_LABEL,
  LEVEL_NAME,
  levelPct,
  LEVELS,
  type LineOverview,
} from '../../../shared/schemas.ts';
import { api, errorMessage } from '../api/client.ts';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useFilterOptions } from '../hooks/useFilterOptions.ts';
import admin from './admin/admin.module.css';
import styles from './lines.module.css';

/** Círculo relleno al 25/50/75/100 % (mismo símbolo que la matriz en Excel). */
function Pie({ level }: { level: number }) {
  const a = (level / 4) * 2 * Math.PI;
  const [x, y] = [Math.sin(a) * 8, -Math.cos(a) * 8];
  return (
    <svg viewBox="-10 -10 20 20" width="20" height="20" role="img" aria-label={levelPct(level)}>
      <circle r="8" fill="#fff" stroke="currentColor" strokeWidth="1.5" />
      {level === 4 ? (
        <circle r="8" fill="currentColor" />
      ) : (
        <path d={`M0 0V-8A8 8 0 ${level > 2 ? 1 : 0} 1 ${x} ${y}Z`} fill="currentColor" />
      )}
    </svg>
  );
}

/** Vista general por línea: quién está en la línea y qué operaciones tiene certificadas. */
export function LinesPage() {
  const [params, setParams] = useSearchParams();
  const line = params.get('linea') ?? '';
  const [others, setOthers] = useState(false);
  const operations = useFilterOptions().data?.operations ?? [];
  const byPg = new Map<string, Set<string>>();
  for (const o of operations) {
    const pg = o.pg || 'Sin PG';
    byPg.set(pg, (byPg.get(pg) ?? new Set()).add(o.line));
  }

  const query = useQuery({
    queryKey: ['line', line],
    queryFn: () => api<LineOverview>('/line', { method: 'POST', body: { line } }),
    enabled: !!line,
  });
  // Muchas líneas del catálogo no se llaman igual que la "línea" de RH (p. ej. "MONTAJE B6" vs
  // "LÍNEA B6 NIVOMAT"): si nadie está asignado por nombre, se muestra a todos los certificados.
  const noneAssigned = !!query.data && !query.data.people.some((p) => p.inLine);
  const data = query.data && {
    ...query.data,
    people: query.data.people.filter((p) => others || noneAssigned || p.inLine),
  };

  return (
    <>
      <div className={admin.pageHead}>
        <div>
          <h1 className={admin.pageTitle}>Vista por línea</h1>
          <p className={admin.pageSub}>Quién está en cada línea y qué certificaciones tiene.</p>
        </div>
      </div>

      <div className={`${admin.panel} ${admin.filters}`}>
        <div className="field">
          <label htmlFor="line">Línea</label>
          <select
            id="line"
            className="select"
            value={line}
            onChange={(e) => setParams(e.target.value ? { linea: e.target.value } : {})}
          >
            <option value="">Elige una línea…</option>
            {[...byPg].map(([pg, lines]) => (
              <optgroup key={pg} label={pg}>
                {[...lines].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <label className={admin.nowrap}>
          <input type="checkbox" checked={others} onChange={(e) => setOthers(e.target.checked)} />{' '}
          Incluir a personas de otras líneas con operaciones de esta certificadas
        </label>
      </div>

      {!line ? (
        <EmptyState title="Elige una línea">Se muestra su gente y sus certificaciones.</EmptyState>
      ) : query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : !data || data.people.length === 0 ? (
        <EmptyState title="Sin personas en esta línea" />
      ) : (
        <section className={admin.panel}>
          {noneAssigned && (
            <p className="alert alert-info" style={{ marginBottom: 12 }}>
              Ninguna persona tiene esta línea como su línea asignada (el nombre no coincide con el
              del headcount/RH). Se muestran todas las personas con alguna operación de esta línea
              certificada.
            </p>
          )}
          <div className={styles.legend}>
            {(['C', 'B', 'A'] as const).map((c) => (
              <span key={c}>
                <i className={styles[`cat${c}`]} aria-hidden="true" /> {CATEGORY_LABEL[c]}
              </span>
            ))}
            {LEVELS.map((l) => (
              <span key={l}>
                <Pie level={l} /> {levelPct(l)} {LEVEL_NAME[l]}
              </span>
            ))}
          </div>
          <div className={styles.wrap}>
            <table className={styles.grid}>
              <caption className={admin.captionLeft}>
                {line} · {data.people.length} personas · {data.columns.length} operaciones
              </caption>
              <thead>
                <tr>
                  <th scope="col">Nómina</th>
                  <th scope="col">Nombre</th>
                  <th scope="col">Turno</th>
                  <th scope="col">Línea</th>
                  <th scope="col">Puesto</th>
                  {data.columns.map((o) => (
                    <th
                      key={o.code}
                      scope="col"
                      className={`${styles.op} ${styles[`cat${o.category}`]}`}
                      title={`${o.code} · ${CATEGORY_LABEL[o.category]}`}
                    >
                      <span>{[o.zone, o.name].filter(Boolean).join(' · ')}</span>
                    </th>
                  ))}
                  {LEVELS.map((l) => (
                    <th key={l} scope="col" className={styles.op} title={LEVEL_NAME[l]}>
                      <Pie level={l} />
                    </th>
                  ))}
                  <th scope="col" className={styles.op}>
                    <span>Número de certificaciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => {
                  const levels = Object.values(p.levels);
                  return (
                    <tr key={p.id} className={p.inLine || noneAssigned ? undefined : styles.other}>
                      <td className={admin.mono}>{p.id}</td>
                      <td className={admin.nowrap}>
                        <Link to={`/personas/${p.id}`}>{p.name}</Link>
                      </td>
                      <td className={admin.nowrap}>{p.shift}</td>
                      <td className={admin.nowrap}>{p.area}</td>
                      <td className={admin.nowrap}>{p.position}</td>
                      {data.columns.map((o) => (
                        <td key={o.code} className={styles.cell}>
                          {p.levels[o.code] ? <Pie level={p.levels[o.code] ?? 0} /> : null}
                        </td>
                      ))}
                      {LEVELS.map((l) => (
                        <td key={l} className={styles.count}>
                          {levels.filter((v) => v === l).length}
                        </td>
                      ))}
                      <td className={styles.count}>
                        <strong>{levels.length}</strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={5}>
                    Personas certificadas por operación
                  </th>
                  {data.columns.map((o) => (
                    <td key={o.code} className={styles.count}>
                      {data.people.filter((p) => p.levels[o.code]).length}
                    </td>
                  ))}
                  {LEVELS.map((l) => (
                    <td key={l} className={styles.count}>
                      {data.people.reduce(
                        (n, p) => n + Object.values(p.levels).filter((v) => v === l).length,
                        0,
                      )}
                    </td>
                  ))}
                  <td className={styles.count}>
                    {data.people.reduce((n, p) => n + Object.keys(p.levels).length, 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
