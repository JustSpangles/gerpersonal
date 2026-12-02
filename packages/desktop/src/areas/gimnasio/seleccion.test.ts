import type { RecordEjercicio } from '@ger/shared/areas/gimnasio/registros.ts';
import { describe, expect, it } from 'vitest';
import { ejercicioDelGrafico } from './seleccion.ts';

const record = (ejercicio: string, fecha: string): RecordEjercicio => ({ ejercicio, fecha, code: 'G1', repeticiones: 5, peso: 50 });
const records = [record('press banca', '2026-11-24'), record('sentadilla', '2026-11-30'), record('dominadas', '2026-11-12')];
const nombres = ['press banca', 'sentadilla', 'dominadas'];

describe('qué ejercicio muestra el gráfico', () => {
  it('el elegido, escrito como está guardado', () => {
    expect(ejercicioDelGrafico('PRESS banca', nombres, records)).toBe('press banca');
  });

  it('sin elegir: el del récord más reciente', () => {
    expect(ejercicioDelGrafico(undefined, nombres, records)).toBe('sentadilla');
  });

  it('si el elegido ya no existe (se borró o se renombró), vuelve al del récord más reciente', () => {
    expect(ejercicioDelGrafico('remo', nombres, records)).toBe('sentadilla');
  });

  it('mientras no llegaron los nombres, el elegido tal cual; sin nada, vacío', () => {
    expect(ejercicioDelGrafico('remo', undefined, [])).toBe('remo');
    expect(ejercicioDelGrafico(undefined, [], [])).toBe('');
  });
});
