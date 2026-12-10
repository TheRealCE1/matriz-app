import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, FileSpreadsheet, Upload } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import {
  type EvaluationRow,
  type HeadcountChange,
  LEVEL_NAME,
  levelPct,
  type ImportSummary,
  PERSON_FIELD_LABEL,
} from '../../../../shared/schemas.ts';
import { LevelPie } from '../../components/LevelPie.tsx';
import { api, errorMessage } from '../../api/client.ts';
import { SuccessNote } from '../../components/StateViews.tsx';
import styles from './admin.module.css';

/** Importación de los Excel (solo admin; el servidor también lo valida). */
export function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const queryClient = useQueryClient();
  const upload = useMutation({
    // preview: un headcount se revisa antes de aplicarlo; los demás archivos se aplican directo.
    mutationFn: ({ f, preview }: { f: File; preview: boolean }) => {
      const form = new FormData();
      form.append('file', f);
      return api<ImportSummary>(`/admin/import${preview ? '?preview=1' : ''}`, {
        method: 'POST',
        form,
      });
    },
    // Los datos cambiaron: las consultas en caché ya no son válidas.
    onSuccess: (s) => {
      if (!s.pending) queryClient.removeQueries();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (file && !upload.isPending) upload.mutate({ f: file, preview: true });
  };

  const s = upload.data;
  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Importar datos</h1>
          <p className={styles.pageSub}>El tipo de archivo se reconoce por su contenido.</p>
        </div>
      </div>

      <form className={`${styles.panel} ${styles.stack}`} onSubmit={submit} aria-labelledby="imp">
        <h2 id="imp" className={styles.sectionTitle}>
          <FileSpreadsheet size={18} aria-hidden="true" /> Archivo de Excel
        </h2>
        <ul className="hint">
          <li>
            <strong>Matriz de Habilidades Operativas.xlsx</strong> (impórtalo primero): personas,
            operaciones y niveles.
          </li>
          <li>
            <strong>MATRICES EN INTRANET CC.xlsm</strong>: PG de cada línea, criticidad y cursos.
          </li>
          <li>
            <strong>Historial de certificaciones (.xlsx)</strong>: obligatorias ID CERTIFICACION,
            CÓDIGO, NOMBRE COMPLETO, LINEA, CERTIFICACION y REALIZADA; opcionales OPERACION, MOTIVO
            y HRS CERTIFICACIONES.
          </li>
          <li>
            <strong>Headcount (.xlsx)</strong>: una fila por persona con NÓMINA y NOMBRE; opcionales
            LÍNEA, TURNO, PUESTO y MÁQUINA. Se compara por nómina con lo que ya está en la app:
            primero verás las altas, bajas (quien ya no viene en el archivo), reingresos y cambios,
            y solo se guardan al confirmar. Cada cambio queda en el historial de la persona.
          </li>
          <li>
            <strong>F.P.6.0.6-42 Formato de respuesta de evaluación de operadores</strong>: cada
            calificación &quot;A&quot; con su nivel (1-4) se registra como certificación y actualiza
            la matriz; las &quot;R&quot; (re-entrenar) solo se listan y las &quot;--&quot; se
            omiten. Primero verás la vista previa.
          </li>
          <li>
            <strong>Matriz de Competencias</strong> (carpeta ESL-HR-Training de RH):{' '}
            <em>HR_PowerBI_Matriz de Competencias Indirectos</em>, <em>… Directos</em>,{' '}
            <em>HR_PowerBI_Auditor Interno de Procesos</em> y <em>HR_PowerBI_Matriz de clientes</em>{' '}
            (CSR). Cada uno reemplaza por completo los datos de su matriz.
          </li>
          <li>
            <strong>HR_PowerBI_Plan Anual 2026.xlsx</strong>: hoja con CURSO, Clasificación, Fecha,
            Planeado y Completado. Reemplaza el plan anual completo.
          </li>
          <li>
            Es seguro volver a subir un archivo: no duplica nada y conserva los niveles capturados
            en la app. Si algo falla, no se guarda nada.
          </li>
        </ul>
        <div className="field">
          <label htmlFor="file">Archivo</label>
          <input
            id="file"
            type="file"
            className="input"
            accept=".xlsx,.xlsm"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              upload.reset();
            }}
            required
          />
        </div>
        <div>
          <button type="submit" className="btn btn-primary" disabled={!file || upload.isPending}>
            <Upload size={16} aria-hidden="true" />
            {upload.isPending ? 'Importando… (puede tardar unos segundos)' : 'Importar'}
          </button>
        </div>
        {upload.isError && (
          <p className="alert alert-error" role="alert">
            {errorMessage(upload.error)}
          </p>
        )}
      </form>

      {s && (
        <section className={`${styles.panel} ${styles.stack}`} aria-labelledby="res">
          <h2 id="res" className={styles.sectionTitle}>
            {s.kind}
          </h2>
          {s.pending ? (
            <div className={styles.stack}>
              <p className="alert alert-warning" role="status">
                Vista previa: todavía no se guardó nada. Revisa la lista
                {s.people
                  ? ', sobre todo las bajas (si el archivo no trae a todo el personal, quienes falten quedarían como baja).'
                  : ' y los datos con error.'}
              </p>
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={upload.isPending || !file}
                  onClick={() => file && upload.mutate({ f: file, preview: false })}
                >
                  <Check size={16} aria-hidden="true" />
                  {upload.isPending ? 'Aplicando…' : 'Aplicar cambios'}
                </button>
              </div>
            </div>
          ) : (
            <SuccessNote>Importación terminada.</SuccessNote>
          )}
          <dl className={styles.facts}>
            {Object.entries({ ...s.counts, 'Con error (omitidos)': s.errors }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {s.people && s.people.length > 0 && <HeadcountTable people={s.people} />}
          {s.evaluations && s.evaluations.length > 0 && <EvaluationTable rows={s.evaluations} />}
          {s.errors > 0 && (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.captionLeft}>
                  Datos con error (corrígelos en el Excel y vuelve a importar)
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Dónde</th>
                    <th scope="col">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {s.errorRows.map((e, i) => (
                    <tr key={i}>
                      <td className={styles.mono}>{e.where}</td>
                      <td>{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {s.errors > s.errorRows.length && (
                <p className="hint">Se muestran los primeros {s.errorRows.length}.</p>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}

const TYPE_LABEL: Record<HeadcountChange['type'], string> = {
  alta: 'Alta',
  baja: 'Baja',
  reingreso: 'Reingreso',
  cambio: 'Cambio',
};

function HeadcountTable({ people }: { people: HeadcountChange[] }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.captionLeft}>Personas con movimiento ({people.length})</caption>
        <thead>
          <tr>
            <th scope="col">Movimiento</th>
            <th scope="col">Nómina</th>
            <th scope="col">Nombre</th>
            <th scope="col">Cambios</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id}>
              <td>
                <strong>{TYPE_LABEL[p.type]}</strong>
              </td>
              <td className={styles.mono}>{p.id}</td>
              <td>{p.name}</td>
              <td>
                {p.changes
                  .filter((c) => c.field !== 'active')
                  .map((c) => (
                    <div key={c.field}>
                      {PERSON_FIELD_LABEL[c.field]}: {c.from || '—'} → {c.to || '—'}
                    </div>
                  ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EvaluationTable({ rows }: { rows: EvaluationRow[] }) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.captionLeft}>Evaluaciones leídas ({rows.length})</caption>
        <thead>
          <tr>
            <th scope="col">Resultado</th>
            <th scope="col">Nómina</th>
            <th scope="col">Nombre</th>
            <th scope="col">Línea · Operación</th>
            <th scope="col">Nivel</th>
            <th scope="col">Fecha</th>
            <th scope="col">Dónde</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.where}>
              <td>
                <strong>{r.status}</strong>
              </td>
              <td className={styles.mono}>{r.employee}</td>
              <td>{r.name}</td>
              <td>
                {r.line} · {r.operation} <span className="hint">({r.code})</span>
              </td>
              <td className={styles.nowrap}>
                {r.level ? (
                  <>
                    <LevelPie level={r.level} /> {levelPct(r.level)} {LEVEL_NAME[r.level]}
                  </>
                ) : (
                  '—'
                )}
              </td>
              <td className={styles.nowrap}>{r.date}</td>
              <td className="hint">{r.where}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
