import { normalizeText } from '../../../../shared/normalize.ts';
import {
  COMPETENCE_MATRICES,
  type EvaluationRow,
  type HeadcountChange,
  type ImportSummary,
} from '../../../../shared/schemas.ts';
import { all, count, type Db, one, run, transaction } from '../../db/connection.ts';
import { insertCertification } from '../certifications/service.ts';
import {
  findCompetenceSheet,
  findPlanSheet,
  parseCompetences,
  parsePlan,
} from '../competences/parser.ts';
import { setPersonFields } from '../people/service.ts';
import {
  type HeadcountPerson,
  invalidFile,
  isHistory,
  linePrefix,
  openWorkbook,
  parseEvaluations,
  parseGeneral,
  parseHeadcount,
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
export async function importWorkbook(
  db: Db,
  buf: Buffer,
  { by = 'sistema', apply = true }: { by?: string; apply?: boolean } = {},
): Promise<ImportSummary> {
  const wb = await openWorkbook(buf);
  // Antes que la matriz general: el libro de indirectos también tiene una hoja "Matriz General".
  const isIntranet = wb.worksheets.some((ws) => ws.name.startsWith('PG '));
  const competences = isIntranet ? null : findCompetenceSheet(wb);
  if (competences) return importCompetences(db, parseCompetences(wb, competences));
  const plan = isIntranet ? null : findPlanSheet(wb);
  if (plan) return importPlan(db, parsePlan(plan));
  const general = wb.getWorksheet('Matriz General');
  if (general) return importGeneral(db, parseGeneral(general), by);
  if (isIntranet) {
    return importIntranet(db, parseIntranet(wb));
  }
  const evaluations = parseEvaluations(wb);
  if (evaluations) return importEvaluations(db, evaluations, apply);
  const first = wb.worksheets[0];
  if (!first) throw invalidFile('El archivo no contiene hojas');
  if (!isHistory(first)) {
    const headcount = wb.worksheets.map(parseHeadcount).find((h) => h && h.people.length > 0);
    if (headcount) return importHeadcount(db, headcount, by, apply);
  }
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
function addMissingPeople(
  db: Db,
  people: (Pick<Person, 'id' | 'name' | 'shift'> & Partial<Person>)[],
) {
  const insert = db.prepare(
    `INSERT INTO employees (id, name, name_norm, area, shift, position) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT DO NOTHING`,
  );
  for (const p of people) {
    insert.run(p.id, p.name, normalizeText(p.name), p.area ?? '', p.shift, p.position ?? '');
  }
}

/** Reemplaza los niveles que cargó este mismo archivo; los capturados en la app se conservan. */
function replaceSkills(db: Db, source: 'matriz' | 'intranet', skills: Skill[]) {
  run(db, 'DELETE FROM skills WHERE source = ?', source);
  const insert = db.prepare(
    'INSERT INTO skills (employee, code, level, source) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
  );
  for (const s of skills) insert.run(s.employee, s.code, s.level, source);
}

function importGeneral(db: Db, data: ReturnType<typeof parseGeneral>, by: string) {
  return transaction(db, () => {
    const upsertOperation = db.prepare(
      `INSERT INTO operations (code, name, line, zone, position, source)
       VALUES (?, ?, ?, ?, ?, 'matriz')
       ON CONFLICT (code) DO UPDATE SET name = excluded.name, line = excluded.line,
         zone = excluded.zone, position = excluded.position, source = excluded.source`,
    );
    for (const o of data.operations) upsertOperation.run(o.code, o.name, o.line, o.zone, o.col);
    addMissingPeople(db, data.people);
    // Quien ya existía se actualiza dejando cada cambio en su historial.
    for (const { id, name, area, shift, position } of data.people) {
      setPersonFields(db, id, { name, area, shift, position }, 'matriz', by);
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

const TYPE_ORDER = { alta: 0, reingreso: 1, cambio: 2, baja: 3 };
const sameWords = (a: string, b: string) =>
  normalizeText(a).split(' ').sort().join(' ') === normalizeText(b).split(' ').sort().join(' ');

/**
 * Headcount: la lista completa del personal activo. Quien no está en la app es alta; quien ya
 * estaba se actualiza (línea, turno, puesto, máquina) con historial; quien estaba activo y ya no
 * viene es baja (no se borra nada). Con apply = false todo corre en una transacción que se
 * revierte: la vista previa es exactamente lo que se aplicaría.
 */
function importHeadcount(
  db: Db,
  data: NonNullable<ReturnType<typeof parseHeadcount>>,
  by: string,
  apply: boolean,
): ImportSummary {
  return previewable(db, apply, () => {
    const before = new Map(
      all<HeadcountPerson & { active: number }>(
        db,
        'SELECT id, name, area, shift, position, machine, active FROM employees',
      ).map((r) => [r.id, r]),
    );
    const people: HeadcountChange[] = [];
    let unchanged = 0;
    for (const p of data.people) {
      const old = before.get(p.id);
      if (!old) {
        addMissingPeople(db, [{ shift: '', ...p }]);
        if (p.machine) run(db, 'UPDATE employees SET machine = ? WHERE id = ?', p.machine, p.id);
        run(
          db,
          `INSERT INTO employee_history (employee, field, old_value, new_value, source, username)
           VALUES (?, 'active', '', 'Alta', 'headcount', ?)`,
          p.id,
          by,
        );
        people.push({ id: p.id, name: p.name, type: 'alta', changes: [] });
        continue;
      }
      // Solo cuenta como cambio lo que difiere de verdad (no mayúsculas, acentos u orden del nombre).
      const next: Parameters<typeof setPersonFields>[2] = { active: true };
      if (!sameWords(old.name, p.name)) next.name = p.name;
      for (const k of ['area', 'shift', 'position', 'machine'] as const) {
        const v = p[k];
        if (v !== undefined && normalizeText(v) !== normalizeText(old[k] ?? '')) next[k] = v;
      }
      const changes = setPersonFields(db, p.id, next, 'headcount', by);
      if (old.active === 0) {
        people.push({ id: p.id, name: p.name, type: 'reingreso', changes });
      } else if (changes.length > 0) {
        people.push({ id: p.id, name: p.name, type: 'cambio', changes });
      } else unchanged++;
    }
    const inFile = new Set(data.people.map((p) => p.id));
    for (const old of before.values()) {
      if (old.active === 0 || inFile.has(old.id)) continue;
      const changes = setPersonFields(db, old.id, { active: false }, 'headcount', by);
      people.push({ id: old.id, name: old.name, type: 'baja', changes });
    }
    people.sort((a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.name.localeCompare(b.name));
    const n = (type: HeadcountChange['type']) => people.filter((p) => p.type === type).length;
    return {
      ...summary(
        'Headcount',
        {
          [`Personas en el archivo (hoja "${data.sheet}")`]: data.people.length,
          Altas: n('alta'),
          Bajas: n('baja'),
          Reingresos: n('reingreso'),
          'Con cambios': n('cambio'),
          'Sin cambios': unchanged,
        },
        data.errors,
      ),
      pending: !apply,
      people,
    };
  });
}

/**
 * Corre `fn` en una transacción. Con apply = false la revierte al final: la vista previa es
 * exactamente lo que se aplicaría.
 */
function previewable<T>(db: Db, apply: boolean, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec(apply ? 'COMMIT' : 'ROLLBACK');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export const EVALUATION_MOTIVE = 'Evaluación de operador (F.P.6.0.6-42)';

/**
 * Formato de evaluación de operadores: cada "A" con nivel se registra como certificación (y sube
 * la matriz si es la más reciente). Las "R" (re-entrenar) solo se listan. La persona debe existir
 * en la app (las altas llegan por headcount). Reimportar el mismo formato no duplica.
 */
function importEvaluations(
  db: Db,
  data: NonNullable<ReturnType<typeof parseEvaluations>>,
  apply: boolean,
): ImportSummary {
  return previewable(db, apply, () => {
    const errors = [...data.errors];
    const evaluations: EvaluationRow[] = [];
    const catalog = all<{ code: string; line: string; name: string }>(
      db,
      'SELECT code, line, name FROM operations',
    );
    for (const e of data.rows) {
      const person = one<{ name: string }>(
        db,
        'SELECT name FROM employees WHERE id = ?',
        e.employee,
      );
      if (!person) {
        errors.push({ where: e.where, message: `La nómina ${e.employee} no está en la app` });
        continue;
      }
      // El evaluador elige el NOMBRE; el código lo pone una fórmula con el catálogo propio del
      // formato, que no siempre coincide con el de la app. El código vale solo si el nombre
      // coincide; si no, se busca el nombre (primero en la misma línea del código).
      const byCode = e.code ? catalog.find((o) => o.code === e.code) : undefined;
      const named = e.operationName
        ? catalog.filter((o) => normalizeText(o.name) === normalizeText(e.operationName))
        : [];
      const single = <T>(list: T[]) => (list.length === 1 ? list[0] : undefined);
      const op =
        !e.operationName ||
        (byCode && normalizeText(byCode.name) === normalizeText(e.operationName))
          ? byCode
          : (single(named.filter((o) => linePrefix(o.code) === linePrefix(e.code))) ??
            single(named));
      if (!op) {
        errors.push({
          where: e.where,
          message:
            named.length > 1
              ? `Hay varias operaciones "${e.operationName}" en el catálogo; no se sabe cuál es`
              : byCode
                ? `El formato dice "${e.operationName}", pero ${e.code} en la app es "${byCode.name}" y ese nombre no está en el catálogo`
                : `No existe la operación ${e.code || e.operationName} en el catálogo`,
        });
        continue;
      }
      const row = {
        where: e.where,
        employee: e.employee,
        name: person.name,
        line: op.line,
        code: op.code,
        operation: op.name,
        level: e.level,
        date: e.date.slice(0, 10),
      };
      if (e.result === 'R') {
        evaluations.push({ ...row, status: 're-entrenar' });
        continue;
      }
      const level = e.level ?? 0;
      const dup = one(
        db,
        `SELECT 1 AS ok FROM certifications WHERE employee = ? AND line = ? AND operation = ?
           AND level = ? AND completed_at = ?`,
        e.employee,
        op.line,
        op.name,
        level,
        e.date,
      );
      if (!dup) {
        insertCertification(db, {
          employee: e.employee,
          code: op.code,
          level,
          motive: EVALUATION_MOTIVE,
          hours: null,
          completedAt: e.date,
        });
      }
      evaluations.push({ ...row, status: dup ? 'ya registrada' : 'nueva' });
    }
    const n = (s: EvaluationRow['status']) => evaluations.filter((r) => r.status === s).length;
    return {
      ...summary(
        'Evaluación de operadores',
        {
          'Certificaciones nuevas': n('nueva'),
          'Ya registradas (sin cambio)': n('ya registrada'),
          'Re-entrenar (no certifica)': n('re-entrenar'),
        },
        errors,
      ),
      pending: !apply,
      evaluations,
    };
  });
}

/** Matriz de competencias: reemplaza todas las filas de ese libro (indirectos, directos…). */
function importCompetences(db: Db, data: ReturnType<typeof parseCompetences>) {
  return transaction(db, () => {
    run(db, 'DELETE FROM competences WHERE matrix = ?', data.kind);
    const insert = db.prepare(
      `INSERT INTO competences
         (matrix, employee, name, name_norm, position, area, responsible, course, type, qem,
          client, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    );
    for (const r of data.rows) {
      insert.run(
        data.kind,
        r.employee,
        r.name,
        normalizeText(r.name),
        r.position,
        r.area,
        r.responsible,
        r.course,
        r.type,
        r.qem,
        r.client,
        r.status,
      );
    }
    const n = (status: 'C' | 'P') => data.rows.filter((r) => r.status === status).length;
    return summary(
      'Matriz de competencias',
      {
        [`Personas en ${COMPETENCE_MATRICES[data.kind]} (hoja "${data.sheet}")`]: new Set(
          data.rows.map((r) => r.employee),
        ).size,
        Cursos: data.courses,
        Completados: n('C'),
        Pendientes: n('P'),
      },
      data.errors,
    );
  });
}

/** Plan anual de capacitación: reemplaza el plan completo. */
function importPlan(db: Db, data: ReturnType<typeof parsePlan>) {
  return transaction(db, () => {
    run(db, 'DELETE FROM training_plan');
    const insert = db.prepare(
      `INSERT INTO training_plan
         (course, classification, date, planned, completed, responsible, instructor)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const r of data.rows) {
      insert.run(
        r.course,
        r.classification,
        r.date,
        r.planned,
        r.completed,
        r.responsible,
        r.instructor,
      );
    }
    return summary(
      'Plan anual de capacitación',
      {
        [`Cursos programados (hoja "${data.sheet}")`]: data.rows.length,
        'Con asistencia registrada': data.rows.filter((r) => r.completed !== null).length,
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
