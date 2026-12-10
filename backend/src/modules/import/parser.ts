import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { normalizeText } from '../../../../shared/normalize.ts';
import {
  type Category,
  FIRST_APP_FOLIO,
  type ImportSummary,
  type Operation,
} from '../../../../shared/schemas.ts';
import { HttpError } from '../../lib/errors.ts';

export type RowError = ImportSummary['errorRows'][number];
export interface Person {
  id: string;
  name: string;
  area: string;
  shift: string;
  position: string;
}
export interface Skill {
  employee: string;
  code: string;
  level: number;
}
export interface Certification {
  id: number;
  employee: string;
  name: string;
  line: string;
  operation: string;
  level: number;
  motive: string;
  hours: number | null;
  completedAt: string;
}

const CODE = /^C-\w+-\d+$/;
/** Operaciones generales (TPM, 5s…): aparecen en muchas hojas, no identifican un PG. */
const SHARED_PREFIX = 'ZFMC';
const FIRST_OPERATION_COL = 7;
/** Nombre oficial de cada PG según la pestaña que lo encabeza en el libro de intranet. */
const PG_LABEL: Record<string, string> = {
  'PG CTT1': 'PG CTT_1',
  'PG CTT2': 'PG CTT_2',
  'PG Final Assy': 'PG Final Assy & Painting',
};
/** Criticidad según el color del encabezado (rojo / verde); cualquier otro es media. */
const CATEGORY_BY_COLOR: Record<string, Category> = { FFFF0000: 'A', FF92D050: 'C' };

export const invalidFile = (message: string) => new HttpError(400, message, 'INVALID_FILE');
export const linePrefix = (code: string) => code.split('-')[1] ?? '';

/** Un .xlsx/.xlsm es un ZIP: firma "PK\x03\x04". Se verifica el contenido, no la extensión. */
const looksLikeXlsx = (buf: Uint8Array) =>
  buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;

/** Abre el libro completo en memoria; los .xlsm se leen sin ejecutar macros. */
export async function openWorkbook(buf: Buffer) {
  if (!looksLikeXlsx(buf)) throw invalidFile('El archivo no es un Excel (.xlsx o .xlsm) válido');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    // exceljs falla con algunas tablas de Excel ("filterButton"); sin ellas las celdas se leen igual.
    try {
      const retry = new ExcelJS.Workbook();
      await retry.xlsx.load((await withoutTables(buf)) as unknown as ArrayBuffer);
      return retry;
    } catch {
      throw invalidFile('El archivo no es un Excel (.xlsx o .xlsm) válido');
    }
  }
  return wb;
}

/** Copia del libro sin las definiciones de tabla (xl/tables y sus referencias). */
async function withoutTables(buf: Buffer) {
  const zip = await JSZip.loadAsync(buf);
  for (const [name, file] of Object.entries(zip.files)) {
    if (name.startsWith('xl/tables/')) zip.remove(name);
    else if (/^xl\/worksheets\/_rels\/.+\.rels$/.test(name)) {
      const xml = await file.async('string');
      zip.file(name, xml.replace(/<Relationship [^>]*relationships\/table"[^>]*\/>/g, ''));
    } else if (/^xl\/worksheets\/[^/]+\.xml$/.test(name)) {
      const xml = await file.async('string');
      zip.file(name, xml.replace(/<tableParts[^>]*\/>|<tableParts[\s\S]*?<\/tableParts>/g, ''));
    }
  }
  const types = zip.file('[Content_Types].xml');
  if (types) {
    const xml = await types.async('string');
    zip.file('[Content_Types].xml', xml.replace(/<Override [^>]*\/xl\/tables\/[^>]*\/>/g, ''));
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** Valor "plano" de una celda de exceljs (fórmulas, texto enriquecido, hipervínculos). */
export function plain(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined || v instanceof Date || typeof v !== 'object') return v;
  if ('result' in v) return plain(v.result as ExcelJS.CellValue);
  if ('richText' in v) return v.richText.map((t) => t.text).join('');
  if ('text' in v) return plain(v.text as ExcelJS.CellValue);
  return undefined; // errores (#N/A) y fórmulas sin resultado
}

/** Celda como texto de una línea. Las combinadas solo valen en su primera celda. */
export function text(ws: ExcelJS.Worksheet, row: number, col: number): string {
  const cell = ws.getRow(row).getCell(col);
  if (cell.isMerged && cell.master !== cell) return '';
  const v = plain(cell.value);
  return typeof v === 'string' || typeof v === 'number'
    ? String(v).replace(/\s+/g, ' ').trim()
    : '';
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Fecha a 'AAAA-MM-DDTHH:MM:SS'. exceljs entrega las fechas como UTC que representan la hora "de
 * pared". Como texto acepta ISO y el formato M/D/AAAA h:mm:ss AM/PM del reporte anterior.
 */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return new Date(Math.round(v.getTime() / 1000) * 1000).toISOString().slice(0, 19);
  }
  if (typeof v !== 'string') return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(v.trim());
  const us =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM))?$/i.exec(
      v.trim(),
    );
  let parts: number[];
  if (iso) parts = iso.slice(1, 7).map((x) => Number(x ?? 0));
  else if (us) {
    const [mo, d, y, h, mi, s] = us.slice(1, 7).map((x) => Number(x ?? 0)) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    if (us[7] && (h < 1 || h > 12)) return null;
    parts = [y, mo, d, us[7] ? (h % 12) + (us[7].toUpperCase() === 'PM' ? 12 : 0) : 0, mi, s];
  } else return null;
  const [y = 0, mo = 0, d = 0, h = 0, mi = 0, s = 0] = parts;
  const out = `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(s)}`;
  // Rechaza fechas imposibles como 2026-02-30 (Date las "corrige" en silencio).
  const check = new Date(`${out}Z`);
  return !Number.isNaN(check.getTime()) && check.toISOString().startsWith(out) ? out : null;
}

