import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../db/database.ts';
import { createTestDb } from '../../db/testing.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import {
  createEjercicio,
  createPeso,
  createProgreso,
  deletePeso,
  deleteEjercicio,
  deleteProgreso,
  findEjercicio,
  findPeso,
  findProgreso,
  getEjercicio,
  getEvolucion,
  getPeso,
  getProgreso,
  getRecords,
  getResumenPeso,
  listEjercicios,
  listNombresEjercicios,
  listPesos,
  listProgreso,
  updateEjercicio,
  updatePeso,
  updateProgreso,
} from './service.ts';

// 01/12/2026 12:00 en Buenos Aires.
const NOW = new Date('2026-12-01T15:00:00Z');
const LATER = new Date('2026-12-01T16:00:00Z');
let db: Db;

beforeEach(() => {
  db = createTestDb();
});

const hice = (ejercicio: string, series: string, peso: string | null, fecha: string) =>
  createEjercicio(db, { ejercicio, series, peso, fecha }, NOW);

/** El error de validación que tira `fn` (falla si no tira uno). */
function validationError(fn: () => unknown): ValidationError {
  try {
    fn();
  } catch (error) {
    if (error instanceof ValidationError) return error;
    throw error;
  }
  throw new Error('no tiró ValidationError');
}

const serie = (repeticiones: number, peso: number | null) => ({ repeticiones, peso });

