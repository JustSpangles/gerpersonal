import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../db/database.ts';
import { createTestDb } from '../../db/testing.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import {
  createObjetivo,
  deleteObjetivo,
  findObjetivo,
  listObjetivos,
  marcarCumplido,
  objetivosQueVencen,
  sumarAObjetivo,
  updateObjetivo,
} from './service.ts';

// Miércoles 09/12/2026 12:00 en Buenos Aires.
const NOW = new Date('2026-12-09T15:00:00Z');
let db: Db;

beforeEach(() => {
  db = createTestDb();
});

const personal = (titulo: string, extra: { limite?: string } = {}) => createObjetivo(db, { tipo: 'personal', titulo, ...extra }, NOW);
const dePlata = (titulo: string, meta: number, extra: { progreso?: number; limite?: string } = {}) =>
  createObjetivo(db, { tipo: 'plata', titulo, meta, ...extra }, NOW);

/** El error por campo que tira una función. */
function errores(fn: () => unknown): Record<string, string> {
  try {
    fn();
  } catch (error) {
    if (error instanceof ValidationError) return error.fields;
    throw error;
  }
  throw new Error('no falló');
}

describe('objetivos', () => {
  it('personales: sin meta ni plata; de plata: con meta y lo juntado en 0', () => {
    expect(personal('correr 10 km', { limite: '2027-03-31' })).toMatchObject({
      code: 'O1',
      tipo: 'personal',
      titulo: 'correr 10 km',
      limite: '2027-03-31',
      meta: null,
      progreso: 0,
      cumplido: null,
    });
    expect(dePlata('vacaciones', 50000000)).toMatchObject({ code: 'O2', tipo: 'plata', meta: 50000000, progreso: 0 });
    expect(dePlata('auto', 900000000, { progreso: 100000000 })).toMatchObject({ code: 'O3', progreso: 100000000 });
  });

  it('valida la meta según el tipo y no gasta un código si falla', () => {
    expect(errores(() => createObjetivo(db, { tipo: 'plata', titulo: 'vacaciones' }, NOW))).toEqual({ meta: 'falta' });
    expect(errores(() => createObjetivo(db, { tipo: 'personal', titulo: 'x', meta: 100 }, NOW))).toEqual({
      meta: 'los objetivos personales no llevan meta',
    });
    expect(errores(() => createObjetivo(db, { tipo: 'otro' as 'plata', titulo: 'x', meta: 100 }, NOW))).toHaveProperty('tipo');
    expect(personal('x').code).toBe('O1');
  });

  it('sumar: al que se dice, o al único de plata en curso; avisa cuando llega a la meta', () => {
    personal('correr 10 km');
    dePlata('vacaciones', 50000000);
    expect(sumarAObjetivo(db, { monto: 15000000 }, NOW)).toMatchObject({ llego: false, objetivo: { code: 'O2', progreso: 15000000 } });
    expect(sumarAObjetivo(db, { monto: 35000000, objetivo: 'o2' }, NOW)).toMatchObject({ llego: true, objetivo: { progreso: 50000000 } });
    // Ya había llegado: no lo vuelve a avisar.
    expect(sumarAObjetivo(db, { monto: 100, objetivo: '2' }, NOW).llego).toBe(false);
  });

  it('sumar: errores claros', () => {
    expect(errores(() => sumarAObjetivo(db, { monto: 100 }, NOW))).toEqual({ objetivo: 'no tenés objetivos de plata en curso' });
    personal('correr 10 km');
    dePlata('vacaciones', 50000000);
    dePlata('auto', 900000000);
    expect(errores(() => sumarAObjetivo(db, { monto: 100 }, NOW))).toEqual({
      objetivo: 'tenés más de uno de plata en curso (O2 vacaciones, O3 auto): decime a cuál',
    });
    expect(errores(() => sumarAObjetivo(db, { monto: 100, objetivo: 'O1' }, NOW))).toEqual({
      objetivo: 'O1 es un objetivo personal: no lleva plata',
    });
    expect(errores(() => sumarAObjetivo(db, { monto: 0, objetivo: 'O2' }, NOW))).toEqual({ monto: 'tiene que ser mayor a 0' });
    expect(() => sumarAObjetivo(db, { monto: 100, objetivo: 'O9' }, NOW)).toThrow(new NotFoundError('No existe el objetivo O9'));
  });

  it('marcar cumplido: con la fecha de hoy; si ya estaba, lo deja como estaba', () => {
    personal('correr 10 km');
    expect(marcarCumplido(db, 'O1', NOW)).toMatchObject({ yaEstaba: false, objetivo: { cumplido: '2026-12-09' } });
    expect(marcarCumplido(db, 'O1', new Date('2026-12-20T15:00:00Z'))).toMatchObject({ yaEstaba: true, objetivo: { cumplido: '2026-12-09' } });
  });

  it('editar: lo juntado se puede cambiar o vaciar (0); de plata a personal se borra la plata; a plata pide la meta', () => {
    dePlata('vacaciones', 50000000, { progreso: 15000000 });
    expect(updateObjetivo(db, 'O1', { progreso: 20000000 }, NOW).progreso).toBe(20000000);
    expect(updateObjetivo(db, 'O1', { progreso: null }, NOW).progreso).toBe(0);
    expect(errores(() => updateObjetivo(db, 'O1', { meta: null }, NOW))).toEqual({ meta: 'falta' });
    expect(updateObjetivo(db, 'O1', { tipo: 'personal' }, NOW)).toMatchObject({ tipo: 'personal', meta: null, progreso: 0 });
    expect(errores(() => updateObjetivo(db, 'O1', { tipo: 'plata' }, NOW))).toEqual({ meta: 'falta' });
    expect(updateObjetivo(db, 'O1', { tipo: 'plata', meta: 100000 }, NOW)).toMatchObject({ tipo: 'plata', meta: 100000, progreso: 0 });
    // Volver a en curso.
    marcarCumplido(db, 'O1', NOW);
    expect(updateObjetivo(db, 'O1', { cumplido: null }, NOW).cumplido).toBeNull();
  });

  it('lista en curso (por fecha límite) y cumplidos (el más reciente primero)', () => {
    personal('sin fecha');
    personal('para marzo', { limite: '2027-03-31' });
    personal('para fin de año', { limite: '2026-12-31' });
    personal('cumplido antes');
    personal('cumplido después');
    marcarCumplido(db, 'O4', new Date('2026-12-01T15:00:00Z'));
    marcarCumplido(db, 'O5', NOW);
    const { enCurso, cumplidos } = listObjetivos(db);
    expect(enCurso.map((o) => o.titulo)).toEqual(['para fin de año', 'para marzo', 'sin fecha']);
    expect(cumplidos.map((o) => o.titulo)).toEqual(['cumplido después', 'cumplido antes']);
  });

  it('los que vencen un día, solo en curso; borrar no reutiliza el código', () => {
    personal('a', { limite: '2026-12-31' });
    personal('b', { limite: '2026-12-31' });
    marcarCumplido(db, 'O2', NOW);
    expect(objetivosQueVencen(db, '2026-12-31').map((o) => o.code)).toEqual(['O1']);
    expect(deleteObjetivo(db, 'O1').code).toBe('O1');
    expect(findObjetivo(db, 'O1')).toBeNull();
    expect(personal('c').code).toBe('O3');
  });
});