export const employeeId = (s: string) =>
  /^\d{1,8}$/.test(s) && Number(s) > 0 ? String(Number(s)) : null;

/** Nivel 1-4; null = vacío o 0; undefined = valor inválido. */
function skillLevel(v: unknown): number | null | undefined {
  if (v === null || v === undefined || v === 0) return null;
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= 4 ? n || null : undefined;
}

// ── "Matriz de Habilidades Operativas.xlsx" ─────────────────────────────────────────────────

/** Hoja "Matriz General": códigos en la fila 3, línea en la 4, zona en la 5 y operación en la 6. */
export function parseGeneral(ws: ExcelJS.Worksheet) {
  const operations: (Pick<Operation, 'code' | 'name' | 'line' | 'zone'> & { col: number })[] = [];
  const seen = new Set<string>();
  let line = '';
  let zone = '';
  for (let col = FIRST_OPERATION_COL; col <= ws.columnCount; col++) {
    const newLine = text(ws, 4, col);
    if (newLine) {
      line = newLine;
      zone = ''; // la zona se arrastra solo dentro de su línea
    }
    zone = text(ws, 5, col) || zone;
    const code = text(ws, 3, col);
    const name = text(ws, 6, col);
    if (!CODE.test(code) || !name || !line || seen.has(code)) continue;
    seen.add(code);
    operations.push({ code, name, line, zone, col });
  }
  const people: Person[] = [];
  const skills: Skill[] = [];
  const errors: RowError[] = [];
  for (let row = 7; row <= ws.rowCount; row++) {
    const rawId = text(ws, row, 1);
    if (!rawId) continue;
    const id = employeeId(rawId);
    const name = text(ws, row, 2);
    if (!id || !name) {
      errors.push({ where: `Fila ${row}`, message: 'Nómina o nombre inválido' });
      continue;
    }
    people.push({
      id,
      name,
      area: text(ws, row, 3),
      shift: text(ws, row, 5),
      position: text(ws, row, 6),
    });
    const r = ws.getRow(row);
    for (const op of operations) {
      const level = skillLevel(plain(r.getCell(op.col).value));
      if (level === undefined) {
        errors.push({
          where: `${r.getCell(op.col).address}`,
          message: `Nivel inválido (se espera 1 a 4) en ${op.code}, nómina ${id}`,
        });
      } else if (level) skills.push({ employee: id, code: op.code, level });
    }
  }
  if (operations.length === 0 || people.length === 0) {
    throw invalidFile('La hoja "Matriz General" no tiene operaciones o personas reconocibles');
  }
  return { operations, people, skills, errors };
}

// ── "MATRICES EN INTRANET CC.xlsm" ──────────────────────────────────────────────────────────

/**
 * Cada pestaña "PG …" agrupa las hojas de línea que le siguen. De ahí salen el PG de cada línea
 * (la fila 1 de la matriz general está desactualizada), la criticidad, y las operaciones que no
 * están en la matriz general (p. ej. Lavadora Durr), más los cursos de "Soldadura básica".
 */
