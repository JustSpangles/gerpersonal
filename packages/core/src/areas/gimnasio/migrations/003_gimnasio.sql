-- Gimnasio: ejercicios (con una fila por serie), peso corporal y fotos de progreso.
-- Los tres registros comparten el prefijo G (un solo contador en `counters`).
-- Pesos en kg (REAL); fechas AAAA-MM-DD; marcas de tiempo en UTC ISO 8601.

CREATE TABLE gimnasio_ejercicios (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  ejercicio  TEXT NOT NULL CHECK (ejercicio <> ''),
  fecha      TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  nota       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX gimnasio_ejercicios_fecha ON gimnasio_ejercicios (fecha);
CREATE INDEX gimnasio_ejercicios_ejercicio ON gimnasio_ejercicios (ejercicio);

-- Cada serie de un ejercicio, en orden. Peso NULL = con el peso del cuerpo.
CREATE TABLE gimnasio_series (
  ejercicio_id INTEGER NOT NULL REFERENCES gimnasio_ejercicios (id) ON DELETE CASCADE,
  numero       INTEGER NOT NULL CHECK (numero >= 1),
  repeticiones INTEGER NOT NULL CHECK (repeticiones >= 1),
  peso         REAL CHECK (peso IS NULL OR peso > 0),
  PRIMARY KEY (ejercicio_id, numero)
) STRICT;

CREATE TABLE gimnasio_pesos (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  peso       REAL NOT NULL CHECK (peso > 0),
  fecha      TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  nota       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX gimnasio_pesos_fecha ON gimnasio_pesos (fecha);

-- La foto en sí va en `attachments`, ligada por el código.
CREATE TABLE gimnasio_progreso (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  pose       TEXT NOT NULL CHECK (pose IN ('frente', 'perfil', 'espalda')),
  fecha      TEXT NOT NULL CHECK (fecha GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  nota       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX gimnasio_progreso_fecha ON gimnasio_progreso (fecha);
