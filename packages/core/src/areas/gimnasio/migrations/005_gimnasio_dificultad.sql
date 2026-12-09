-- Gimnasio: cómo se sintió cada ejercicio, del 1 al 10 (10 = lo más difícil). Opcional.
ALTER TABLE gimnasio_ejercicios ADD COLUMN dificultad INTEGER CHECK (dificultad IS NULL OR dificultad BETWEEN 1 AND 10);
