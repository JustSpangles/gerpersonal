import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../db/database.ts';
import { createTestDb } from '../../db/testing.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import { createTarea, deleteTarea, findTarea, listTareas, marcarHecha, normalizeCode, tareasQueVencen, updateTarea } from './service.ts';

// Miércoles 09/12/2026 12:00 en Buenos Aires.
const NOW = new Date('2026-12-09T15:00:00Z');
let db: Db;

beforeEach(() => {
  db = createTestDb();
});

const tarea = (titulo: string, extra: { limite?: string; nota?: string } = {}) => createTarea(db, { titulo, ...extra }, NOW);

describe('tareas', () => {
  it('crea con código, pendiente, con o sin fecha límite', () => {
    expect(tarea('comprar cables', { limite: '2026-12-20', nota: 'de 2,5 mm' })).toMatchObject({
      code: 'A1',
      titulo: 'comprar cables',
      nota: 'de 2,5 mm',
      limite: '2026-12-20',
      hecha: null,
    });
    expect(tarea('ordenar el taller')).toMatchObject({ code: 'A2', limite: null, nota: null, hecha: null });
  });

  it('valida y no gasta un código si falla', () => {
    expect(() => createTarea(db, { titulo: '' }, NOW)).toThrow(ValidationError);
    expect(() => createTarea(db, { titulo: 'x', limite: '2026-02-31' }, NOW)).toThrow(ValidationError);
    expect(() => createTarea(db, { titulo: 'x', color: 'rojo' } as never, NOW)).toThrow(ValidationError);
    expect(tarea('x').code).toBe('A1');
  });

  it('busca por código (también el número solo) y no confunde con otras áreas', () => {
    tarea('comprar cables');
    expect(findTarea(db, 'a1')?.code).toBe('A1');
    expect(findTarea(db, '1')?.code).toBe('A1');
    expect(findTarea(db, 'F1')).toBeNull();
    expect(findTarea(db, 'A9')).toBeNull();
    expect(normalizeCode(' 0 ')).toBeNull();
  });

  it('lista pendientes (vencidas arriba, por fecha, sin fecha al final) y hechas aparte, la más reciente primero', () => {
    tarea('sin fecha 1');
    tarea('para el 20', { limite: '2026-12-20' });
    tarea('vencida', { limite: '2026-12-01' });
    tarea('sin fecha 2');
    tarea('hecha antes');
    tarea('hecha después');
    marcarHecha(db, 'A5', new Date('2026-12-05T15:00:00Z'));
    marcarHecha(db, 'A6', NOW);
    const { pendientes, hechas } = listTareas(db);
    expect(pendientes.map((t) => t.titulo)).toEqual(['vencida', 'para el 20', 'sin fecha 1', 'sin fecha 2']);
    expect(hechas.map((t) => [t.titulo, t.hecha])).toEqual([
      ['hecha después', '2026-12-09'],
      ['hecha antes', '2026-12-05'],
    ]);
  });

  it('marcar hecha: con la fecha de hoy; si ya estaba, la deja como estaba', () => {
    tarea('comprar cables');
    expect(marcarHecha(db, 'A1', NOW)).toMatchObject({ yaEstaba: false, tarea: { hecha: '2026-12-09' } });
    expect(marcarHecha(db, 'A1', new Date('2026-12-15T15:00:00Z'))).toMatchObject({ yaEstaba: true, tarea: { hecha: '2026-12-09' } });
    expect(() => marcarHecha(db, 'A7', NOW)).toThrow(new NotFoundError('No existe la tarea A7'));
  });

  it('editar: cambia lo que viene, vacía lo opcional y vuelve a pendiente', () => {
    tarea('comprar cables', { limite: '2026-12-20', nota: 'de 2,5 mm' });
    marcarHecha(db, 'A1', NOW);
    expect(updateTarea(db, 'A1', { titulo: 'comprar cables y fichas', nota: null, hecha: null }, NOW)).toMatchObject({
      titulo: 'comprar cables y fichas',
      nota: null,
      limite: '2026-12-20',
      hecha: null,
    });
    expect(() => updateTarea(db, 'A1', { titulo: null as never }, NOW)).toThrow(ValidationError);
  });

  it('las que vencen un día, solo pendientes (para el resumen de la mañana)', () => {
    tarea('pagar el gas', { limite: '2026-12-10' });
    tarea('llamar al plomero', { limite: '2026-12-10' });
    tarea('otra', { limite: '2026-12-11' });
    marcarHecha(db, 'A2', NOW);
    expect(tareasQueVencen(db, '2026-12-10').map((t) => t.code)).toEqual(['A1']);
  });

  it('borra y el código no se reutiliza', () => {
    tarea('x');
    expect(deleteTarea(db, 'A1').code).toBe('A1');
    expect(findTarea(db, 'A1')).toBeNull();
    expect(tarea('y').code).toBe('A2');
    expect(() => deleteTarea(db, 'A1')).toThrow(NotFoundError);
  });
});
