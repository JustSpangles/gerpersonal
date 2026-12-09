-- Tareas (código A): cosas para hacer, con o sin fecha límite.
-- Pendiente mientras `hecha` sea NULL; si no, el día en que se hizo.
-- Fechas AAAA-MM-DD; marcas de tiempo en UTC ISO 8601.
CREATE TABLE tareas (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  titulo     TEXT NOT NULL CHECK (titulo <> ''),
  nota       TEXT,
  limite     TEXT CHECK (limite IS NULL OR limite GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  hecha      TEXT CHECK (hecha IS NULL OR hecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX tareas_hecha_limite ON tareas (hecha, limite);
