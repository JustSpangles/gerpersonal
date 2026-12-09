-- Calendario: eventos y responsabilidades (código E), con aviso opcional por
-- WhatsApp: 'no', '3' (3 días antes) o '7' (7 y 3 días antes).
-- Fechas AAAA-MM-DD, horas HH:MM (NULL = todo el día); marcas de tiempo en UTC ISO 8601.
CREATE TABLE calendario_eventos (
  id             INTEGER PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  fecha          TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  hora           TEXT CHECK (hora IS NULL OR hora GLOB '[0-2][0-9]:[0-5][0-9]'),
  titulo         TEXT NOT NULL CHECK (titulo <> ''),
  mensaje        TEXT,
  aviso          TEXT NOT NULL DEFAULT 'no' CHECK (aviso IN ('no', '3', '7')),
  -- Si es el pago de una cuota (lo agenda Finanzas): de qué plan y cuál.
  cuota_tipo     TEXT CHECK (cuota_tipo IS NULL OR cuota_tipo IN ('egreso', 'ingreso')),
  cuota_concepto TEXT,
  cuota_numero   INTEGER CHECK (cuota_numero IS NULL OR cuota_numero >= 1),
  cuota_total    INTEGER,
  cuota_monto    INTEGER,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
) STRICT;

CREATE INDEX calendario_eventos_fecha ON calendario_eventos (fecha);
-- Una cuota se agenda una sola vez.
CREATE UNIQUE INDEX calendario_eventos_cuota ON calendario_eventos (cuota_tipo, cuota_concepto, cuota_numero)
  WHERE cuota_numero IS NOT NULL;

-- Avisos ya mandados (para no repetirlos): de qué evento y cuántos días antes.
CREATE TABLE calendario_avisos_enviados (
  evento_id  INTEGER NOT NULL REFERENCES calendario_eventos (id) ON DELETE CASCADE,
  dias       INTEGER NOT NULL,
  enviado_at TEXT NOT NULL,
  PRIMARY KEY (evento_id, dias)
) STRICT;

-- El resumen de la mañana ya mandado, por día.
CREATE TABLE calendario_resumenes (
  fecha      TEXT PRIMARY KEY,
  enviado_at TEXT NOT NULL
) STRICT;
