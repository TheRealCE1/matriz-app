import { normalizeText } from '../../../../shared/normalize.ts';
import type { ImportSummary } from '../../../../shared/schemas.ts';
import { all, count, type Db, run, transaction } from '../../db/connection.ts';
import {
  invalidFile,
  linePrefix,
  openWorkbook,
  parseGeneral,
  parseHistory,
  parseIntranet,
  type Person,
  type RowError,
  type Skill,
} from './parser.ts';

/** Máximo de errores detallados en el resumen (el total siempre es exacto). */
const MAX_DETAILS = 200;

const summary = (
  kind: ImportSummary['kind'],
  counts: ImportSummary['counts'],
  errors: RowError[],
): ImportSummary => ({
  kind,
  counts,
  errors: errors.length,
  errorRows: errors.slice(0, MAX_DETAILS),
});

/**
 * Detecta el tipo de archivo por su contenido y lo importa en UNA transacción: si algo falla no
 * queda nada a medias. Reimportar el mismo archivo no duplica nada.
 */
export async function importWorkbook(db: Db, buf: Buffer): Promise<ImportSummary> {
  const wb = await openWorkbook(buf);
  const general = wb.getWorksheet('Matriz General');
  if (general) return importGeneral(db, parseGeneral(general));
  if (wb.worksheets.some((ws) => ws.name.startsWith('PG '))) {
    return importIntranet(db, parseIntranet(wb));
  }
  const first = wb.worksheets[0];
  if (!first) throw invalidFile('El archivo no contiene hojas');
  return importHistory(db, parseHistory(first));
}

/** Unifica nombres de línea: "LINEA A0" y "Línea A0" son la "Linea A0" de la matriz general. */
function lineNames(db: Db) {
  const names = new Map(
    all<{ line: string }>(db, 'SELECT DISTINCT line, source FROM operations ORDER BY source').map(
      (r) => [normalizeText(r.line), r.line],
    ),
  );
  return (line: string) => names.get(normalizeText(line)) ?? line;
}

/** Da de alta a quien no existe, sin cambiar los datos de quien ya está. */
function addMissingPeople(db: Db, people: Pick<Person, 'id' | 'name' | 'shift'>[]) {
  const insert = db.prepare(
    'INSERT INTO employees (id, name, name_norm, shift) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
  );
  for (const p of people) insert.run(p.id, p.name, normalizeText(p.name), p.shift);
}

/** Reemplaza los niveles que cargó este mismo archivo; los capturados en la app se conservan. */
function replaceSkills(db: Db, source: 'matriz' | 'intranet', skills: Skill[]) {
  run(db, 'DELETE FROM skills WHERE source = ?', source);
  const insert = db.prepare(
    'INSERT INTO skills (employee, code, level, source) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
  );
  for (const s of skills) insert.run(s.employee, s.code, s.level, source);
}

function importGeneral(db: Db, data: ReturnType<typeof parseGeneral>) {
  return transaction(db, () => {
    const upsertOperation = db.prepare(
      `INSERT INTO operations (code, name, line, zone, position, source)
       VALUES (?, ?, ?, ?, ?, 'matriz')
       ON CONFLICT (code) DO UPDATE SET name = excluded.name, line = excluded.line,
         zone = excluded.zone, position = excluded.position, source = excluded.source`,
    );
    for (const o of data.operations) upsertOperation.run(o.code, o.name, o.line, o.zone, o.col);
    const upsertPerson = db.prepare(
      `INSERT INTO employees (id, name, name_norm, area, shift, position) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, name_norm = excluded.name_norm,
         area = excluded.area, shift = excluded.shift, position = excluded.position`,
    );
    for (const p of data.people) {
      upsertPerson.run(p.id, p.name, normalizeText(p.name), p.area, p.shift, p.position);
    }
    // Operaciones que antes solo estaban en intranet y ahora las define la matriz general.
    run(
      db,
      `DELETE FROM skills WHERE source = 'intranet'
         AND code IN (SELECT code FROM operations WHERE source = 'matriz')`,
    );
    replaceSkills(db, 'matriz', data.skills);
    return summary(
      'Matriz general',
      {
        Operaciones: data.operations.length,
        Personas: data.people.length,
        Habilidades: data.skills.length,
      },
      data.errors,
    );
  });
}

