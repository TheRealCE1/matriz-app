import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { ImportSummary } from '../../../../shared/schemas.ts';
import { api, errorMessage } from '../../api/client.ts';
import { SuccessNote } from '../../components/StateViews.tsx';
import styles from './admin.module.css';

/** Importación de los Excel (solo admin; el servidor también lo valida). */
export function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: (f: File) => {
      const form = new FormData();
      form.append('file', f);
      return api<ImportSummary>('/admin/import', { method: 'POST', form });
    },
    // Los datos cambiaron: las consultas en caché ya no son válidas.
    onSuccess: () => queryClient.removeQueries(),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (file && !upload.isPending) upload.mutate(file);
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
          <SuccessNote>Importación terminada.</SuccessNote>
          <dl className={styles.facts}>
            {Object.entries({ ...s.counts, 'Con error (omitidos)': s.errors }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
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
