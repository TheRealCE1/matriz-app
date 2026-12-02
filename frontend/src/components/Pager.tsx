import styles from '../pages/admin/admin.module.css';

interface Props {
  page: number;
  pageSize: number;
  total: number;
  label: string;
  onChange: (page: number) => void;
}

/** Paginación anterior/siguiente con resumen accesible. */
export function Pager({ page, pageSize, total, label, onChange }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className={styles.pager} aria-label={`Paginación de ${label}`}>
      <span className="hint">
        Página {page} de {pages} · {total} {label}
      </span>
      <button
        type="button"
        className="btn btn-sm"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Anterior
      </button>
      <button
        type="button"
        className="btn btn-sm"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}
