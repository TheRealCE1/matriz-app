import { searchTokens } from '../../../../shared/normalize.ts';
import type {
  CompetenceResult,
  CompetenceRow,
  PlanResult,
  PlanRow,
  competenceBody,
  planBody,
} from '../../../../shared/schemas.ts';
import { all, count, type Db } from '../../db/connection.ts';
import type { z } from 'zod';

const OPTION_COLUMNS = {
  areas: 'area',
  responsibles: 'responsible',
  types: 'type',
  courses: 'course',
  clients: 'client',
} as const;

/** Matriz de competencias filtrada: totales, avance por área y una página de filas. */
export function getCompetences(db: Db, f: z.output<typeof competenceBody>): CompetenceResult {
  const where = ['matrix = ?'];
  const params: (string | number)[] = [f.matrix];
  const add = (sql: string, ...values: string[]) => {
    where.push(sql);
    params.push(...values);
  };
  if (f.area) add('area = ?', f.area);
  if (f.responsible) add('responsible = ?', f.responsible);
  if (f.type) add('type = ?', f.type);
  if (f.course) add('course = ?', f.course);
  if (f.client) add('client = ?', f.client);
  if (f.status) add('status = ?', f.status);
  if (/^\d+$/.test(f.employee)) add('employee GLOB ?', `${f.employee.replace(/^0+(?=\d)/, '')}*`);
  else for (const t of searchTokens(f.employee)) add('name_norm LIKE ?', `%${t}%`);
  const sql = `FROM competences WHERE ${where.join(' AND ')}`;

  const options = Object.fromEntries(
    Object.entries(OPTION_COLUMNS).map(([key, col]) => [
      key,
      all<{ v: string }>(
        db,
        `SELECT DISTINCT ${col} AS v FROM competences WHERE matrix = ? AND ${col} <> ''
         ORDER BY v COLLATE NOCASE`,
        f.matrix,
      ).map((r) => r.v),
    ]),
  ) as CompetenceResult['options'];

  const byArea = all<{ area: string; completed: number; pending: number }>(
    db,
    `SELECT area, SUM(status = 'C') AS completed, SUM(status = 'P') AS pending ${sql}
     GROUP BY area ORDER BY 1.0 * SUM(status = 'C') / COUNT(*), area`,
    ...params,
  );
  const rows = all<CompetenceRow>(
    db,
    `SELECT employee, name, position, area, responsible, course, type, qem, client, status ${sql}
     ORDER BY name, course LIMIT ? OFFSET ?`,
    ...params,
    f.pageSize,
    (f.page - 1) * f.pageSize,
  );
  return {
    options,
    completed: byArea.reduce((n, a) => n + a.completed, 0),
    pending: byArea.reduce((n, a) => n + a.pending, 0),
    byArea,
    rows,
    total: count(db, `SELECT COUNT(*) AS n ${sql}`, ...params),
    page: f.page,
    pageSize: f.pageSize,
  };
}

/** Plan anual: cursos con fecha, y el promedio de cumplimiento (completado / planeado) por mes. */
export function getPlan(db: Db, f: z.output<typeof planBody>): PlanResult {
  const where = ['1'];
  const params: string[] = [];
  const add = (sql: string, value: string) => {
    where.push(sql);
    params.push(value);
  };
  if (f.course) add('course = ?', f.course);
  if (f.classification) add('classification = ?', f.classification);
  if (f.year) add("strftime('%Y', date) = ?", f.year);
  if (f.month) add("strftime('%m', date) = ?", f.month);
  const sql = `FROM training_plan WHERE ${where.join(' AND ')}`;
  const distinct = (col: string) =>
    all<{ v: string }>(
      db,
      `SELECT DISTINCT ${col} AS v FROM training_plan WHERE ${col} <> '' ORDER BY v COLLATE NOCASE`,
    ).map((r) => r.v);

  // Como el "Average of Porcentaje" de Power BI: solo cuentan los cursos con asistencia registrada.
  const pct = 'MIN(1.0, 1.0 * completed / planned)';
  const done = 'completed IS NOT NULL AND planned > 0';
  return {
    options: {
      courses: distinct('course'),
      classifications: distinct('classification'),
      years: distinct("strftime('%Y', date)"),
    },
    average:
      all<{ v: number | null }>(db, `SELECT AVG(${pct}) AS v ${sql} AND ${done}`, ...params)[0]
        ?.v ?? null,
    byMonth: all<{ month: string; average: number }>(
      db,
      `SELECT substr(date, 1, 7) AS month, AVG(${pct}) AS average ${sql} AND ${done}
       GROUP BY month ORDER BY month`,
      ...params,
    ),
    rows: all<PlanRow>(
      db,
      `SELECT id, course, classification, date, planned, completed, responsible, instructor ${sql}
       ORDER BY date, course`,
      ...params,
    ),
  };
}
