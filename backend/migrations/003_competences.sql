-- 003: Matriz de Competencias (antes en Power BI de RH) y plan anual de capacitación.

-- Una fila por persona × curso, como la tabla "despivotada" de Power BI. N/A no se guarda.
-- matrix: libro de origen. Reimportar un libro reemplaza todas sus filas.
-- employee es texto libre (no llave foránea): incluye indirectos que no están en employees.
CREATE TABLE competences (
  matrix       TEXT NOT NULL CHECK (matrix IN ('indirectos', 'directos', 'auditores', 'csr')),
  employee     TEXT NOT NULL,
  name         TEXT NOT NULL,
  -- Nombre para buscar (normalizeText): sin acentos y con la Ñ como N.
  name_norm    TEXT NOT NULL DEFAULT '',
  position     TEXT NOT NULL DEFAULT '',
  area         TEXT NOT NULL DEFAULT '',
  responsible  TEXT NOT NULL DEFAULT '',
  course       TEXT NOT NULL,
  -- Básicos / Específicos (CSR: General o Customer).
  type         TEXT NOT NULL DEFAULT '',
  -- ZF QEM – 5P (People, Prevent, Perform…). CSR: vacío.
  qem          TEXT NOT NULL DEFAULT '',
  -- Solo CSR: cliente del curso (VW, BMW, GM…).
  client       TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL CHECK (status IN ('C', 'P')),
  PRIMARY KEY (matrix, employee, course)
) WITHOUT ROWID;
CREATE INDEX idx_competences_area ON competences (matrix, area);

-- Plan anual: una fila por curso y fecha. completed NULL = todavía sin registro de asistencia.
CREATE TABLE training_plan (
  id              INTEGER PRIMARY KEY,
  course          TEXT    NOT NULL,
  classification  TEXT    NOT NULL DEFAULT '',
  date            TEXT    NOT NULL,
  planned         INTEGER NOT NULL DEFAULT 0,
  completed       INTEGER,
  responsible     TEXT    NOT NULL DEFAULT '',
  instructor      TEXT    NOT NULL DEFAULT ''
);