export function parseIntranet(wb: ExcelJS.Workbook) {
  const pgByPrefix = new Map<string, string>();
  const categories = new Map<string, Category>();
  const operations = new Map<string, Pick<Operation, 'code' | 'name' | 'line'>>();
  const people = new Map<string, Person>();
  const skills = new Map<string, Skill>();
  const errors: RowError[] = [];
  let pg = '';
  // wb.worksheets respeta el orden de las pestañas.
  for (const ws of wb.worksheets) {
    if (ws.name.startsWith('PG ')) {
      pg = PG_LABEL[ws.name] ?? ws.name;
      continue;
    }
    const head = findHeader(ws);
    if (!head || ws.name.startsWith('.')) continue;
    let line = '';
    for (let c = head.col + 2; c <= ws.columnCount && !line; c++) line = text(ws, head.row - 1, c);
    line ||= ws.name.trim();

    const cols: { col: number; code: string }[] = [];
    for (let row = 1; row < head.row; row++) {
      for (let col = head.col + 1; col <= ws.columnCount; col++) {
        const code = text(ws, row, col);
        const name = text(ws, head.row, col);
        // Los encabezados numéricos (1-4) son los conteos por nivel, no operaciones.
        if (!CODE.test(code) || !name || /^\d+$/.test(name)) continue;
        if (linePrefix(code) === SHARED_PREFIX) continue;
        if (pg && !pgByPrefix.has(linePrefix(code))) pgByPrefix.set(linePrefix(code), pg);
        if (ws.state !== 'visible') continue;
        if (!categories.has(code)) {
          const fill = ws.getRow(head.row).getCell(col).fill;
          const color = fill?.type === 'pattern' ? (fill.fgColor?.argb ?? '') : '';
          categories.set(code, CATEGORY_BY_COLOR[color] ?? 'B');
        }
        if (!operations.has(code)) operations.set(code, { code, name, line });
        cols.push({ col, code });
      }
    }

    const shiftCol = findColumn(ws, head.row, 'turno');
    for (let row = head.row + 1; cols.length > 0 && row <= ws.rowCount; row++) {
      const id = employeeId(text(ws, row, head.col));
      const name = text(ws, row, head.col + 1);
      if (!id || !name || name.startsWith('#')) continue;
      if (!people.has(id)) {
        const shift = shiftCol ? text(ws, row, shiftCol) : '';
        people.set(id, { id, name, area: '', shift, position: '' });
      }
      for (const { col, code } of cols) {
        const cell = ws.getRow(row).getCell(col);
        const level = skillLevel(plain(cell.value));
        if (level === undefined) {
          errors.push({
            where: `${ws.name}!${cell.address}`,
            message: `Nivel inválido en ${code}`,
          });
        } else if (level) skills.set(`${id}|${code}`, { employee: id, code, level });
      }
    }
  }
  if (pgByPrefix.size === 0) throw invalidFile('No se encontraron pestañas "PG …" con sus líneas');

  const courses: { employee: string; name: string; course: string; date: string }[] = [];
  const cs = wb.getWorksheet('Soldadura básica');
  for (let row = 2; cs && row <= cs.rowCount; row++) {
    const id = employeeId(text(cs, row, 1));
    const course = text(cs, row, 4).replace(/^[" ]+|[" ]+$/g, '');
    if (!id || !course) continue;
    const date = parseDate(plain(cs.getRow(row).getCell(3).value))?.slice(0, 10) ?? '';
    courses.push({ employee: id, name: text(cs, row, 2) || `Empleado ${id}`, course, date });
  }
  return {
    pgByPrefix,
    categories,
    operations: [...operations.values()],
    people: [...people.values()],
    skills: [...skills.values()],
    courses,
    errors,
  };
}

function findHeader(ws: ExcelJS.Worksheet) {
  for (let row = 2; row <= Math.min(ws.rowCount, 20); row++) {
    for (let col = 1; col <= Math.min(ws.columnCount, 10); col++) {
      if (normalizeText(text(ws, row, col)) === 'nomina') return { row, col };
    }
  }
  return null;
}

function findColumn(ws: ExcelJS.Worksheet, row: number, name: string) {
  for (let col = 1; col <= ws.columnCount; col++) {
    if (normalizeText(text(ws, row, col)) === name) return col;
  }
  return 0;
}

// ── Historial de certificaciones ────────────────────────────────────────────────────────────

