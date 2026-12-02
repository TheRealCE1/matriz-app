import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Camera, Search } from 'lucide-react';
import { lazy, Suspense, useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  employeeNumber,
  type Paged,
  SEARCH_MIN_LENGTH,
  type SearchItem,
} from '../../../shared/schemas.ts';
import { api, errorMessage } from '../api/client.ts';
import { Pager } from '../components/Pager.tsx';
import { EmptyState, ErrorState, Spinner } from '../components/StateViews.tsx';
import { useToast } from '../components/Toast.tsx';
import { useDebounced } from '../hooks/useFilterOptions.ts';
import styles from './admin/admin.module.css';

// Se carga bajo demanda: la librería de escaneo no hace falta hasta abrir la cámara.
const QrScannerPanel = lazy(() => import('../components/QrScannerPanel.tsx'));

const PAGE_SIZE = 20;

/** Nómina de un QR: los nuevos (…/personas/123), los de la versión 1 (…?emp=123) o solo el número. */
function idFromQr(data: string): string | null {
  let id: string | null | undefined = data.trim();
  try {
    const url = new URL(data);
    id = url.searchParams.get('emp') ?? /\/personas\/(\d+)\/?$/.exec(url.pathname)?.[1];
  } catch {
    // No es una URL: el QR trae solo la nómina.
  }
  return employeeNumber.safeParse(id).data ?? null;
}

/** Buscador por nómina o nombre (sin acentos, en cualquier orden) y por QR de la credencial. */
export function SearchPage() {
  const [text, setText] = useState('');
  const q = useDebounced(text.trim());
  const [paging, setPaging] = useState({ q, page: 1 });
  const page = paging.q === q ? paging.page : 1;
  const [scanning, setScanning] = useState(false);
  const navigate = useNavigate();
  const notify = useToast();

  const enabled = q.length >= SEARCH_MIN_LENGTH;
  const query = useQuery({
    queryKey: ['search', q, page],
    queryFn: () =>
      api<Paged<SearchItem>>('/search', { method: 'POST', body: { q, page, pageSize: PAGE_SIZE } }),
    enabled,
    placeholderData: keepPreviousData,
  });

  const onScan = useCallback(
    (data: string) => {
      setScanning(false);
      const id = idFromQr(data);
      if (id) navigate(`/personas/${id}`);
      else notify('El código QR no es de un colaborador', 'error');
    },
    [navigate, notify],
  );

  return (
    <>
      <div className={styles.pageHead}>
        <div>
          <h1 className={styles.pageTitle}>Buscar personas</h1>
          <p className={styles.pageSub}>Consulta habilidades, cursos y objetivos.</p>
        </div>
        <button type="button" className="btn" onClick={() => setScanning((s) => !s)}>
          <Camera size={16} aria-hidden="true" /> {scanning ? 'Cerrar cámara' : 'Escanear QR'}
        </button>
      </div>

      {scanning && (
        <Suspense fallback={<Spinner label="Abriendo cámara…" />}>
          <QrScannerPanel onResult={onScan} />
        </Suspense>
      )}

      <form className={styles.searchBox} role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="q" className={styles.searchLabel}>
          Nómina o nombre
        </label>
        <div className={styles.searchInputWrap}>
          <Search size={18} aria-hidden="true" className={styles.searchIcon} />
          <input
            id="q"
            type="search"
            className={`input ${styles.searchInput}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            aria-describedby="q-hint"
            autoFocus
          />
        </div>
        <span id="q-hint" className="hint">
          Mínimo {SEARCH_MIN_LENGTH} caracteres. No distingue mayúsculas ni acentos; las palabras
          pueden ir en cualquier orden.
        </span>
      </form>

      {!enabled ? null : query.isPending ? (
        <Spinner label="Buscando…" />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : query.data.total === 0 ? (
        <EmptyState title="Sin resultados">
          Revisa la nómina o intenta con menos palabras del nombre.
        </EmptyState>
      ) : (
        <div className={`${styles.panel} ${styles.tableWrap}`} aria-busy={query.isFetching}>
          <table className={styles.table}>
            <caption className="visually-hidden">Resultados de la búsqueda</caption>
            <thead>
              <tr>
                <th scope="col">Nómina</th>
                <th scope="col">Nombre</th>
                <th scope="col">Área</th>
                <th scope="col" className={styles.num}>
                  Líneas
                </th>
                <th scope="col" className={styles.num}>
                  Operaciones
                </th>
              </tr>
            </thead>
            <tbody>
              {query.data.items.map((p) => (
                <tr key={p.id}>
                  <td className={styles.mono}>{p.id}</td>
                  <td>
                    <Link to={`/personas/${p.id}`} className={styles.personLink}>
                      {p.name}
                    </Link>
                  </td>
                  <td>{p.area || '—'}</td>
                  <td className={styles.num}>{p.lines}</td>
                  <td className={styles.num}>{p.skills}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={query.data.total}
            label="personas"
            onChange={(p) => setPaging({ q, page: p })}
          />
        </div>
      )}
    </>
  );
}
