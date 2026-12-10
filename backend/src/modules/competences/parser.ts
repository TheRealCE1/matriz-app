import type ExcelJS from 'exceljs';
import { normalizeText } from '../../../../shared/normalize.ts';
import type { CompetenceMatrix, CompetenceRow, PlanRow } from '../../../../shared/schemas.ts';
import { employeeId, parseDate, plain, type RowError, text } from '../import/parser.ts';

/**
 * Libros de RH que alimentaban el Power BI "CT-ESL-HR Matrix of Competences". Cada uno tiene una
 * hoja ancha: datos de la persona y una columna por curso con C (completado), P (programado) o N/A.
 */
const ID_HEADERS = ['nomina', 'no emp', 'no empleado', 'numero de empleado'];
const PERSON_HEADERS = {
  name: ['nombre'],
  position: ['puesto'],
  area: ['area'],
  responsible: ['responsable de area', 'responsable'],
} as const;
/** Encabezados de datos de la persona que no son cursos. */
const NOT_COURSES = new Set([
  ...ID_HEADERS,
  ...Object.values(PERSON_HEADERS).flat(),
  'global id',
  'fecha de ingreso',
]);

const visible = (wb: ExcelJS.Workbook) =>
  wb.worksheets.filter((ws) => ws.state === 'visible' && !/no usar/i.test(ws.name));

/** Fila de encabezados: la primera (de las 30 de arriba) con nómina y nombre. */
function findHeader(ws: ExcelJS.Worksheet) {
  for (let row = 1; row <= Math.min(ws.rowCount, 30); row++) {
    const cols = new Map<string, number>();
    for (let col = 1; col <= ws.columnCount; col++) {
      const h = normalizeText(text(ws, row, col));
      if (h && !cols.has(h)) cols.set(h, col);
    }
    const id = ID_HEADERS.map((h) => cols.get(h)).find(Boolean);
    if (id && cols.has('nombre')) return { row, id, cols };
  }
  return null;
}

/** Libro por el título de la hoja ("MATRIZ DE COMPETENCIAS - DIRECTOS", "Área: Auditor…", "CSR VW"). */
function matrixKind(ws: ExcelJS.Worksheet, headRow: number): CompetenceMatrix | null {
  const words: string[] = [];
  for (let row = 1; row < headRow; row++) {
    for (let col = 1; col <= Math.min(ws.columnCount, 10); col++) words.push(text(ws, row, col));
  }
  // Los títulos vienen espaciados ("M A T R I Z"): se comparan sin espacios.
  const t = normalizeText(words.join(' ')).replace(/ /g, '');
  if (t.includes('auditor')) return 'auditores';
  if (t.includes('indirectos')) return 'indirectos';
  if (t.includes('directos')) return 'directos';
  if (t.includes('csr')) return 'csr';
  return null;
}

/** ¿Es un libro de la matriz de competencias? Devuelve su hoja principal. */
export function findCompetenceSheet(wb: ExcelJS.Workbook) {
  for (const ws of visible(wb)) {
    const head = findHeader(ws);
    const kind = head && matrixKind(ws, head.row);
    if (head && kind) return { ws, head, kind };
  }
  return null;
}

/** Catálogo de cursos de las otras hojas ("Tipo de cursos", "Listado de Cursos"). */
function courseCatalog(wb: ExcelJS.Workbook) {
  const catalog = new Map<string, { type: string; qem: string; client: string }>();
  for (const ws of wb.worksheets) {
    for (let row = 1; row <= Math.min(ws.rowCount, 10); row++) {
      const col: Partial<Record<'course' | 'type' | 'qem' | 'client', number>> = {};
      for (let c = 1; c <= Math.min(ws.columnCount, 10); c++) {
        const h = normalizeText(text(ws, row, c));
        if (h === 'curso') col.course ??= c;
        else if (h === 'tipo') col.type ??= c;
        else if (h === 'cliente') col.client ??= c;
        else if (h === 'zf qem 5p') col.qem ??= c;
      }
      if (!col.course || !(col.type || col.client || col.qem)) continue;
      for (let r = row + 1; r <= ws.rowCount; r++) {
        const course = normalizeText(text(ws, r, col.course));
        const at = (k: keyof typeof col) => (col[k] ? text(ws, r, col[k]) : '');
        if (course && !catalog.has(course)) {
          catalog.set(course, { type: at('type'), qem: at('qem'), client: at('client') });
        }
      }
      break;
    }
  }
  return catalog;
}

/** Área y responsable por nómina de la hoja de headcount (cve_empleado, AreaEsp…). */
function headcountAreas(wb: ExcelJS.Workbook) {
  const out = new Map<string, { area: string; responsible: string }>();
  for (const ws of wb.worksheets) {
    const h = new Map<string, number>();
    for (let c = 1; c <= ws.columnCount; c++) h.set(normalizeText(text(ws, 1, c)), c);
    const id = h.get('cve empleado');
    const area = h.get('areaesp');
    if (!id || !area) continue;
    const resp = [...h].find(([k]) => k.startsWith('responsable dir'))?.[1];
    for (let r = 2; r <= ws.rowCount; r++) {
      const emp = employeeId(text(ws, r, id));
      if (emp && !out.has(emp)) {
        out.set(emp, { area: text(ws, r, area), responsible: resp ? text(ws, r, resp) : '' });
      }
    }
  }
  return out;
}

/** Encabezado del grupo de columnas (fila de arriba, celda combinada): "COMPETENCIAS BÁSICAS". */
function section(ws: ExcelJS.Worksheet, row: number, col: number) {
  if (row < 1) return '';
  const cell = ws.getRow(row).getCell(col);
  const master = cell.isMerged ? cell.master : cell;
  return text(ws, Number(master.row), Number(master.col));
}