/** Encabezados aceptados (sin acentos ni mayúsculas). Los primeros seis son obligatorios. */
const HISTORY_COLUMNS = {
  id: ['id certificacion'],
  employee: ['codigo', 'codigo de empleado', 'nomina'],
  name: ['nombre completo', 'nombre'],
  line: ['linea'],
  level: ['certificacion'],
  completedAt: ['realizada', 'realizado'],
  operation: ['operacion', 'operaciones'],
  motive: ['motivo'],
  hours: ['hrs certificaciones', 'horas'],
} as const;
type HistoryColumn = keyof typeof HISTORY_COLUMNS;
const REQUIRED: HistoryColumn[] = ['id', 'employee', 'name', 'line', 'level', 'completedAt'];
const OPTIONAL: HistoryColumn[] = ['operation', 'motive', 'hours'];

/** "25%" o 0.25 → 1 … "100%" o 1 → 4. */
export function parsePercent(v: unknown): number | null {
  const s = typeof v === 'string' ? /^(\d+)\s*%$/.exec(v.trim())?.[1] : undefined;
  const level = s ? Number(s) / 25 : typeof v === 'number' ? v * 4 : 0;
  return [1, 2, 3, 4].includes(level) ? level : null;
}

/** Primera hoja con una fila por certificación. Las filas inválidas se reportan y se omiten. */
export function parseHistory(ws: ExcelJS.Worksheet) {
  const header = new Map<HistoryColumn, number>();
  let headRow = 0;
  for (let row = 1; row <= Math.min(ws.rowCount, 10) && !headRow; row++) {
    header.clear();
    for (let col = 1; col <= ws.columnCount; col++) {
      const name = normalizeText(text(ws, row, col));
      const key = [...REQUIRED, ...OPTIONAL].find((k) =>
        (HISTORY_COLUMNS[k] as readonly string[]).includes(name),
      );
      if (key && !header.has(key)) header.set(key, col);
    }
    if (header.has('id')) headRow = row;
  }
  const missing = REQUIRED.filter((k) => !header.has(k));
  if (missing.length > 0) {
    throw invalidFile(
      'Archivo no reconocido. Sube la matriz general, las matrices en intranet o un historial con ' +
        `las columnas obligatorias. Faltan: ${missing.map((k) => HISTORY_COLUMNS[k][0].toUpperCase()).join(', ')}`,
    );
  }
  const rows: Certification[] = [];
  const errors: RowError[] = [];
  for (let row = headRow + 1; row <= ws.rowCount; row++) {
    const str = (k: HistoryColumn) => {
      const col = header.get(k);
      return col ? text(ws, row, col) : '';
    };
    const raw = (k: HistoryColumn) => {
      const col = header.get(k);
      return col ? plain(ws.getRow(row).getCell(col).value) : undefined;
    };
    if (REQUIRED.every((k) => raw(k) === null || raw(k) === undefined || raw(k) === '')) continue;
    if (normalizeText(str('employee')) === 'total') continue; // fila de totales de la exportación
    const id = Number(str('id'));
    const employee = employeeId(str('employee'));
    const level = parsePercent(raw('level'));
    const completedAt = parseDate(raw('completedAt'));
    const hours = str('hours') === '' ? null : Number(str('hours'));
    const bad = [
      !(Number.isInteger(id) && id > 0 && id < FIRST_APP_FOLIO) && 'ID CERTIFICACION',
      !employee && 'CÓDIGO',
      !str('name') && 'NOMBRE COMPLETO',
      !str('line') && 'LINEA',
      !level && 'CERTIFICACION (25%, 50%, 75% o 100%)',
      !completedAt && 'REALIZADA (fecha y hora)',
      !(hours === null || hours >= 0) && 'HRS CERTIFICACIONES',
    ].filter(Boolean);
    if (bad.length > 0 || !employee || !level || !completedAt) {
      errors.push({ where: `Fila ${row}`, message: `Valor inválido en ${bad.join(', ')}` });
      continue;
    }
    rows.push({
      id,
      employee,
      name: str('name'),
      line: str('line'),
      operation: str('operation'),
      level,
      motive: str('motive'),
      hours,
      completedAt,
    });
  }
  return { rows, errors };
}

// ── Headcount (plantilla de personal) ───────────────────────────────────────────────────────

