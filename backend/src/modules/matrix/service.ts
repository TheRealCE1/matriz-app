import type {
  FilterOptions,
  MatrixFilters,
  MatrixResult,
  Operation,
} from '../../../../shared/schemas.ts';
import { all, count, type Db } from '../../db/connection.ts';
import { personFilter } from '../people/service.ts';

export function getFilters(db: Db): FilterOptions {
  return {
    employees: count(db, 'SELECT COUNT(*) AS n FROM employees'),
    pgs: all<{ pg: string }>(
      db,
      "SELECT DISTINCT pg FROM operations WHERE pg <> '' ORDER BY pg",
    ).map((r) => r.pg),
    operations: all<Operation>(
      db,
      'SELECT code, name, line, zone, pg, category FROM operations ORDER BY line COLLATE NOCASE, position',
    ),
    past: all(
      db,
      `SELECT DISTINCT line, operation AS name FROM certifications c
       WHERE NOT EXISTS (SELECT 1 FROM operations o WHERE o.line = c.line AND o.name = c.operation)
       ORDER BY line, operation`,
    ),
    motives: all<{ motive: string }>(
      db,
      "SELECT DISTINCT motive FROM certifications WHERE motive <> '' ORDER BY motive",
    ).map((r) => r.motive),
  };
}

/** Matriz paginada por persona. Las columnas son las operaciones con alguien que cumple el filtro. */
export function getMatrix(
  db: Db,
  f: MatrixFilters & { page: number; pageSize: number },
): MatrixResult {
  const where = ['s.level > 0'];
  const params: string[] = [];
  const add = (sql: string, ...values: string[]) => {
    where.push(sql);
    params.push(...values);
  };
  if (f.line) add('o.line = ?', f.line);
  if (f.pg) add('o.pg = ?', f.pg);
  if (f.operation) add('o.name = ?', f.operation);
  if (f.employee) {
    const p = personFilter(f.employee);
    add(p.where, ...p.params);
  }
  if (f.motive) {
    add(
      `EXISTS (SELECT 1 FROM certifications c WHERE c.employee = s.employee AND c.line = o.line
         AND c.operation = o.name AND c.motive = ?)`,
      f.motive,
    );
  }
  const from = `FROM skills s JOIN operations o ON o.code = s.code
    JOIN employees e ON e.id = s.employee WHERE ${where.join(' AND ')}`;

  const columns = all<Operation>(
    db,
    `SELECT DISTINCT o.code, o.name, o.line, o.zone, o.pg, o.category ${from}
     ORDER BY o.line COLLATE NOCASE, o.zone, o.position`,
    ...params,
  );
  const people = all<{ id: string; name: string }>(
    db,
    `SELECT DISTINCT e.id, e.name ${from} ORDER BY CAST(e.id AS INTEGER) LIMIT ? OFFSET ?`,
    ...params,
    f.pageSize,
    (f.page - 1) * f.pageSize,
  );
  const cells = all<{ id: string; code: string; level: number }>(
    db,
    `SELECT e.id, o.code, s.level ${from} AND e.id IN (SELECT value FROM json_each(?))`,
    ...params,
    JSON.stringify(people.map((p) => p.id)),
  );
  const levels = new Map<string, Record<string, number>>(people.map((p) => [p.id, {}]));
  for (const c of cells) (levels.get(c.id) ?? {})[c.code] = c.level;
  return {
    columns,
    items: people.map((p) => ({ ...p, levels: levels.get(p.id) ?? {} })),
    total: count(db, `SELECT COUNT(DISTINCT e.id) AS n ${from}`, ...params),
    page: f.page,
    pageSize: f.pageSize,
  };
}
