import { Eraser } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { FilterOptions, MatrixFilters } from '../../../shared/schemas.ts';
import { useFilterOptions } from '../hooks/useFilterOptions.ts';
import styles from './FilterBar.module.css';

const KEYS = ['line', 'pg', 'operation', 'motive'] as const;
type SelectKey = (typeof KEYS)[number];

// La persona buscada vive solo en memoria (nunca en la URL: puede ser un nombre); los demás
// filtros van en la URL y por eso se conservan al cambiar entre Matriz y Certificaciones.
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? ''])) as Record<
    SelectKey,
    string
  >;
  const set = (patch: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        return next;
      },
      { replace: true },
    );
  return { values, params, set, query: params.size > 0 ? `?${params}` : '' };
}

const unique = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'es'));

/** Opciones en cascada: las líneas dependen del PG, y las operaciones de la línea y el PG. */
function choices(o: FilterOptions, f: Pick<MatrixFilters, 'line' | 'pg'>) {
  const inPg = o.operations.filter((x) => !f.pg || x.pg === f.pg);
  // Lo que solo está en el historial no tiene PG: se ofrece cuando no se filtra por PG.
  const past = f.pg ? [] : o.past;
  const all = [...inPg, ...past];
  return {
    line: unique(all.map((x) => x.line)),
    pg: o.pgs,
    operation: unique(
      all.filter((x) => x.name && (!f.line || x.line === f.line)).map((x) => x.name),
    ),
    motive: o.motives,
  };
}

const LABEL: Record<SelectKey, string> = {
  line: 'Línea',
  pg: 'PG’s',
  operation: 'Operaciones',
  motive: 'Motivo',
};

interface Props {
  filters: ReturnType<typeof useFilters>;
  employee: string;
  onEmployee: (value: string) => void;
  /** Filtros propios de la página (fechas) y botones. */
  children?: ReactNode;
}

/** Barra de filtros que comparten la matriz y las certificaciones. */
export function FilterBar({ filters, employee, onEmployee, children }: Props) {
  const options = useFilterOptions();
  const { values, set } = filters;
  const lists = options.data ? choices(options.data, values) : null;

  const change = (key: SelectKey, value: string) => {
    const patch: Record<string, string> = { [key]: value };
    // Al cambiar un filtro se limpian los que dependen de él.
    if (key === 'pg') Object.assign(patch, { line: '', operation: '' });
    if (key === 'line') patch.operation = '';
    set(patch);
  };

  return (
    <form
      className={styles.bar}
      role="search"
      aria-label="Filtros"
      onSubmit={(e) => e.preventDefault()}
    >
      {KEYS.map((key) => (
        <div className="field" key={key}>
          <label htmlFor={`f-${key}`}>{LABEL[key]}</label>
          <select
            id={`f-${key}`}
            className="select"
            value={values[key]}
            onChange={(e) => change(key, e.target.value)}
          >
            <option value="">Todos</option>
            {/* Un valor de la URL que ya no existe se muestra para poder quitarlo. */}
            {values[key] && !lists?.[key].includes(values[key]) && (
              <option value={values[key]}>{values[key]}</option>
            )}
            {lists?.[key].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
      ))}
      <div className="field">
        <label htmlFor="f-employee">Código de empleado</label>
        <input
          id="f-employee"
          type="search"
          className="input"
          value={employee}
          onChange={(e) => onEmployee(e.target.value)}
          placeholder="Nómina o nombre"
          autoComplete="off"
          maxLength={100}
        />
      </div>
      {children}
      <button
        type="button"
        className="btn"
        onClick={() => {
          set({ line: '', pg: '', operation: '', motive: '', from: '', to: '' });
          onEmployee('');
        }}
      >
        <Eraser size={16} aria-hidden="true" /> Limpiar
      </button>
    </form>
  );
}
