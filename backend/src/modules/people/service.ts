import { normalizeText, searchTokens } from '../../../../shared/normalize.ts';
import type {
  FieldChange,
  HistoryItem,
  Operation,
  Paged,
  PersonBody,
  PersonRecord,
  SearchItem,
} from '../../../../shared/schemas.ts';
import { all, count, type Db, one, run, transaction } from '../../db/connection.ts';
import { HttpError, notFound } from '../../lib/errors.ts';

const isNumber = (q: string) => /^\d+$/.test(q);

/**
 * Filtro de personas (alias `e`). Numérico → nómina exacta o por prefijo. Texto → cada palabra debe
 * aparecer en el nombre normalizado, en cualquier orden. Los valores van como parámetros enlazados;
 * los tokens solo contienen [a-z0-9] (sin comodines).
 */
export function personFilter(q: string): { where: string; params: string[] } {
  // Las nóminas se guardan sin ceros a la izquierda.
  if (isNumber(q)) return { where: 'e.id GLOB ?', params: [`${q.replace(/^0+(?=\d)/, '')}*`] };
  const tokens = searchTokens(q);
  if (tokens.length === 0) return { where: '0', params: [] };
  return {
    where: tokens.map(() => 'e.name_norm LIKE ?').join(' AND '),
    params: tokens.map((t) => `%${t}%`),
  };
}

export function searchPeople(
  db: Db,
  input: { q: string; page: number; pageSize: number },
): Paged<SearchItem> {
  const { where, params } = personFilter(input.q);
  const items = all<SearchItem>(
    db,
    `SELECT e.id, e.name, e.area, COUNT(DISTINCT o.line) AS lines, COUNT(o.code) AS skills
     FROM employees e
     LEFT JOIN skills s ON s.employee = e.id AND s.level > 0
     LEFT JOIN operations o ON o.code = s.code
     WHERE ${where}
     GROUP BY e.id
     ORDER BY ${isNumber(input.q) ? 'CAST(e.id AS INTEGER)' : 'e.name_norm, e.id'}
     LIMIT ? OFFSET ?`,
    ...params,
    input.pageSize,
    (input.page - 1) * input.pageSize,
  );
  const total = count(db, `SELECT COUNT(*) AS n FROM employees e WHERE ${where}`, ...params);
  return { items, total, page: input.page, pageSize: input.pageSize };
}

/** Texto buscado sin datos personales para la bitácora: los nombres se recortan a 2 letras. */
export const maskQuery = (q: string) =>
  isNumber(q)
    ? q
    : searchTokens(q)
        .map((t) => `${t.slice(0, 2)}…`)
        .join(' ');

export function getPerson(db: Db, id: string): PersonRecord {
  const person = one<
    Pick<PersonRecord, 'id' | 'name' | 'area' | 'shift' | 'position' | 'machine'> & {
      active: number;
    }
  >(db, 'SELECT id, name, area, shift, position, machine, active FROM employees WHERE id = ?', id);
  if (!person) throw notFound('Colaborador');
  return {
    ...person,
    active: person.active === 1,
    history: all<HistoryItem>(
      db,
      `SELECT field, old_value AS "from", new_value AS "to", source, username,
         changed_at AS changedAt
       FROM employee_history WHERE employee = ? ORDER BY changed_at DESC, id DESC`,
      id,
    ),
    skills: all<Operation & { level: number }>(
      db,
      `SELECT o.code, o.name, o.line, o.zone, o.pg, o.category, s.level
       FROM skills s JOIN operations o ON o.code = s.code
       WHERE s.employee = ? AND s.level > 0 ORDER BY o.position`,
      id,
    ),
    courses: all(
      db,
      'SELECT course, date FROM courses WHERE employee = ? ORDER BY date DESC, course',
      id,
    ),
    objectives: all(
      db,
      'SELECT description, due, target FROM objectives WHERE employee = ? ORDER BY id',
      id,
    ),
    certifications: count(db, 'SELECT COUNT(*) AS n FROM certifications WHERE employee = ?', id),
  };
}

