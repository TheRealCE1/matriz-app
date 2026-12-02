-- 001: esquema inicial de la Matriz de Habilidades.
-- Marcas de tiempo del sistema en ISO-8601 UTC (como Date.toISOString) para compararlas como texto.

-- ── Usuarios de la app (mismo esquema de autenticación que portalRH) ──────────────────────────
CREATE TABLE users (
  id                    INTEGER PRIMARY KEY,
  username              TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash         TEXT    NOT NULL,
  role                  TEXT    NOT NULL CHECK (role IN ('admin', 'supervisor', 'consulta')),
  must_change_password  INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  failed_attempts       INTEGER NOT NULL DEFAULT 0,
  locked_until          TEXT,
  active                INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  last_login_at         TEXT,
  created_at            TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at            TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Solo se guarda el SHA-256 del token. last_seen_at permite expirar por inactividad.
CREATE TABLE sessions (
  token_hash    TEXT    PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at    TEXT    NOT NULL,
  last_seen_at  TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_sessions_user ON sessions (user_id);

-- ── Bitácora de auditoría: solo puede crecer ────────────────────────────────────────────────
-- Sin llave foránea a users (un ON DELETE la modificaría). username se copia para conservarlo.
-- target: nómina, folio de certificación o nombre de archivo; nunca nombres de personas.
CREATE TABLE audit_log (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER,
  username     TEXT    NOT NULL,
  action       TEXT    NOT NULL,
  target       TEXT,
  detail_json  TEXT    CHECK (detail_json IS NULL OR json_valid(detail_json)),
  ip           TEXT,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_audit_created ON audit_log (created_at DESC);

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log es de solo inserción');
END;

CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log es de solo inserción');
END;

-- ── Catálogo y matriz ───────────────────────────────────────────────────────────────────────
-- position: orden de la columna en el Excel. zone y pg pueden faltar ('').
-- source: libro que la define; si está en ambos manda la matriz general.
-- category: criticidad de la operación (A crítica, B media, C básica).
CREATE TABLE operations (
  code      TEXT    PRIMARY KEY,
  name      TEXT    NOT NULL,
  line      TEXT    NOT NULL,
  zone      TEXT    NOT NULL DEFAULT '',
  pg        TEXT    NOT NULL DEFAULT '',
  category  TEXT    NOT NULL DEFAULT 'B' CHECK (category IN ('A', 'B', 'C')),
  position  INTEGER NOT NULL,
  source    TEXT    NOT NULL CHECK (source IN ('matriz', 'intranet'))
) WITHOUT ROWID;
CREATE INDEX idx_operations_line ON operations (line, name);

CREATE TABLE employees (
  id           TEXT PRIMARY KEY CHECK (id <> '' AND id NOT GLOB '*[^0-9]*'),
  name         TEXT NOT NULL,
  name_norm    TEXT NOT NULL,
  area         TEXT NOT NULL DEFAULT '',
  shift        TEXT NOT NULL DEFAULT '',
  position     TEXT NOT NULL DEFAULT ''
) WITHOUT ROWID;

-- level 1-4 = 25/50/75/100 %. level 0 = quitada en la app (evita que la reimportación la regrese).
-- source: archivo que la cargó ('matriz' o 'intranet') o 'app'. Una importación solo reemplaza las
-- filas de su propio archivo; lo capturado en la app siempre se conserva.
CREATE TABLE skills (
  employee  TEXT    NOT NULL REFERENCES employees(id),
  code      TEXT    NOT NULL REFERENCES operations(code),
  level     INTEGER NOT NULL CHECK (level BETWEEN 0 AND 4),
  source    TEXT    NOT NULL CHECK (source IN ('matriz', 'intranet', 'app')),
  PRIMARY KEY (employee, code)
) WITHOUT ROWID;
CREATE INDEX idx_skills_code ON skills (code);

CREATE TABLE courses (
  id        INTEGER PRIMARY KEY,
  employee  TEXT NOT NULL REFERENCES employees(id),
  course    TEXT NOT NULL,
  date      TEXT NOT NULL DEFAULT '',
  UNIQUE (employee, course, date)
);

CREATE TABLE objectives (
  id           INTEGER PRIMARY KEY,
  employee     TEXT NOT NULL REFERENCES employees(id),
  description  TEXT NOT NULL,
  due          TEXT NOT NULL DEFAULT '',
  target       TEXT NOT NULL DEFAULT '',
  UNIQUE (employee, description, due, target)
);

-- ── Historial de certificaciones ────────────────────────────────────────────────────────────
-- id: folio. Los importados conservan el suyo (< 1 000 000); los de la app empiezan en 1 000 000
-- para que una carga posterior del historial nunca choque con ellos.
-- line y operation son texto (no llave foránea): el historial incluye líneas ya retiradas.
-- completed_at: hora local de planta 'AAAA-MM-DDTHH:MM:SS'.
CREATE TABLE certifications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  employee      TEXT    NOT NULL REFERENCES employees(id),
  line          TEXT    NOT NULL,
  operation     TEXT    NOT NULL DEFAULT '',
  level         INTEGER NOT NULL CHECK (level BETWEEN 1 AND 4),
  motive        TEXT    NOT NULL DEFAULT '',
  hours         REAL    CHECK (hours IS NULL OR hours >= 0),
  completed_at  TEXT    NOT NULL
);
CREATE INDEX idx_certifications_date ON certifications (completed_at DESC);
CREATE INDEX idx_certifications_person ON certifications (employee, line, completed_at DESC);
INSERT INTO sqlite_sequence (name, seq) VALUES ('certifications', 999999);
