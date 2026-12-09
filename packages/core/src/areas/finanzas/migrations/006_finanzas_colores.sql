-- Finanzas: el color que Ger le elige a cada concepto, para los gráficos.
-- La clave es el concepto sin mayúsculas ni tildes; sin fila, el color es el automático.
CREATE TABLE finanzas_colores (
  clave TEXT PRIMARY KEY CHECK (clave <> ''),
  color TEXT NOT NULL CHECK (color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]')
) STRICT;
