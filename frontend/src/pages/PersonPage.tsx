import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Award, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  type Category,
  CATEGORY_LABEL,
  LEVEL_NAME,
  levelPct,
  LEVELS,
  type Operation,
  PERSON_FIELD_LABEL,
  type PersonBody,
  type PersonRecord,
} from '../../../shared/schemas.ts';
import { LevelPie } from '../components/LevelPie.tsx';
import { api, ApiError, errorMessage } from '../api/client.ts';
import { OperationPicker } from '../components/OperationPicker.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useToast } from '../components/Toast.tsx';
import { useAuth } from '../hooks/useAuth.tsx';
import { useFilterOptions } from '../hooks/useFilterOptions.ts';
import admin from './admin/admin.module.css';
import styles from './matrix.module.css';

// Se carga bajo demanda: la librería de QR no hace falta hasta abrir un perfil.
const QrCode = lazy(() => import('../components/QrCode.tsx'));

const CATEGORIES = Object.keys(CATEGORY_LABEL) as Category[];

/** Perfil: habilidades por línea y criticidad, cursos y objetivos. */
export function PersonPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: ['person', id],
    queryFn: () => api<PersonRecord>(`/people/${encodeURIComponent(id)}`),
  });

  if (query.isPending) return <Spinner />;
  if (query.error instanceof ApiError && [400, 404].includes(query.error.status)) {
    return (
      <EmptyState
        title="No encontramos a esa persona"
        actions={
          <Link to="/personas" className="btn">
            Buscar personas
          </Link>
        }
      >
        Revisa la nómina{id ? ` (${id})` : ''}.
      </EmptyState>
    );
  }
  if (query.isError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  const p = query.data;
  const canEdit = !!user && user.role !== 'consulta';

  return (
    <>
      <Link to="/personas" className={admin.backLink}>
        <ArrowLeft size={16} aria-hidden="true" /> Buscar personas
      </Link>
      <section className={`${admin.panel} ${admin.personCard}`}>
        <div className={admin.pageHead} style={{ margin: 0 }}>
          <div>
            <h1 className={admin.pageTitle}>
              {p.name}{' '}
              {!p.active && (
                <span className="chip" style={{ color: 'var(--c-danger)' }}>
                  Baja
                </span>
              )}
            </h1>
            <p className={admin.pageSub}>
              {[`Nómina ${p.id}`, p.area, p.machine && `Máquina ${p.machine}`, p.position, p.shift]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {canEdit && !editing && (
            <div className={admin.rowActions}>
              <button type="button" className="btn" onClick={() => setEditing(true)}>
                <Pencil size={16} aria-hidden="true" /> Editar
              </button>
              <Link to={`/certificaciones/nueva?nomina=${p.id}`} className="btn btn-primary">
                <Award size={16} aria-hidden="true" /> Certificar
              </Link>
            </div>
          )}
        </div>
        <dl className={admin.facts}>
          <div>
            <dt>Líneas</dt>
            <dd>{new Set(p.skills.map((s) => s.line)).size}</dd>
          </div>
          <div>
            <dt>Operaciones</dt>
            <dd>{p.skills.length}</dd>
          </div>
          <div>
            <dt>Certificaciones en historial</dt>
            <dd>{p.certifications}</dd>
          </div>
        </dl>
        <Suspense fallback={null}>
          <QrCode id={p.id} />
        </Suspense>
      </section>
      {editing ? <Editor person={p} onDone={() => setEditing(false)} /> : <Details person={p} />}
    </>
  );
}

function Details({ person: p }: { person: PersonRecord }) {
  const lines = [...new Set(p.skills.map((s) => s.line))];
  return (
    <>
      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Líneas y habilidades</h2>
        {lines.length === 0 && <EmptyState title="Sin habilidades registradas" />}
        {lines.map((line) => (
          <div key={line}>
            <h3>{line}</h3>
            {CATEGORIES.map((c) => {
              const list = p.skills.filter((s) => s.line === line && s.category === c);
              return (
                list.length > 0 && (
                  <details key={c}>
                    <summary className={admin.summary}>
                      {CATEGORY_LABEL[c]} ({list.length})
                    </summary>
                    {list.map((s) => (
                      <div key={s.code} className={styles.row}>
                        <span>{s.name}</span>
                        <span className={`${styles.level} ${styles[`l${s.level}`]}`}>
                          <LevelPie level={s.level} />
                          {levelPct(s.level)} · {LEVEL_NAME[s.level]}
                        </span>
                      </div>
                    ))}
                  </details>
                )
              );
            })}
          </div>
        ))}
      </section>
      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Cursos tomados</h2>
        {p.courses.length === 0 && <p className="hint">Sin cursos registrados.</p>}
        {p.courses.map((c) => (
          <div key={`${c.course}|${c.date}`} className={styles.row}>
            <span>{c.course}</span>
            <span className="hint">{c.date}</span>
          </div>
        ))}
      </section>
      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Objetivos</h2>
        {p.objectives.length === 0 && <p className="hint">Sin objetivos registrados.</p>}
        {p.objectives.map((o) => (
          <div key={`${o.description}|${o.due}|${o.target}`} className={styles.row}>
            <span>{o.description}</span>
            <span className="hint">{[o.target, o.due].filter(Boolean).join(' · ')}</span>
          </div>
        ))}
      </section>
      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Historial de cambios</h2>
        {p.history.length === 0 && <p className="hint">Sin cambios registrados.</p>}
        {p.history.length > 0 && (
          <div className={admin.tableWrap}>
            <table className={admin.table}>
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Dato</th>
                  <th scope="col">Antes</th>
                  <th scope="col">Después</th>
                  <th scope="col">Origen</th>
                </tr>
              </thead>
              <tbody>
                {p.history.map((h, i) => (
                  <tr key={i}>
                    <td className={admin.nowrap}>
                      {new Date(h.changedAt).toLocaleString('es-MX')}
                    </td>
                    <td>{PERSON_FIELD_LABEL[h.field]}</td>
                    <td>{h.from || '—'}</td>
                    <td>{h.to || '—'}</td>
                    <td className="hint">
                      {SOURCE_LABEL[h.source] ?? h.source} · {h.username}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  app: 'Editado en la app',
  headcount: 'Headcount',
  matriz: 'Matriz general',
};

const OTHER = '__otro__';

/** Lista de valores ya guardados; "Otro…" permite escribir uno nuevo. */
function SavedField({
  id,
  label,
  value,
  saved,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  saved: string[];
  onChange: (v: string) => void;
}) {
  const [custom, setCustom] = useState(false);
  const options = value && !saved.includes(value) ? [value, ...saved] : saved;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {custom ? (
        <input
          id={id}
          className="input"
          value={value}
          maxLength={200}
          autoFocus
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <select
          id={id}
          className="select"
          value={value}
          onChange={(e) => {
            if (e.target.value === OTHER) {
              setCustom(true);
              onChange('');
            } else onChange(e.target.value);
          }}
        >
          <option value="">—</option>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
          <option value={OTHER}>Otro (escribir)…</option>
        </select>
      )}
    </div>
  );
}

type Draft = Omit<PersonBody, 'skills'> & { skills: (Operation & { level: number })[] };

/** Copia de `list` con `patch` aplicado al elemento `i`. */
const patchAt = <T,>(list: T[], i: number, patch: Partial<T>) =>
  list.map((x, j) => (j === i ? { ...x, ...patch } : x));
const without = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);

function Editor({ person, onDone }: { person: PersonRecord; onDone: () => void }) {
  const { area, machine, shift, position, skills, courses, objectives } = person;
  const [d, setD] = useState<Draft>({
    area,
    machine,
    shift,
    position,
    skills,
    courses,
    objectives,
  });
  const saved = useFilterOptions().data?.saved;
  const queryClient = useQueryClient();
  const notify = useToast();
  const patch = (p: Partial<Draft>) => setD((prev) => ({ ...prev, ...p }));

  const save = useMutation({
    mutationFn: () =>
      api<PersonRecord>(`/people/${person.id}`, {
        method: 'PUT',
        body: { ...d, skills: d.skills.map(({ code, level }) => ({ code, level })) },
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['person', person.id], saved);
      void queryClient.invalidateQueries({ queryKey: ['matrix'] });
      void queryClient.invalidateQueries({ queryKey: ['search'] });
      void queryClient.invalidateQueries({ queryKey: ['line'] });
      void queryClient.invalidateQueries({ queryKey: ['filters'] });
      notify('Perfil actualizado');
      onDone();
    },
  });

  const remove = (label: string, onClick: () => void) => (
    <button type="button" className="btn btn-sm btn-icon" aria-label={label} onClick={onClick}>
      <Trash2 size={15} aria-hidden="true" />
    </button>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!save.isPending) save.mutate();
      }}
      style={{ marginTop: 22 }}
    >
      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Datos</h2>
        {(
          [
            ['area', 'Línea', 'areas'],
            ['machine', 'Máquina', 'machines'],
            ['position', 'Puesto', 'positions'],
            ['shift', 'Turno', 'shifts'],
          ] as const
        ).map(([k, label, list]) => (
          <SavedField
            key={k}
            id={`p-${k}`}
            label={label}
            value={d[k]}
            saved={saved?.[list] ?? []}
            onChange={(v) => patch({ [k]: v })}
          />
        ))}
        <p className="hint">
          Cada cambio queda en el historial de la persona. Un headcount o la matriz general
          posteriores pueden volver a cambiar estos datos (también queda registrado).
        </p>
      </section>

      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Habilidades</h2>
        {d.skills.map((s, i) => (
          <div key={s.code} className={styles.row}>
            <span>
              {s.name} <span className="hint">{s.line}</span>
            </span>
            <select
              className="select"
              aria-label={`Nivel de ${s.name}`}
              value={s.level}
              onChange={(e) =>
                patch({ skills: patchAt(d.skills, i, { level: Number(e.target.value) }) })
              }
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {levelPct(l)} · {LEVEL_NAME[l]}
                </option>
              ))}
            </select>
            {remove(`Quitar ${s.name}`, () => patch({ skills: without(d.skills, i) }))}
          </div>
        ))}
        <p className="hint">Para agregar una habilidad, elige la línea y la operación.</p>
        <OperationPicker
          value=""
          onChange={(code, op) => {
            if (op && !d.skills.some((s) => s.code === code)) {
              patch({ skills: [...d.skills, { ...op, level: 1 }] });
            }
          }}
        />
      </section>

      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Cursos</h2>
        {d.courses.map((c, i) => (
          <div key={i} className={styles.row}>
            <input
              className="input"
              aria-label="Nombre del curso"
              value={c.course}
              maxLength={500}
              required
              onChange={(e) =>
                patch({ courses: patchAt(d.courses, i, { course: e.target.value }) })
              }
            />
            <input
              type="date"
              className="input"
              aria-label="Fecha del curso"
              value={c.date}
              onChange={(e) => patch({ courses: patchAt(d.courses, i, { date: e.target.value }) })}
            />
            {remove('Quitar curso', () => patch({ courses: without(d.courses, i) }))}
          </div>
        ))}
        <div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => patch({ courses: [...d.courses, { course: '', date: '' }] })}
          >
            <Plus size={15} aria-hidden="true" /> Agregar curso
          </button>
        </div>
      </section>

      <section className={`${admin.panel} ${admin.stack}`}>
        <h2 className={admin.sectionTitle}>Objetivos</h2>
        {d.objectives.map((o, i) => {
          const set = (p: Partial<typeof o>) => patch({ objectives: patchAt(d.objectives, i, p) });
          return (
            <div key={i} className={`${styles.row} ${styles.objective}`}>
              <input
                className="input"
                aria-label="Objetivo"
                placeholder="Objetivo"
                value={o.description}
                maxLength={1000}
                required
                onChange={(e) => set({ description: e.target.value })}
              />
              <input
                className="input"
                aria-label="Meta"
                placeholder="Meta"
                value={o.target}
                maxLength={500}
                onChange={(e) => set({ target: e.target.value })}
              />
              <input
                type="date"
                className="input"
                aria-label="Fecha límite"
                value={o.due}
                onChange={(e) => set({ due: e.target.value })}
              />
              {remove('Quitar objetivo', () => patch({ objectives: without(d.objectives, i) }))}
            </div>
          );
        })}
        <div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              patch({ objectives: [...d.objectives, { description: '', target: '', due: '' }] })
            }
          >
            <Plus size={15} aria-hidden="true" /> Agregar objetivo
          </button>
        </div>
        {save.isError && (
          <p className="alert alert-error" role="alert">
            {errorMessage(save.error)}
          </p>
        )}
        <div className={admin.rowActions}>
          <button type="button" className="btn" onClick={onDone} disabled={save.isPending}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            <Save size={16} aria-hidden="true" /> {save.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </section>
    </form>
  );
}
