-- Trabajo (gasista, código T): herramientas, procedimientos, clientes e
-- historial de trabajos. Los cuatro comparten el prefijo T y su contador: un
-- código es de una sola tabla. Las fotos y los videos van en `attachments`.
-- Fechas AAAA-MM-DD; marcas de tiempo en UTC ISO 8601.

CREATE TABLE trabajo_herramientas (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  nombre     TEXT NOT NULL CHECK (nombre <> ''),
  estado     TEXT NOT NULL CHECK (estado IN ('tengo', 'falta')),
  -- Para qué tareas sirve.
  usos       TEXT,
  nota       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE trabajo_procedimientos (
  id           INTEGER PRIMARY KEY,
  code         TEXT NOT NULL UNIQUE,
  titulo       TEXT NOT NULL CHECK (titulo <> ''),
  detalles     TEXT,
  -- Un paso por renglón, sin numerar.
  pasos        TEXT,
  -- Nombres separados por comas.
  herramientas TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
) STRICT;

CREATE TABLE trabajo_clientes (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  nombre     TEXT NOT NULL CHECK (nombre <> ''),
  apellido   TEXT,
  direccion  TEXT,
  telefono   TEXT,
  -- Info adicional.
  nota       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- Si se borra un cliente, sus trabajos quedan en el historial, sin cliente.
CREATE TABLE trabajo_historial (
  id          INTEGER PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  fecha       TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  trabajo     TEXT NOT NULL CHECK (trabajo <> ''),
  cliente_id  INTEGER REFERENCES trabajo_clientes (id) ON DELETE SET NULL,
  comentarios TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
) STRICT;

CREATE INDEX trabajo_historial_fecha ON trabajo_historial (fecha);
CREATE INDEX trabajo_historial_cliente ON trabajo_historial (cliente_id, fecha);
