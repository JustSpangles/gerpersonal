import { describe, expect, it } from 'vitest';
import { niceAxis } from './axis.ts';

describe('eje Y con marcas redondas', () => {
  it('pesos de un ejercicio: de a 10', () => {
    expect(niceAxis([50, 57.5, 67.5], 5)).toEqual({ domain: [40, 80], ticks: [40, 50, 60, 70, 80] });
  });

  it('peso corporal: de a 2', () => {
    expect(niceAxis([80.5, 83.2], 1)).toEqual({ domain: [78, 86], ticks: [78, 80, 82, 84, 86] });
  });

  it('repeticiones: enteros', () => {
    expect(niceAxis([6, 10], 2)).toEqual({ domain: [4, 12], ticks: [4, 6, 8, 10, 12] });
  });

  it('un solo valor igual tiene alto, y nunca baja de 0', () => {
    expect(niceAxis([3], 2)).toEqual({ domain: [1, 5], ticks: [1, 2, 3, 4, 5] });
    expect(niceAxis([1], 2)).toEqual({ domain: [0, 3], ticks: [0, 1, 2, 3] });
  });
});