/** Encabezados aceptados (sin acentos ni mayúsculas). Nómina y nombre son obligatorios. */
const HEADCOUNT_COLUMNS = {
  id: [
    'nomina',
    'no nomina',
    'num nomina',
    'numero de nomina',
    'no de nomina',
    'numero nomina',
    'numero de empleado',
    'numero empleado',
    'no empleado',
    'no de empleado',
    'num empleado',
    'codigo de empleado',
    'id empleado',
    'employee id',
    'personal number',
    'numero personal',
    'no personal',
  ],
  name: [
    'nombre',
    'nombre completo',
    'nombre del empleado',
    'nombre empleado',
    'nombre del colaborador',
    'colaborador',
    'empleado',
    'employee name',
    'name',
  ],
  area: ['linea en tres', 'linea', 'area', 'linea de produccion', 'linea asignada', 'celda'],
  shift: ['turno', 'horario', 'shift'],
  position: [
    'puesto',
    'posicion',
    'descripcion de puesto',
    'puesto de trabajo',
    'job title',
    'position',
  ],
  machine: ['maquina', 'maquina asignada', 'equipo', 'estacion', 'estacion de trabajo'],
} as const;
export type HeadcountColumn = keyof typeof HEADCOUNT_COLUMNS;
export type HeadcountPerson = { id: string; name: string } & Partial<
  Record<Exclude<HeadcountColumn, 'id' | 'name'>, string>
>;

/**
 * Hoja con una fila por persona (nómina, nombre y opcionalmente línea, turno, puesto, máquina).
 * Devuelve null si la hoja no tiene esos encabezados. Las columnas que no vienen no se tocan.
 */
export function parseHeadcount(ws: ExcelJS.Worksheet) {
  const header = new Map<HeadcountColumn, number>();
  let headRow = 0;
  for (let row = 1; row <= Math.min(ws.rowCount, 20) && !headRow; row++) {
    header.clear();
    for (let col = 1; col <= ws.columnCount; col++) {
      const name = normalizeText(text(ws, row, col));
      const key = (Object.keys(HEADCOUNT_COLUMNS) as HeadcountColumn[]).find((k) =>
        (HEADCOUNT_COLUMNS[k] as readonly string[]).includes(name),
      );
      if (key && !header.has(key)) header.set(key, col);
    }
    if (header.has('id') && header.has('name')) headRow = row;
  }
  if (!headRow) return null;
  const people = new Map<string, HeadcountPerson>();
  const errors: RowError[] = [];
  for (let row = headRow + 1; row <= ws.rowCount; row++) {
    const str = (k: HeadcountColumn) => {
      const col = header.get(k);
      return col ? text(ws, row, col) : '';
    };
    if (!str('id') && !str('name')) continue;
    if (normalizeText(str('id')) === 'total') continue;
    const id = employeeId(str('id'));
    if (!id || !str('name')) {
      errors.push({ where: `${ws.name}!Fila ${row}`, message: 'Nómina o nombre inválido' });
      continue;
    }
    if (people.has(id)) {
      errors.push({
        where: `${ws.name}!Fila ${row}`,
        message: `Nómina ${id} repetida (se usa la primera)`,
      });
      continue;
    }
    const p: HeadcountPerson = { id, name: str('name') };
    // Celda vacía = sin dato: no borra lo que ya se tiene.
    for (const k of ['area', 'shift', 'position', 'machine'] as const) {
      if (header.has(k) && str(k)) p[k] = str(k);
    }
    people.set(id, p);
  }
  return { sheet: ws.name, columns: [...header.keys()], people: [...people.values()], errors };
}

/** ¿La hoja tiene la columna ID CERTIFICACION del historial en sus primeras filas? */
export function isHistory(ws: ExcelJS.Worksheet) {
  for (let row = 1; row <= Math.min(ws.rowCount, 10); row++) {
    for (let col = 1; col <= ws.columnCount; col++) {
      if (HISTORY_COLUMNS.id.includes(normalizeText(text(ws, row, col)) as 'id certificacion')) {
        return true;
      }
    }
  }
  return false;
}

// ── F.P.6.0.6-42 Formato de respuesta de evaluación de operadores ──────────────────────────

export interface Evaluation {
  where: string;
  employee: string;
  /** Código C-XXXX-NN; vacío si la fórmula no trae resultado (se busca por nombre). */
  code: string;
  /** Nombre de la operación escrito en el formato (renglón de abajo del código). */
  operationName: string;
  /** 'A' aprobó (certifica en `level`), 'R' re-entrenar (no certifica). */
  result: 'A' | 'R';
  level: number | null;
  date: string;
}

/** Fecha del formato: celda de fecha, o texto día/mes/año (formato de México). */
function evaluationDate(v: unknown): string | null {
  const dmy = typeof v === 'string' ? /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim()) : null;
  return dmy ? parseDate(`${dmy[3]}-${pad(Number(dmy[2]))}-${pad(Number(dmy[1]))}`) : parseDate(v);
}

