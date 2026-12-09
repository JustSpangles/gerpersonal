import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from './database.ts';
import { SQLITE_HEADER, snapshotDatabase } from './snapshot.ts';

let dir: string;
let db: Db;

beforeEach(() => {
  dir = join(tmpdir(), `ger-test-snapshot-${randomUUID()}`);
  mkdirSync(dir, { recursive: true });
  db = openDatabase(join(dir, 'app.db'));
  db.exec('CREATE TABLE notas (id INTEGER PRIMARY KEY, texto TEXT NOT NULL) STRICT');
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

/** Abre una copia (un Buffer) como base aparte y devuelve las notas que tiene. */
function notasDe(copy: Buffer): string[] {
  const file = join(dir, `copia-${randomUUID()}.db`);
  writeFileSync(file, copy);
  const other = new DatabaseSync(file, { readOnly: true });
  try {
    return (other.prepare('SELECT texto FROM notas ORDER BY id').all() as { texto: string }[]).map((row) => row.texto);
  } finally {
    other.close();
  }
}

describe('copia de la base para el respaldo', () => {
  it('es un archivo de SQLite con todo lo guardado, también lo que está en el WAL', () => {
    db.prepare('INSERT INTO notas (texto) VALUES (?)').run('primera');
    db.prepare('INSERT INTO notas (texto) VALUES (?)').run('segunda');

    const copy = snapshotDatabase(db, join(dir, 'tmp'));

    expect(copy.subarray(0, 16).toString('latin1')).toBe(SQLITE_HEADER);
    expect(notasDe(copy)).toEqual(['primera', 'segunda']);
  });

  it('no deja archivos temporales y la base sigue aceptando escrituras', () => {
    snapshotDatabase(db, join(dir, 'tmp'));
    expect(readdirSync(join(dir, 'tmp'))).toEqual([]);

    db.prepare('INSERT INTO notas (texto) VALUES (?)').run('después');
    expect(notasDe(snapshotDatabase(db, join(dir, 'tmp')))).toEqual(['después']);
  });

  it('otra conexión puede escribir mientras alguien lee (WAL)', () => {
    const reader = new DatabaseSync(join(dir, 'app.db'));
    reader.exec('BEGIN');
    reader.prepare('SELECT count(*) FROM notas').get();
    try {
      db.prepare('INSERT INTO notas (texto) VALUES (?)').run('con un lector abierto');
      expect(notasDe(snapshotDatabase(db, join(dir, 'tmp')))).toEqual(['con un lector abierto']);
    } finally {
      reader.exec('COMMIT');
      reader.close();
    }
  });
});
