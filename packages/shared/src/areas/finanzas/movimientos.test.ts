import { describe, expect, it } from 'vitest';
import { extraerCuota, formatCuota, parseCuota } from './movimientos.ts';

describe('cuotas escritas', () => {
  it.each([
    ['2 de 12', { cuota: 2, cuotas: 12 }],
    ['2/12', { cuota: 2, cuotas: 12 }],
    ['2', { cuota: 2, cuotas: null }],
    ['Cuota 3 de 6', { cuota: 3, cuotas: 6 }],
    ['12 de 12 cuotas', { cuota: 12, cuotas: 12 }],
  ])('%s', (text, value) => {
    expect(parseCuota(text)).toEqual({ ok: true, value });
  });

  it.each(['', 'dos', '0', '13 de 12', '2 de 0', '2 de 400'])('rechaza "%s"', (text) => {
    expect(parseCuota(text).ok).toBe(false);
  });

  it('separa la cuota del final del concepto', () => {
    expect(extraerCuota('mercado credito cuota 2')).toEqual({ concepto: 'mercado credito', cuota: '2' });
    expect(extraerCuota('Mercado Crédito, Cuota 2 de 12')).toEqual({ concepto: 'Mercado Crédito', cuota: '2 de 12' });
    expect(extraerCuota('tele - cuota 3/6')).toEqual({ concepto: 'tele', cuota: '3/6' });
    expect(extraerCuota('cuota del club')).toEqual({ concepto: 'cuota del club', cuota: null });
    expect(extraerCuota('cuota 2')).toEqual({ concepto: '', cuota: '2' });
  });

  it('se muestra como 2 de 12, o 2 sin el total', () => {
    expect(formatCuota(2, 12)).toBe('2 de 12');
    expect(formatCuota(2, null)).toBe('2');
  });
});