describe('ejercicios', () => {
  it('crea con código, una fila por serie y la fecha de hoy', () => {
    const { ejercicio, nuevoRecord } = createEjercicio(db, { ejercicio: 'press banca', series: '10/10/10', peso: '60' }, NOW);
    expect(ejercicio).toEqual({
      code: 'G1',
      ejercicio: 'press banca',
      series: '10/10/10',
      peso: '60',
      detalle: [serie(10, 60), serie(10, 60), serie(10, 60)],
      dificultad: null,
      fecha: '2026-12-01',
      nota: null,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    // La primera vez que se anota un ejercicio no es un récord.
    expect(nuevoRecord).toBeNull();
    expect(getEjercicio(db, 'g1')).toEqual(ejercicio);
  });

  it('un peso por serie; si son todos iguales, queda uno solo', () => {
    expect(hice('press banca', '10/8/6', '50/55/57.5', '2026-11-20').ejercicio).toMatchObject({
      peso: '50/55/57.5',
      detalle: [serie(10, 50), serie(8, 55), serie(6, 57.5)],
    });
    expect(hice('remo', '10/10', '40/40', '2026-11-20').ejercicio.peso).toBe('40');
  });

  it('sin peso es con el cuerpo', () => {
    expect(hice('dominadas', '8/8/8', null, '2026-11-20').ejercicio).toMatchObject({
      peso: null,
      detalle: [serie(8, null), serie(8, null), serie(8, null)],
    });
  });

  it('el peso tiene que ser uno para todas las series o uno por serie', () => {
    const error = validationError(() => hice('press banca', '10/8/6', '50/55', '2026-11-20'));
    expect(error.fields).toEqual({ peso: 'tiene que ser uno para todas las series o uno por serie (3)' });
    // Un error no gasta un código.
    expect(hice('press banca', '10', '50', '2026-11-20').ejercicio.code).toBe('G1');
  });

  it('valida los campos igual que la API (series en texto canónico)', () => {
    expect(validationError(() => createEjercicio(db, { ejercicio: '', series: '3x10' } as never, NOW)).fields).toEqual({
      ejercicio: 'no puede estar vacío',
      series: 'tiene que ser una lista de números separados por /',
    });
  });

  it('editar series y peso juntos reemplaza las series', () => {
    hice('press banca', '10/10/10', '60', '2026-11-20');
    const edited = updateEjercicio(db, 'G1', { series: '12/10', peso: '50/55' }, LATER);
    expect(edited).toMatchObject({ series: '12/10', peso: '50/55', detalle: [serie(12, 50), serie(10, 55)], updatedAt: LATER.toISOString() });
    expect(getEjercicio(db, 'G1')).toEqual(edited);
  });

  it('editar las series sin el peso se fija en el peso que ya tiene', () => {
    hice('press banca', '10/8/6', '50/55/60', '2026-11-20');
    const error = validationError(() => updateEjercicio(db, 'G1', { series: '10/10/10/10' }, LATER));
    expect(error.fields).toEqual({ peso: 'tiene que ser uno para todas las series o uno por serie (4)' });
    expect(getEjercicio(db, 'G1')).toMatchObject({ series: '10/8/6', peso: '50/55/60' });

    // Con un solo peso, cambiar la cantidad de series sí se puede.
    hice('remo', '10/10/10', '40', '2026-11-20');
    expect(updateEjercicio(db, 'G2', { series: '12/12/12/12' }, LATER)).toMatchObject({
      series: '12/12/12/12',
      peso: '40',
      detalle: [serie(12, 40), serie(12, 40), serie(12, 40), serie(12, 40)],
    });
  });

  it('editar el peso o sacarlo', () => {
    hice('press banca', '10/10', '60', '2026-11-20');
    expect(updateEjercicio(db, 'G1', { peso: '62.5' }, LATER).detalle).toEqual([serie(10, 62.5), serie(10, 62.5)]);
    expect(updateEjercicio(db, 'G1', { peso: null }, LATER)).toMatchObject({ peso: null, detalle: [serie(10, null), serie(10, null)] });
  });

  it('editar otros campos no toca las series', () => {
    hice('press banca', '10/8', '50/55', '2026-11-20');
    expect(updateEjercicio(db, 'G1', { nota: 'me costó', ejercicio: 'Press inclinado' }, LATER)).toMatchObject({
      ejercicio: 'Press inclinado',
      nota: 'me costó',
      detalle: [serie(10, 50), serie(8, 55)],
    });
  });

  it('el nombre se unifica sin importar mayúsculas ni tildes', () => {
    hice('Press banca', '10', '50', '2026-11-20');
    expect(hice('PRESS BANCA', '10', '50', '2026-11-21').ejercicio.ejercicio).toBe('Press banca');
    hice('Sentadilla búlgara', '10', '20', '2026-11-21');
    expect(hice('sentadilla bulgara', '10', '20', '2026-11-22').ejercicio.ejercicio).toBe('Sentadilla búlgara');
  });

  it('borrar devuelve el ejercicio y borra sus series; el código no se reusa', () => {
    hice('press banca', '10/10/10', '60', '2026-11-20');
    expect(deleteEjercicio(db, 'g1').code).toBe('G1');
    expect(findEjercicio(db, 'G1')).toBeNull();
    expect(db.prepare('SELECT COUNT(*) AS n FROM gimnasio_series').get()).toEqual({ n: 0 });
    expect(hice('press banca', '10', '60', '2026-11-20').ejercicio.code).toBe('G2');
  });

  it('códigos de otra área o que no existen', () => {
    expect(findEjercicio(db, 'F1')).toBeNull();
    expect(findEjercicio(db, 'hola')).toBeNull();
    expect(() => getEjercicio(db, 'g9')).toThrow(new NotFoundError('No existe el ejercicio G9'));
    expect(() => updateEjercicio(db, 'G9', { nota: 'x' })).toThrow(NotFoundError);
    expect(() => deleteEjercicio(db, 'G9')).toThrow(NotFoundError);
  });

  it('listar: del más nuevo al más viejo, con filtros por fecha y por nombre', () => {
    hice('press banca', '10', '50', '2026-11-20');
    hice('sentadilla', '10', '80', '2026-11-25');
    hice('Press Banca', '8', '55', '2026-11-28');
    expect(listEjercicios(db).map((e) => e.code)).toEqual(['G3', 'G2', 'G1']);
    expect(listEjercicios(db, { desde: '2026-11-21', hasta: '2026-11-27' }).map((e) => e.code)).toEqual(['G2']);
    expect(listEjercicios(db, { ejercicio: 'PRÉSS banca' }).map((e) => e.code)).toEqual(['G3', 'G1']);
    expect(listEjercicios(db, { ejercicio: 'remo' })).toEqual([]);
    expect(listEjercicios(db, { limit: 1 }).map((e) => e.code)).toEqual(['G3']);
    expect(() => listEjercicios(db, { desde: 'ayer' })).toThrow(ValidationError);
  });

  it('nombres: del más usado al menos', () => {
    hice('sentadilla', '10', '80', '2026-11-20');
    hice('press banca', '10', '50', '2026-11-20');
    hice('Press Banca', '10', '50', '2026-11-21');
    expect(listNombresEjercicios(db)).toEqual(['press banca', 'sentadilla']);
  });
});

describe('récords', () => {
  it('avisa cuando un ejercicio supera el récord que había', () => {
    hice('press banca', '10/8/6', '50/55/57.5', '2026-11-20');
    const { nuevoRecord } = hice('Press Banca', '8/6', '60/60', '2026-11-27');
    expect(nuevoRecord).toEqual({
      actual: { ejercicio: 'press banca', code: 'G2', fecha: '2026-11-27', repeticiones: 8, peso: 60 },
      anterior: { ejercicio: 'press banca', code: 'G1', fecha: '2026-11-20', repeticiones: 6, peso: 57.5 },
    });
  });

  it('igualarlo no cuenta', () => {
    hice('press banca', '8', '60', '2026-11-20');
    expect(hice('press banca', '8/6', '60/50', '2026-11-27').nuevoRecord).toBeNull();
  });

  it('gana el peso; si empatan, más repeticiones; si siguen, la primera vez', () => {
    hice('sentadilla', '5', '100', '2026-11-10');
    expect(hice('sentadilla', '8', '100', '2026-11-12').nuevoRecord?.actual).toMatchObject({ code: 'G2', repeticiones: 8 });
    expect(hice('sentadilla', '8', '100', '2026-11-05').nuevoRecord).toBeNull();
    expect(getRecords(db)).toEqual([{ ejercicio: 'sentadilla', code: 'G3', fecha: '2026-11-05', repeticiones: 8, peso: 100 }]);

    expect(hice('sentadilla', '1', '110', '2026-11-20').nuevoRecord?.actual).toMatchObject({ peso: 110, repeticiones: 1 });
  });

  it('sin peso, gana el de más repeticiones; con lastre gana el peso', () => {
    hice('dominadas', '8/8/8', null, '2026-11-20');
    expect(hice('dominadas', '12/10', null, '2026-11-22').nuevoRecord).toMatchObject({
      actual: { repeticiones: 12, peso: null },
      anterior: { repeticiones: 8, peso: null },
    });
    expect(hice('dominadas', '5', '10', '2026-11-25').nuevoRecord?.actual).toMatchObject({ repeticiones: 5, peso: 10 });
  });

  it('uno por ejercicio, ordenados por nombre', () => {
    hice('sentadilla', '5', '100', '2026-11-10');
    hice('Press banca', '10', '50', '2026-11-10');
    hice('dominadas', '8', null, '2026-11-10');
    expect(getRecords(db).map((r) => r.ejercicio)).toEqual(['dominadas', 'Press banca', 'sentadilla']);
  });
});

describe('evolución', () => {
  it('un día por fecha: peso máximo, repeticiones de esa serie, series, total y volumen', () => {
    hice('press banca', '10/8/6', '50/55/57.5', '2026-11-20');
    hice('press banca', '8/6', '60/60', '2026-11-27');
    hice('press banca', '10/10/10', '40', '2026-11-27');
    hice('sentadilla', '5', '100', '2026-11-27');
    expect(getEvolucion(db, 'PRESS banca')).toEqual({
      ejercicio: 'press banca',
      dias: [
        { fecha: '2026-11-20', pesoMax: 57.5, repeticiones: 6, series: 3, totalRepeticiones: 24, volumen: 1285 },
        { fecha: '2026-11-27', pesoMax: 60, repeticiones: 8, series: 5, totalRepeticiones: 44, volumen: 2040 },
      ],
    });
  });

  it('sin peso: las más repeticiones y volumen 0', () => {
    hice('dominadas', '8/6', null, '2026-11-20');
    expect(getEvolucion(db, 'dominadas').dias).toEqual([
      { fecha: '2026-11-20', pesoMax: null, repeticiones: 8, series: 2, totalRepeticiones: 14, volumen: 0 },
    ]);
  });

  it('un ejercicio que no existe da vacío; sin nombre, error', () => {
    expect(getEvolucion(db, 'remo')).toEqual({ ejercicio: 'remo', dias: [] });
    expect(validationError(() => getEvolucion(db, '  ')).fields).toEqual({ ejercicio: 'falta' });
    expect(validationError(() => getEvolucion(db, undefined)).fields).toEqual({ ejercicio: 'falta' });
  });

  it('un solo nombre: si llegan varios (parámetro repetido en la URL), es un error y no se rompe', () => {
    expect(validationError(() => getEvolucion(db, ['press banca', 'remo'])).fields).toEqual({ ejercicio: 'tiene que ser un solo nombre' });
  });
});

describe('peso corporal', () => {
  it('crear, buscar, editar y borrar', () => {
    const peso = createPeso(db, { peso: 80.5 }, NOW);
    expect(peso).toEqual({
      code: 'G1',
      peso: 80.5,
      fecha: '2026-12-01',
      nota: null,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(getPeso(db, 'g1')).toEqual(peso);
    expect(updatePeso(db, 'G1', { peso: 80, nota: 'en ayunas' }, LATER)).toMatchObject({ peso: 80, nota: 'en ayunas', updatedAt: LATER.toISOString() });
    expect(deletePeso(db, 'G1').code).toBe('G1');
    expect(findPeso(db, 'G1')).toBeNull();
    expect(() => getPeso(db, 'G1')).toThrow(new NotFoundError('No existe el peso G1'));
  });

  it('valida el peso (un error de tipeo como 805 no entra)', () => {
    expect(validationError(() => createPeso(db, { peso: 805 }, NOW)).fields).toEqual({ peso: 'tiene que ser 400 o menos' });
    expect(validationError(() => updatePeso(db, 'G1', { peso: 0 }, NOW)).fields).toEqual({ peso: 'tiene que ser 20 o más' });
  });

  it('listar: del más nuevo al más viejo, con filtro por fechas', () => {
    createPeso(db, { peso: 82, fecha: '2026-11-01' }, NOW);
    createPeso(db, { peso: 81, fecha: '2026-11-15' }, NOW);
    createPeso(db, { peso: 80.5, fecha: '2026-11-30' }, NOW);
    expect(listPesos(db).map((p) => p.peso)).toEqual([80.5, 81, 82]);
    expect(listPesos(db, { desde: '2026-11-10', hasta: '2026-11-20' }).map((p) => p.code)).toEqual(['G2']);
  });

  it('resumen: el primero y el último de todos, aunque la lista tenga límite', () => {
    expect(getResumenPeso(db)).toEqual({ primero: null, ultimo: null, cantidad: 0 });
    createPeso(db, { peso: 82, fecha: '2026-11-01' }, NOW);
    createPeso(db, { peso: 80.5, fecha: '2026-11-30' }, NOW);
    createPeso(db, { peso: 81, fecha: '2026-11-15' }, NOW);
    createPeso(db, { peso: 80, fecha: '2026-11-30' }, NOW);
    expect(listPesos(db, { limit: 2 }).map((p) => p.code)).toEqual(['G4', 'G2']);
    expect(getResumenPeso(db)).toMatchObject({ primero: { code: 'G1', peso: 82 }, ultimo: { code: 'G4', peso: 80 }, cantidad: 4 });
  });
});

describe('fotos de progreso', () => {
  /** Una foto ligada al registro (el archivo no hace falta: el servicio solo lee `attachments`). */
  const foto = (code: string) =>
    db
      .prepare(`INSERT INTO attachments (record_code, file_path, mime, created_at) VALUES (?, 'x.jpg', 'image/jpeg', ?) RETURNING id`)
      .get(code, NOW.toISOString()) as { id: number };

  it('la pose, si no va, es frente; las fotos salen de attachments', () => {
    const progreso = createProgreso(db, {}, NOW);
    expect(progreso).toEqual({
      code: 'G1',
      pose: 'frente',
      fecha: '2026-12-01',
      nota: null,
      fotos: [],
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    const { id } = foto('G1');
    expect(getProgreso(db, 'G1').fotos).toEqual([{ id, recordCode: 'G1', mime: 'image/jpeg', createdAt: NOW.toISOString() }]);
    expect(listProgreso(db)[0]!.fotos).toHaveLength(1);
  });

  it('editar, borrar y validar la pose', () => {
    createProgreso(db, { pose: 'perfil', fecha: '2026-11-20' }, NOW);
    expect(updateProgreso(db, 'G1', { pose: 'espalda' }, LATER)).toMatchObject({ pose: 'espalda', fecha: '2026-11-20' });
    expect(validationError(() => updateProgreso(db, 'G1', { pose: 'costado' as never }, LATER)).fields).toEqual({
      pose: 'tiene que ser frente, perfil o espalda',
    });
    expect(deleteProgreso(db, 'G1').code).toBe('G1');
    expect(findProgreso(db, 'G1')).toBeNull();
    expect(() => getProgreso(db, 'G1')).toThrow(new NotFoundError('No existe la foto de progreso G1'));
  });

  it('listar: del más nuevo al más viejo, con filtro por pose', () => {
    createProgreso(db, { pose: 'perfil', fecha: '2026-11-01' }, NOW);
    createProgreso(db, { pose: 'frente', fecha: '2026-11-15' }, NOW);
    createProgreso(db, { pose: 'perfil', fecha: '2026-11-30' }, NOW);
    expect(listProgreso(db).map((p) => p.code)).toEqual(['G3', 'G2', 'G1']);
    expect(listProgreso(db, { pose: 'perfil' }).map((p) => p.code)).toEqual(['G3', 'G1']);
    expect(() => listProgreso(db, { pose: 'costado' as never })).toThrow(ValidationError);
  });
});

describe('un solo contador para los tres registros', () => {
  it('ejercicio G1, peso G2, progreso G3, y cada código es de una sola tabla', () => {
    expect(hice('press banca', '10', '50', '2026-11-20').ejercicio.code).toBe('G1');
    expect(createPeso(db, { peso: 80 }, NOW).code).toBe('G2');
    expect(createProgreso(db, {}, NOW).code).toBe('G3');
    expect(findEjercicio(db, 'G2')).toBeNull();
    expect(findPeso(db, 'G1')).toBeNull();
    expect(findProgreso(db, 'G2')).toBeNull();
  });
});
