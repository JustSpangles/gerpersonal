import { describe, expect, it } from 'vitest';
import { camposDeObjetivo, llegoALaMeta, ordenarEnCurso, porcentajeObjetivo, textoProgreso } from './objetivos.ts';

/** Los montos llevan un espacio duro después de `$`. */
const plain = (text: string) => text.replaceAll(' ', ' ');

describe('objetivos', () => {
  it('porcentaje y lo que falta de los de plata', () => {
    expect(porcentajeObjetivo({ meta: 50000000, progreso: 15000000 })).toBe(30);
    expect(porcentajeObjetivo({ meta: 30000, progreso: 10000 })).toBe(33);
    expect(porcentajeObjetivo({ meta: null, progreso: 0 })).toBeNull();
    expect(plain(textoProgreso({ meta: 50000000, progreso: 15000000 }))).toBe('$ 150.000 de $ 500.000 (30 %) · faltan $ 350.000');
    expect(plain(textoProgreso({ meta: 50000000, progreso: 52000000 }))).toBe('$ 520.000 de $ 500.000 (104 %) · ¡llegaste a la meta!');
    expect(textoProgreso({ meta: null, progreso: 0 })).toBe('');
  });

  it('llegó a la meta solo si es de plata y la alcanzó', () => {
    expect(llegoALaMeta({ meta: 100, progreso: 100 })).toBe(true);
    expect(llegoALaMeta({ meta: 100, progreso: 99 })).toBe(false);
    expect(llegoALaMeta({ meta: null, progreso: 0 })).toBe(false);
  });

  it('los personales no tienen meta ni lo que se lleva', () => {
    expect(camposDeObjetivo('personal').map((f) => f.key)).toEqual(['tipo', 'titulo', 'limite', 'nota', 'cumplido']);
    expect(camposDeObjetivo('plata').map((f) => f.key)).toEqual(['tipo', 'titulo', 'meta', 'progreso', 'limite', 'nota', 'cumplido']);
  });

  it('en curso: por fecha límite y al final los que no tienen', () => {
    const lista = [
      { code: 'O1', limite: null },
      { code: 'O2', limite: '2027-03-31' },
      { code: 'O3', limite: '2026-12-31' },
    ];
    expect(ordenarEnCurso(lista).map((o) => o.code)).toEqual(['O3', 'O2', 'O1']);
  });
});
