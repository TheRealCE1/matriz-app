-- 002: máquina y estado (alta/baja) del colaborador, e historial de sus cambios.
ALTER TABLE employees ADD COLUMN machine TEXT NOT NULL DEFAULT '';
-- active = 0: baja (no viene en el último headcount). Se conserva todo su historial.
ALTER TABLE employees ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1));

-- field: name | area | machine | position | shift | active. source: 'app', 'headcount' o 'matriz'.
CREATE TABLE employee_history (
  id          INTEGER PRIMARY KEY,
  employee    TEXT    NOT NULL REFERENCES employees(id),
  field       TEXT    NOT NULL,
  old_value   TEXT    NOT NULL,
  new_value   TEXT    NOT NULL,
  source      TEXT    NOT NULL,
  username    TEXT    NOT NULL,
  changed_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_employee_history ON employee_history (employee, changed_at DESC);