/** Guarda el perfil completo. Solo los niveles que cambian pasan a ser "de la app". */
export function updatePerson(db: Db, id: string, body: PersonBody, username: string) {
  const before = getPerson(db, id);
  const valid = new Set(
    all<{ code: string }>(db, 'SELECT code FROM operations').map((o) => o.code),
  );
  const unknown = body.skills.find((s) => !valid.has(s.code));
  if (unknown) throw new HttpError(400, `No existe la operación ${unknown.code}`, 'UNKNOWN_CODE');

  const levels = new Map(body.skills.map((s) => [s.code, s.level]));
  const changes = new Map<string, number>();
  for (const s of before.skills) {
    const next = levels.get(s.code) ?? 0;
    if (next !== s.level) changes.set(s.code, next);
    levels.delete(s.code);
  }
  for (const [code, level] of levels) changes.set(code, level);

  transaction(db, () => {
    const { area, machine, shift, position } = body;
    setPersonFields(db, id, { area, machine, shift, position }, 'app', username);
    for (const [code, level] of changes) setSkill(db, id, code, level);
    run(db, 'DELETE FROM courses WHERE employee = ?', id);
    for (const c of body.courses) {
      run(
        db,
        'INSERT INTO courses (employee, course, date) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
        id,
        c.course,
        c.date,
      );
    }
    run(db, 'DELETE FROM objectives WHERE employee = ?', id);
    for (const o of body.objectives) {
      run(
        db,
        `INSERT INTO objectives (employee, description, due, target) VALUES (?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
        id,
        o.description,
        o.due,
        o.target,
      );
    }
  });
  return Object.fromEntries(changes);
}

/** Nivel capturado en la app: las importaciones ya no lo cambian. */
export function setSkill(db: Db, employee: string, code: string, level: number) {
  run(
    db,
    `INSERT INTO skills (employee, code, level, source) VALUES (?, ?, ?, 'app')
     ON CONFLICT (employee, code) DO UPDATE SET level = excluded.level, source = 'app'`,
    employee,
    code,
    level,
  );
}

type FieldValues = Partial<Record<Exclude<FieldChange['field'], 'active'>, string>> & {
  active?: boolean;
};
const STATUS = (active: number | boolean) => (active ? 'Activo' : 'Baja');

/**
 * Cambia los datos dados del colaborador y deja cada diferencia en su historial. Los campos que
 * no vienen no se tocan. Devuelve los cambios (vacío si nada cambió).
 */
export function setPersonFields(
  db: Db,
  id: string,
  next: FieldValues,
  source: string,
  username: string,
): FieldChange[] {
  const row = one<Record<string, string | number>>(
    db,
    'SELECT name, area, machine, position, shift, active FROM employees WHERE id = ?',
    id,
  );
  if (!row) throw notFound('Colaborador');
  const changes: FieldChange[] = [];
  for (const [field, value] of Object.entries(next) as [FieldChange['field'], string | boolean][]) {
    if (value === undefined) continue;
    const from = field === 'active' ? STATUS(Number(row.active)) : String(row[field]);
    const to = field === 'active' ? STATUS(value as boolean) : String(value);
    if (from !== to) changes.push({ field, from, to });
  }
  for (const c of changes) {
    // field viene de la lista cerrada de FieldChange: es seguro como nombre de columna.
    const value = c.field === 'active' ? Number(next.active) : (next[c.field] as string);
    run(db, `UPDATE employees SET ${c.field} = ? WHERE id = ?`, value, id);
    if (c.field === 'name')
      run(
        db,
        'UPDATE employees SET name_norm = ? WHERE id = ?',
        normalizeText(value as string),
        id,
      );
    run(
      db,
      `INSERT INTO employee_history (employee, field, old_value, new_value, source, username)
       VALUES (?, ?, ?, ?, ?, ?)`,
      id,
      c.field,
      c.from,
      c.to,
      source,
      username,
    );
  }
  return changes;
}
