import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './database.ts';

/**
 * Copia consistente de la base, para el respaldo diario.
 *
 * Usa `VACUUM INTO`: SQLite arma la copia desde una foto fija de la base
 * (incluye lo que todavía está en el WAL) y no frena las escrituras de otras
 * conexiones. La copia sale compacta y lista para abrir: es un `app.db` común.
 * Se arma en `tmpDir` y se devuelve en memoria (la base pesa pocos MB); el
 * archivo temporal se borra siempre.
 */
export function snapshotDatabase(db: Db, tmpDir: string): Buffer {
  mkdirSync(tmpDir, { recursive: true });
  const file = join(tmpDir, `respaldo-${randomUUID()}.db`);
  try {
    db.prepare('VACUUM INTO ?').run(file);
    return readFileSync(file);
  } finally {
    rmSync(file, { force: true });
  }
}

/** Los primeros bytes de todo archivo de SQLite. */
export const SQLITE_HEADER = 'SQLite format 3\0';