function importIntranet(db: Db, data: ReturnType<typeof parseIntranet>) {
  if (count(db, 'SELECT COUNT(*) AS n FROM operations') === 0) {
    throw invalidFile('Importa primero la matriz general (Matriz de Habilidades Operativas.xlsx)');
  }
  return transaction(db, () => {
    // La matriz general manda: de aquí solo se agregan las operaciones que le faltan.
    const insert = db.prepare(
      `INSERT INTO operations (code, name, line, position, source)
       VALUES (?, ?, ?, (SELECT MAX(position) + 1 FROM operations), 'intranet')
       ON CONFLICT (code) DO UPDATE SET name = excluded.name, line = excluded.line
         WHERE source = 'intranet'`,
    );
    const line = lineNames(db);
    for (const o of data.operations) insert.run(o.code, o.name, line(o.line));
    const own = new Set(
      all<{ code: string }>(db, "SELECT code FROM operations WHERE source = 'intranet'").map(
        (r) => r.code,
      ),
    );
    const skills = data.skills.filter((s) => own.has(s.code));

    const setPg = db.prepare('UPDATE operations SET pg = ? WHERE code = ?');
    for (const { code } of all<{ code: string }>(db, 'SELECT code FROM operations')) {
      const pg = data.pgByPrefix.get(linePrefix(code));
      if (pg) setPg.run(pg, code);
    }
    const setCategory = db.prepare('UPDATE operations SET category = ? WHERE code = ?');
    for (const [code, category] of data.categories) setCategory.run(category, code);

    const withSkill = new Set(skills.map((s) => s.employee));
    addMissingPeople(
      db,
      data.people.filter((p) => withSkill.has(p.id)),
    );
    replaceSkills(db, 'intranet', skills);
    addMissingPeople(
      db,
      data.courses.map((c) => ({ id: c.employee, name: c.name, shift: '' })),
    );
    const addCourse = db.prepare(
      'INSERT INTO courses (employee, course, date) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
    );
    // shortcut: un curso borrado en la app regresa al reimportar este libro; marcarlo como
    // borrado (igual que el nivel 0 de skills) si llega a ocurrir en la práctica.
    for (const c of data.courses) addCourse.run(c.employee, c.course, c.date);
    return summary(
      'Matrices en intranet',
      {
        'Líneas con PG': data.pgByPrefix.size,
        'Operaciones con criticidad': data.categories.size,
        'Operaciones que no están en la matriz general': own.size,
        'Habilidades de esas operaciones': skills.length,
        Cursos: data.courses.length,
      },
      data.errors,
    );
  });
}

function importHistory(db: Db, data: ReturnType<typeof parseHistory>) {
  return transaction(db, () => {
    const line = lineNames(db);
    addMissingPeople(
      db,
      data.rows.map((r) => ({ id: r.employee, name: r.name, shift: '' })),
    );
    const before = count(db, 'SELECT COUNT(*) AS n FROM certifications');
    const upsert = db.prepare(
      `INSERT INTO certifications
         (id, employee, line, operation, level, motive, hours, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET employee = excluded.employee, line = excluded.line,
         operation = excluded.operation, level = excluded.level, motive = excluded.motive,
         hours = excluded.hours, completed_at = excluded.completed_at`,
    );
    for (const r of data.rows) {
      upsert.run(
        r.id,
        r.employee,
        line(r.line),
        r.operation,
        r.level,
        r.motive,
        r.hours,
        r.completedAt,
      );
    }
    const added = count(db, 'SELECT COUNT(*) AS n FROM certifications') - before;
    return summary(
      'Historial de certificaciones',
      {
        'Filas válidas': data.rows.length,
        Agregadas: added,
        'Ya existentes (actualizadas)': data.rows.length - added,
      },
      data.errors,
    );
  });
}

/** Formato del employees.json de la versión 1 (solo lo que no viene en los Excel). */
export type LegacyData = Record<
  string,
  {
    n: string;
    c?: { curso: string; fecha: string | null }[];
    o?: { descripcion: string; fecha: string | null; meta: string | null }[];
  }
>;

/**
 * Migración única de la versión 1: personas, cursos y objetivos. Las habilidades NO se migran:
 * la matriz general es más reciente que esa copia. Se puede repetir sin duplicar.
 */
export function importLegacy(db: Db, data: LegacyData) {
  return transaction(db, () => {
    // El extractor anterior creó registros fantasma con nómina "None" o en blanco.
    const valid = Object.entries(data).filter(([id]) => /^[0-9]{1,8}$/.test(id));
    const people = valid.map(([id, e]) => ({ id, name: e.n, shift: '' }));
    addMissingPeople(db, people);
    let courses = 0;
    let objectives = 0;
    for (const [id, e] of valid) {
      for (const c of e.c ?? []) {
        courses += run(
          db,
          'INSERT INTO courses (employee, course, date) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
          id,
          c.curso,
          c.fecha ?? '',
        ).changes;
      }
      for (const o of e.o ?? []) {
        objectives += run(
          db,
          `INSERT INTO objectives (employee, description, due, target) VALUES (?, ?, ?, ?)
           ON CONFLICT DO NOTHING`,
          id,
          o.descripcion,
          o.fecha ?? '',
          o.meta ?? '',
        ).changes;
      }
    }
    return {
      Personas: people.length,
      'Registros sin nómina (omitidos)': Object.keys(data).length - valid.length,
      'Cursos agregados': courses,
      'Objetivos agregados': objectives,
    };
  });
}
