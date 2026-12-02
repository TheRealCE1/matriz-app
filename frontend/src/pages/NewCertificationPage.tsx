import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { LEVEL_NAME, levelPct, LEVELS } from '../../../shared/schemas.ts';
import { api, errorMessage } from '../api/client.ts';
import { OperationPicker } from '../components/OperationPicker.tsx';
import { useToast } from '../components/Toast.tsx';
import { useFilterOptions } from '../hooks/useFilterOptions.ts';
import styles from './admin/admin.module.css';

/** Fecha y hora local para <input type="datetime-local">. */
const localNow = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** Registro de una certificación (supervisor y Smart Factory; el servidor también lo valida). */
export function NewCertificationPage() {
  const [params] = useSearchParams();
  const [code, setCode] = useState('');
  const [now] = useState(localNow);
  const motives = useFilterOptions().data?.motives ?? [];
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const notify = useToast();

  const save = useMutation({
    mutationFn: (body: unknown) => api<{ id: number }>('/certifications', { method: 'POST', body }),
    onSuccess: ({ id }) => {
      void queryClient.invalidateQueries();
      notify(`Certificación ${id} registrada`);
      navigate('/certificaciones');
    },
  });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (save.isPending) return; // evita doble envío
    const form = new FormData(e.currentTarget);
    const get = (k: string) => String(form.get(k) ?? '').trim();
    save.mutate({
      employee: get('employee'),
      code,
      level: Number(get('level')),
      motive: get('motive'),
      hours: Number(get('hours')),
      completedAt: get('completedAt'),
    });
  };

  return (
    <>
      <Link to="/certificaciones" className={styles.backLink}>
        <ArrowLeft size={16} aria-hidden="true" /> Certificaciones
      </Link>
      <form className={`${styles.panel} ${styles.stack}`} onSubmit={submit}>
        <div>
          <h1 className={styles.pageTitle}>Registrar certificación</h1>
          <p className={styles.pageSub}>
            También actualiza el nivel de la operación en la matriz, salvo que ya exista una
            certificación posterior.
          </p>
        </div>
        <div className="field">
          <label htmlFor="employee">Nómina</label>
          <input
            id="employee"
            name="employee"
            className="input"
            inputMode="numeric"
            pattern="\d{1,8}"
            title="Solo números"
            defaultValue={params.get('nomina') ?? ''}
            required
          />
        </div>
        <OperationPicker value={code} onChange={setCode} required />
        <div className="field">
          <label htmlFor="level">Certificación</label>
          <select id="level" name="level" className="select" required defaultValue="">
            <option value="" disabled>
              Elige…
            </option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {levelPct(l)} · {LEVEL_NAME[l]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="motive">Motivo</label>
          <input
            id="motive"
            name="motive"
            className="input"
            list="motives"
            maxLength={200}
            autoComplete="off"
            required
          />
          <datalist id="motives">
            {motives.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor="hours">Horas</label>
          <input
            id="hours"
            name="hours"
            type="number"
            className="input"
            min={0}
            max={10000}
            step="0.01"
            required
          />
        </div>
        <div className="field">
          <label htmlFor="completedAt">Realizada</label>
          <input
            id="completedAt"
            name="completedAt"
            type="datetime-local"
            className="input"
            defaultValue={now}
            min="2000-01-01T00:00"
            max={now}
            required
          />
        </div>
        {save.isError && (
          <p className="alert alert-error" role="alert">
            {errorMessage(save.error)}
          </p>
        )}
        <div>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            <Save size={16} aria-hidden="true" /> {save.isPending ? 'Guardando…' : 'Registrar'}
          </button>
        </div>
      </form>
    </>
  );
}
