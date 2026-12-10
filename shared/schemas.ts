// Esquemas y tipos compartidos entre cliente y servidor (fuente única del contrato de la API).
import { z } from 'zod';

export const SEARCH_MIN_LENGTH = 2;
/** Nivel de habilidad 1-4 (25/50/75/100 %). */
export const LEVELS = [1, 2, 3, 4] as const;
export const LEVEL_NAME = ['', 'Opera', 'Hábil', 'Prepara', 'Enseña'] as const;
export const levelPct = (level: number) => `${level * 25}%`;
/** Criticidad de la operación, en el orden en que se muestra. */
export const CATEGORY_LABEL = { C: 'Básicas', A: 'Críticas', B: 'Medias' } as const;
export type Category = keyof typeof CATEGORY_LABEL;
/** Folio a partir del cual se numeran las certificaciones registradas en la app. */
export const FIRST_APP_FOLIO = 1_000_000;

/** Sin caracteres de control (invisibles; llegan al pegar desde otros sistemas). */
const clean = z
  .string()
  .trim()
  // eslint-disable-next-line no-control-regex -- detectar caracteres de control es el propósito
  .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), 'Contiene caracteres no válidos');
const text = (max: number) => clean.min(1, 'Requerido').max(max);
const optional = (max: number) => clean.max(max).default('');
const day = z.union([z.literal(''), z.iso.date('Fecha inválida')]).default('');
const paging = {
  page: z.number().int().min(1).max(10_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
};

/** Nómina sin ceros a la izquierda ("021583" y "21583" son la misma persona). */
export const employeeNumber = z
  .string()
  .trim()
  .regex(/^\d{1,8}$/, 'Nómina inválida')
  .transform((s) => String(Number(s)));
/** Las certificaciones no pueden ser anteriores a este año. */
export const FIRST_YEAR = 2000;
export const employeeParam = z.object({ id: employeeNumber });

/** Las consultas van por POST para que el texto buscado (posible nombre) no quede en URLs ni logs. */
export const searchBody = z
  .object({ q: z.string().trim().min(SEARCH_MIN_LENGTH).max(100), ...paging })
  .strict();

const filterFields = {
  line: optional(200),
  pg: optional(100),
  /** Nómina (o su inicio) o palabras del nombre. */
  employee: optional(100),
  operation: optional(500),
  motive: optional(200),
};
export const matrixBody = z.object({ ...filterFields, ...paging }).strict();
export const certificationsBody = z
  .object({
    ...filterFields,
    from: day,
    to: day,
    sort: z.enum(['employee', 'date']).default('date'),
    ...paging,
  })
  .strict();
export type MatrixFilters = Omit<z.output<typeof matrixBody>, 'page' | 'pageSize'>;
export type CertificationFilters = Omit<
  z.output<typeof certificationsBody>,
  'page' | 'pageSize' | 'sort'
>;

export const newCertificationBody = z
  .object({
    employee: employeeNumber,
    code: text(40),
    level: z.number().int().min(1).max(4),
    motive: text(200),
    hours: z.number().min(0).max(10_000),
    /** 'AAAA-MM-DDTHH:MM', hora local de planta. */
    completedAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, 'Fecha y hora inválidas')
      .refine((v) => z.iso.date().safeParse(v.slice(0, 10)).success, 'Fecha y hora inválidas')
      .refine((v) => Number(v.slice(0, 4)) >= FIRST_YEAR, `No puede ser anterior a ${FIRST_YEAR}`)
      // Sin zona: se interpreta como hora local. Un día de margen por diferencias de reloj.
      .refine((v) => Date.parse(v) <= Date.now() + 86_400_000, 'No puede ser una fecha futura'),
  })
  .strict();

export const personBody = z
  .object({
    area: optional(200),
    machine: optional(200),
    shift: optional(100),
    position: optional(200),
    skills: z
      .array(z.object({ code: text(40), level: z.number().int().min(1).max(4) }).strict())
      .max(1000)
      .refine((s) => new Set(s.map((x) => x.code)).size === s.length, 'Hay operaciones repetidas'),
    courses: z.array(z.object({ course: text(500), date: day }).strict()).max(500),
    objectives: z
      .array(z.object({ description: text(1000), due: day, target: optional(500) }).strict())
      .max(100),
  })
  .strict();