/**
 * Calificación check list: A = aprobó, R = re-entrenar, "--" o vacío = no se aplicó, más el nivel
 * evaluado (1-4 o 25/50/75/100 %). La plantilla en blanco trae "1 2 3 4": ese texto no es nivel.
 * null = no se aplicó; string = error.
 */
export function evaluationResult(
  raw: string,
): Pick<Evaluation, 'result' | 'level'> | null | string {
  const s = raw.toUpperCase().replace(/\s+/g, ' ').trim();
  const stripped = s.replace(/[^A-Z0-9%-]/g, '');
  if (!stripped || /^-+$/.test(stripped) || stripped === '1234') return null;
  const result = /(^|[^A-Z])R([^A-Z]|$)/.test(s)
    ? 'R'
    : /(^|[^A-Z])A([^A-Z]|$)/.test(s)
      ? 'A'
      : null;
  const pcts = [...s.matchAll(/(25|50|75|100)\s*%/g)].map((m) => Number(m[1]) / 25);
  const digits = [...s.replace(/(25|50|75|100)\s*%/g, '').matchAll(/(?<!\d)[1-4](?!\d)/g)].map(
    (m) => Number(m[0]),
  );
  const levels = [...new Set([...pcts, ...digits])];
  if (!result)
    return `Calificación "${raw}" sin resultado (A = aprobó, R = re-entrenar, -- = no aplicó)`;
  if (result === 'R') return { result, level: levels.length === 1 ? (levels[0] ?? null) : null };
  if (levels.length !== 1) return `Calificación "${raw}": falta el nivel (1-4) o hay más de uno`;
  return { result, level: levels[0] ?? null };
}

/**
 * Hojas con el formato F.P.6.0.6-42: encabezado "No. Nómina … Calificación check list" y cada
 * evaluación en dos renglones (código de la operación arriba y su nombre abajo). Si la nómina se
 * escribe una sola vez para varias operaciones, aplica a los renglones siguientes.
 * Devuelve null si ninguna hoja tiene ese formato.
 */
export function parseEvaluations(wb: ExcelJS.Workbook) {
  const rows: Evaluation[] = [];
  const errors: RowError[] = [];
  let found = false;
  for (const ws of wb.worksheets) {
    let head = 0;
    let col: Partial<Record<'id' | 'date' | 'code' | 'result', number>> = {};
    for (let row = 1; row <= Math.min(ws.rowCount, 30) && !head; row++) {
      col = {};
      for (let c = 1; c <= ws.columnCount; c++) {
        const h = normalizeText(text(ws, row, c));
        if (h === 'no nomina' || h === 'nomina') col.id = c;
        else if (h === 'fecha') col.date = c;
        else if (h.startsWith('codigo de operacion')) col.code = c;
        else if (h.startsWith('calificacion')) col.result = c;
      }
      if (col.id && col.date && col.code && col.result) head = row;
    }
    if (!head) continue;
    found = true;
    const at = (row: number, k: keyof typeof col) => text(ws, row, col[k] ?? 0);
    let employee = '';
    for (let row = head + 1; row <= ws.rowCount; row++) {
      const code = at(row, 'code');
      const rawId = at(row, 'id');
      if (rawId) employee = employeeId(rawId) ?? '';
      // Solo el renglón de arriba de cada evaluación tiene calificación (la celda está combinada).
      const graded = evaluationResult(at(row, 'result'));
      if (graded === null) continue; // vacío, de firmas o no se aplicó la evaluación
      const where = `${ws.name}!Fila ${row}`;
      const date = evaluationDate(plain(ws.getRow(row).getCell(col.date ?? 0).value));
      const bad = [
        !employee && 'nómina inválida o vacía',
        !date && 'fecha inválida o vacía',
        !CODE.test(code) && !at(row + 1, 'code') && 'falta la operación',
        date && Date.parse(date) > Date.now() + 86_400_000 && 'fecha futura',
        typeof graded === 'string' && graded,
      ].filter(Boolean);
      if (bad.length > 0 || typeof graded === 'string' || !date) {
        errors.push({ where, message: `${code || 'Evaluación'}: ${bad.join('; ')}` });
        continue;
      }
      rows.push({
        where,
        employee,
        code: CODE.test(code) ? code : '',
        operationName: at(row + 1, 'code'),
        date,
        ...graded,
      });
    }
  }
  return found ? { rows, errors } : null;
}
