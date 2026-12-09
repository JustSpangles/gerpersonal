-- 008: el resumen de la mañana deja de ser solo del Calendario: lo arma el
-- planificador con lo de cada área (eventos, tareas que vencen…). Se guarda
-- acá qué días ya se mandó, con lo que había anotado el Calendario.
CREATE TABLE resumenes_enviados (
  fecha      TEXT PRIMARY KEY,
  enviado_at TEXT NOT NULL
) STRICT;

INSERT INTO resumenes_enviados (fecha, enviado_at) SELECT fecha, enviado_at FROM calendario_resumenes;
DROP TABLE calendario_resumenes;
