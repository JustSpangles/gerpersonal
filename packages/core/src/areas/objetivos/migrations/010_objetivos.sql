-- Objetivos (código O): personales o de plata. Los de plata llevan la meta y
-- lo juntado hasta ahora (en centavos). En curso mientras `cumplido` sea NULL;
-- si no, el día en que se cumplió.
-- Fechas AAAA-MM-DD; marcas de tiempo en UTC ISO 8601.
CREATE TABLE objetivos (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  tipo       TEXT NOT NULL CHECK (tipo IN ('personal', 'plata')),
  titulo     TEXT NOT NULL CHECK (titulo <> ''),
  nota       TEXT,
  limite     TEXT CHECK (limite IS NULL OR limite GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  meta       INTEGER CHECK (meta IS NULL OR meta > 0),
  progreso   INTEGER NOT NULL DEFAULT 0 CHECK (progreso >= 0),
  cumplido   TEXT CHECK (cumplido IS NULL OR cumplido GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  -- Los de plata tienen meta; los personales, ni meta ni progreso.
  CHECK ((tipo = 'plata' AND meta IS NOT NULL) OR (tipo = 'personal' AND meta IS NULL AND progreso = 0))
) STRICT;

CREATE INDEX objetivos_cumplido_limite ON objetivos (cumplido, limite);