const typeFromSection = (s: string) => {
  const n = normalizeText(s);
  return n.includes('basic') ? 'Basicos' : n.includes('especific') ? 'Especificos' : '';
};

export function parseCompetences(
  wb: ExcelJS.Workbook,
  { ws, head, kind }: NonNullable<ReturnType<typeof findCompetenceSheet>>,
) {
  const col = (k: keyof typeof PERSON_HEADERS) =>
    PERSON_HEADERS[k].map((h) => head.cols.get(h)).find(Boolean) ?? 0;
  const person = {
    name: col('name'),
    position: col('position'),
    area: col('area'),
    responsible: col('responsible'),
  };
  const catalog = courseCatalog(wb);
  const courses: { col: number; course: string; type: string; qem: string; client: string }[] = [];
  const seen = new Set<string>();
  for (let c = 1; c <= ws.columnCount; c++) {
    const course = text(ws, head.row, c);
    const key = normalizeText(course);
    if (!key || NOT_COURSES.has(key) || seen.has(key)) continue;
    seen.add(key);
    const known = catalog.get(key);
    const group = section(ws, head.row - 1, c);
    const client = kind === 'csr' ? (known?.client || group.replace(/^CSR\s+/i, '')).trim() : '';
    courses.push({
      col: c,
      course,
      type:
        kind === 'csr'
          ? normalizeText(client) === 'general' || !client
            ? 'General'
            : 'Customer'
          : known?.type || typeFromSection(group),
      qem: known?.qem ?? '',
      client: normalizeText(client) === 'general' ? 'General' : client.toUpperCase(),
    });
  }
  const fallback = headcountAreas(wb);
  const rows: CompetenceRow[] = [];
  const errors: RowError[] = [];
  for (let r = head.row + 1; r <= ws.rowCount; r++) {
    const rawId = text(ws, r, head.id);
    if (!rawId) continue;
    const employee = employeeId(rawId);
    const name = text(ws, r, person.name);
    if (!employee || !name || name.startsWith('#')) {
      errors.push({ where: `${ws.name}!Fila ${r}`, message: 'Nómina o nombre inválido' });
      continue;
    }
    // En Directos, área y responsable son BUSCARV sin resultado guardado: se toman del headcount.
    const hc = fallback.get(employee);
    const base = {
      employee,
      name,
      position: person.position ? text(ws, r, person.position) : '',
      area: (person.area ? text(ws, r, person.area) : '') || hc?.area || '',
      responsible:
        (person.responsible ? text(ws, r, person.responsible) : '') || hc?.responsible || '',
    };
    for (const c of courses) {
      const raw = text(ws, r, c.col).toUpperCase();
      if (raw === 'C' || raw === 'P') {
        rows.push({
          ...base,
          course: c.course,
          type: c.type,
          qem: c.qem,
          client: c.client,
          status: raw,
        });
      } else if (raw && raw !== 'N/A' && raw !== 'NA') {
        errors.push({
          where: `${ws.name}!${ws.getRow(r).getCell(c.col).address}`,
          message: `Estatus "${raw}" no reconocido en "${c.course}" (se espera C, P o N/A)`,
        });
      }
    }
  }
  return { kind, sheet: ws.name, courses: courses.length, rows, errors };
}

// ── Plan anual de capacitación ──────────────────────────────────────────────────────────────

const PLAN_HEADERS = {
  course: 'curso',
  classification: 'clasificacion',
  date: 'fecha',
  planned: 'planeado',
  completed: 'completado',
  responsible: 'responsable',
  instructor: 'instructor',
} as const;
type PlanColumn = keyof typeof PLAN_HEADERS;

/** Hoja con CURSO, Clasificación, Fecha, Planeado y Completado ("Plan Anual 2026"). */
export function findPlanSheet(wb: ExcelJS.Workbook) {
  for (const ws of visible(wb)) {
    for (let row = 1; row <= Math.min(ws.rowCount, 20); row++) {
      const cols = new Map<PlanColumn, number>();
      for (let c = 1; c <= Math.min(ws.columnCount, 30); c++) {
        const h = normalizeText(text(ws, row, c));
        const k = (Object.keys(PLAN_HEADERS) as PlanColumn[]).find((x) => PLAN_HEADERS[x] === h);
        if (k && !cols.has(k)) cols.set(k, c);
      }
      if (['course', 'date', 'planned', 'completed'].every((k) => cols.has(k as PlanColumn))) {
        return { ws, row, cols };
      }
    }
  }
  return null;
}

export function parsePlan({ ws, row: head, cols }: NonNullable<ReturnType<typeof findPlanSheet>>) {
  const rows: Omit<PlanRow, 'id'>[] = [];
  const errors: RowError[] = [];
  const str = (r: number, k: PlanColumn) => (cols.has(k) ? text(ws, r, cols.get(k) ?? 0) : '');
  const num = (r: number, k: PlanColumn) => {
    const v = plain(ws.getRow(r).getCell(cols.get(k) ?? 0).value);
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  };
  for (let r = head + 1; r <= ws.rowCount; r++) {
    const course = str(r, 'course');
    if (!course) continue;
    const date = parseDate(plain(ws.getRow(r).getCell(cols.get('date') ?? 0).value))?.slice(0, 10);
    const planned = num(r, 'planned');
    if (!date || planned === null) {
      errors.push({
        where: `${ws.name}!Fila ${r}`,
        message: `${course}: ${!date ? 'fecha inválida' : 'planeado inválido'}`,
      });
      continue;
    }
    rows.push({
      course,
      classification: str(r, 'classification'),
      date,
      planned,
      completed: num(r, 'completed'),
      responsible: str(r, 'responsible'),
      instructor: str(r, 'instructor'),
    });
  }
  return { sheet: ws.name, rows, errors };
}