export type PersonBody = z.output<typeof personBody>;

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SearchItem {
  id: string;
  name: string;
  area: string;
  lines: number;
  skills: number;
}

export interface Operation {
  code: string;
  name: string;
  line: string;
  zone: string;
  pg: string;
  category: Category;
}

/** Datos del colaborador que guardan historial, con su nombre visible. */
export const PERSON_FIELD_LABEL = {
  name: 'Nombre',
  area: 'Línea',
  machine: 'Máquina',
  position: 'Puesto',
  shift: 'Turno',
  active: 'Estado',
} as const;
export type PersonField = keyof typeof PERSON_FIELD_LABEL;
export interface FieldChange {
  field: PersonField;
  from: string;
  to: string;
}
export interface HistoryItem extends FieldChange {
  source: string;
  username: string;
  changedAt: string;
}

export interface FilterOptions {
  employees: number;
  /** Valores ya guardados en los colaboradores activos, para elegir al editar. */
  saved: { areas: string[]; machines: string[]; positions: string[]; shifts: string[] };
  pgs: string[];
  operations: Operation[];
  /** Líneas y operaciones que solo existen en el historial (ya no están en el catálogo). */
  past: { line: string; name: string }[];
  motives: string[];
}

export interface MatrixResult extends Paged<{
  id: string;
  name: string;
  levels: Record<string, number>;
}> {
  columns: Operation[];
}

export interface CertificationItem {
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

export interface CertificationsResult extends Paged<CertificationItem> {
  /** Suma de horas de todas las páginas. */
  hours: number;
}

/** Cada persona cuenta una vez por línea, con su certificación más reciente en esa línea. */
export interface CertificationsSummary {
  lines: { line: string; l1: number; l2: number; l3: number; l4: number; people: number }[];
  /** Personas distintas: menor que la suma de líneas si alguien se certificó en varias. */
  people: number;
}

export interface PersonRecord extends Omit<PersonBody, 'skills'> {
  id: string;
  name: string;
  active: boolean;
  history: HistoryItem[];
  skills: (Operation & { level: number })[];
  certifications: number;
}

export interface ImportSummary {
  /** Tipo de archivo detectado por su contenido. */
  kind:
    | 'Matriz general'
    | 'Matrices en intranet'
    | 'Historial de certificaciones'
    | 'Headcount'
    | 'Evaluación de operadores'
    | 'Matriz de competencias'
    | 'Plan anual de capacitación';
  /** Headcount y evaluaciones: true = solo vista previa, nada se guardó todavía. */
  pending?: boolean;
  /** Evaluación de operadores: cada renglón evaluado y qué se hace con él. */
  evaluations?: EvaluationRow[];
  /** Headcount: altas, bajas, reingresos y cambios por persona. */
  people?: HeadcountChange[];
  /** Conteos con su etiqueta, en el orden en que se muestran. */
  counts: Record<string, number>;
  errors: number;
  errorRows: { where: string; message: string }[];
}

export interface EvaluationRow {
  where: string;
  employee: string;
  name: string;
  line: string;
  /** Código del catálogo de la app con que se registra. */
  code: string;
  operation: string;
  level: number | null;
  date: string;
  status: 'nueva' | 'ya registrada' | 're-entrenar';
}

export interface HeadcountChange {
  id: string;
  name: string;
  type: 'alta' | 'baja' | 'reingreso' | 'cambio';
  changes: FieldChange[];
}

export const lineBody = z.object({ line: text(200) }).strict();
/** Vista general de una línea: sus operaciones y la gente de la línea con su nivel en cada una. */
export interface LineOverview {
  columns: Operation[];
  people: {
    id: string;
    name: string;
    area: string;
    shift: string;
    position: string;
    machine: string;
    /** false = de otra línea, pero con alguna operación de esta certificada. */
    inLine: boolean;
    levels: Record<string, number>;
  }[];
}

export const AUDIT_ACTIONS = [
  'login',
  'login_failed',
  'change_password',
  'search',
  'view_person',
  'person_update',
  'certification_create',
  'import',
  'import_failed',
  'create_user',
  'user_update',
  'user_reset_password',
  'user_delete',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const auditQuery = z.object({
  action: z.enum(AUDIT_ACTIONS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export interface AuditItem {
  id: number;
  username: string;
  action: AuditAction;
  target: string | null;
  detail: unknown;
  ip: string | null;
  createdAt: string;
}

export const ROLES = ['admin', 'supervisor', 'consulta'] as const;
export type Role = (typeof ROLES)[number];
/** Nombre visible de cada rol. */
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Smart Factory',
  supervisor: 'RH',
  consulta: 'Usuario',
};
/** Smart Factory y RH: matriz, líneas, certificaciones, edición de personas e importación. */
export const STAFF: Role[] = ['admin', 'supervisor'];

/** Alta de usuario desde la pantalla de admin (mismas reglas que `npm run create-user`). */
export const createUserBody = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9._-]{3,60}$/, 'Usuario inválido (3-60: letras, números, . _ -)'),
    password: z.string().min(12, 'La contraseña debe tener al menos 12 caracteres').max(200),
    role: z.enum(ROLES),
  })
  .strict();

