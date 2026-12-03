import type { z } from 'zod';
import type {
  CertificationFilters,
  CertificationItem,
  certificationsBody,
  CertificationsResult,
  CertificationsSummary,
  newCertificationBody,
} from '../../../../shared/schemas.ts';
import { all, count, type Db, one, run, transaction } from '../../db/connection.ts';
import { notFound } from '../../lib/errors.ts';
import { personFilter, setSkill } from '../people/service.ts';

/** FROM + WHERE comunes a las cuatro tablas de la página. */
function filtered(f: CertificationFilters) {
  const where = ['1'];
  const params: string[] = [];
  const add = (sql: string, ...values: string[]) => {
    where.push(sql);
    params.push(...values);
  };
  if (f.line) add('c.line = ?', f.line);
  if (f.pg) add('c.line IN (SELECT line FROM operations WHERE pg = ?)', f.pg);
  if (f.operation) add('c.operation = ?', f.operation);
  if (f.motive) add('c.motive = ?', f.motive);
  if (f.from) add('c.completed_at >= ?', f.from);
  if (f.to) add('c.completed_at <= ?', `${f.to}T23:59:59`);
  if (f.employee) {
    const p = personFilter(f.employee);
    add(p.where, ...p.params);
  }
  return {
    from: `FROM certifications c JOIN employees e ON e.id = c.employee
      WHERE ${where.join(' AND ')}`,
    params,
  };
}

export function listCertifications(
  db: Db,
  f: z.output<typeof certificationsBody>,
): CertificationsResult {
  const { from, params } = filtered(f);
  const order =
    f.sort === 'employee' ? 'CAST(c.employee AS INTEGER), c.id' : 'c.completed_at DESC, c.id DESC';
  const totals = one<{ total: number; hours: number }>(
    db,
    `SELECT COUNT(*) AS total, ROUND(COALESCE(SUM(c.hours), 0), 2) AS hours ${from}`,
    ...params,
  );
  return {
    items: all<CertificationItem>(
      db,
      `SELECT c.id, c.employee, e.name, c.line, c.operation, c.level, c.motive, c.hours,
              c.completed_at AS completedAt
       ${from} ORDER BY ${order} LIMIT ? OFFSET ?`,
      ...params,
      f.pageSize,
      (f.page - 1) * f.pageSize,
    ),
    total: totals?.total ?? 0,
    hours: totals?.hours ?? 0,
    page: f.page,
    pageSize: f.pageSize,
  };
}

/**
 * "Línea y categoría" + "Total por línea". Cada persona cuenta una vez por línea con su
 * certificación más reciente dentro del filtro; por eso los niveles suman el total de la línea.
 */
export function summarize(db: Db, f: CertificationFilters): CertificationsSummary {
  const { from, params } = filtered(f);
  return {
    lines: all(
      db,
      `SELECT line, SUM(level = 1) AS l1, SUM(level = 2) AS l2, SUM(level = 3) AS l3,
              SUM(level = 4) AS l4, COUNT(*) AS people
       FROM (SELECT c.line, c.level, ROW_NUMBER() OVER (
               PARTITION BY c.employee, c.line ORDER BY c.completed_at DESC, c.id DESC) AS n ${from})
       WHERE n = 1 GROUP BY line ORDER BY line COLLATE NOCASE`,
      ...params,
    ),
    people: count(db, `SELECT COUNT(DISTINCT c.employee) AS n ${from}`, ...params),
  };
}

/** Registra la certificación y, si es la más reciente de esa operación, actualiza la matriz. */
export function createCertification(db: Db, b: z.output<typeof newCertificationBody>) {
  return transaction(db, () =>
    insertCertification(db, { ...b, completedAt: `${b.completedAt}:00` }),
  );
}

/** Igual que createCertification pero sin transacción propia (la pone quien llama). */
export function insertCertification(
  db: Db,
  b: Omit<z.output<typeof newCertificationBody>, 'hours'> & { hours: number | null },
) {
  if (!one(db, 'SELECT 1 AS ok FROM employees WHERE id = ?', b.employee)) {
    throw notFound('Colaborador');
  }
  const op = one<{ line: string; name: string }>(
    db,
    'SELECT line, name FROM operations WHERE code = ?',
    b.code,
  );
  if (!op) throw notFound('Operación');
  const completedAt = b.completedAt;
  const newer = count(
    db,
    `SELECT COUNT(*) AS n FROM certifications
       WHERE employee = ? AND line = ? AND operation = ? AND completed_at > ?`,
    b.employee,
    op.line,
    op.name,
    completedAt,
  );
  const { lastId } = run(
    db,
    `INSERT INTO certifications (employee, line, operation, level, motive, hours, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    b.employee,
    op.line,
    op.name,
    b.level,
    b.motive,
    b.hours,
    completedAt,
  );
  if (newer === 0) setSkill(db, b.employee, b.code, b.level);
  return lastId;
}