/** Smart Factory edita rol y estado; la contraseña se restablece aparte (temporal). */
export const updateUserBody = z.object({ role: z.enum(ROLES), active: z.boolean() }).strict();
export const resetPasswordBody = z
  .object({
    password: z.string().min(12, 'La contraseña debe tener al menos 12 caracteres').max(200),
  })
  .strict();

export interface UserItem {
  id: number;
  username: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}
export interface SessionUser {
  id: number;
  username: string;
  role: Role;
  mustChangePassword: boolean;
}

// ── Matriz de Competencias ──────────────────────────────────────────────────────────────────

/** Libros de la matriz de competencias, en el orden de las pestañas. */
export const COMPETENCE_MATRICES = {
  indirectos: 'Indirectos',
  directos: 'Directos',
  auditores: 'Auditores internos',
  csr: 'CSR y adicional',
} as const;
export type CompetenceMatrix = keyof typeof COMPETENCE_MATRICES;
/** C = completado, P = programado (pendiente). N/A no se guarda. */
export const COMPETENCE_STATUS = { C: 'Completado', P: 'Pendiente' } as const;

export const competenceBody = z
  .object({
    matrix: z.enum(Object.keys(COMPETENCE_MATRICES) as [CompetenceMatrix, ...CompetenceMatrix[]]),
    /** Nómina (o su inicio) o palabras del nombre. */
    employee: optional(100),
    area: optional(200),
    responsible: optional(200),
    type: optional(100),
    course: optional(500),
    client: optional(100),
    status: z.enum(['', 'C', 'P']).default(''),
    ...paging,
  })
  .strict();

export interface CompetenceRow {
  employee: string;
  name: string;
  position: string;
  area: string;
  responsible: string;
  course: string;
  type: string;
  qem: string;
  client: string;
  status: 'C' | 'P';
}

export interface CompetenceResult {
  /** Valores de cada filtro dentro de la matriz elegida. */
  options: Record<'areas' | 'responsibles' | 'types' | 'courses' | 'clients', string[]>;
  completed: number;
  pending: number;
  /** Avance por área, de menor a mayor porcentaje completado (como en Power BI). */
  byArea: { area: string; completed: number; pending: number }[];
  rows: CompetenceRow[];
  total: number;
  page: number;
  pageSize: number;
}

export const planBody = z
  .object({
    course: optional(500),
    classification: optional(100),
    /** 'AAAA' */
    year: z.union([z.literal(''), z.string().regex(/^\d{4}$/)]).default(''),
    /** '01'…'12' */
    month: z.union([z.literal(''), z.string().regex(/^(0[1-9]|1[0-2])$/)]).default(''),
  })
  .strict();

export interface PlanRow {
  id: number;
  course: string;
  classification: string;
  date: string;
  planned: number;
  completed: number | null;
  responsible: string;
  instructor: string;
}

export interface PlanResult {
  options: { courses: string[]; classifications: string[]; years: string[] };
  /** Promedio del % de cumplimiento de los cursos ya registrados; null si no hay ninguno. */
  average: number | null;
  /** 'AAAA-MM' → promedio del % de ese mes. */
  byMonth: { month: string; average: number }[];
  rows: PlanRow[];
}
