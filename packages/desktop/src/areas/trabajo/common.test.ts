import { describe, expect, it } from 'vitest';
import { cantidad, contiene, diaLargo } from './common.ts';

describe('Trabajo: lo que comparten las pestañas', () => {
  it('el día, con el año solo si no es el de hoy', () => {
    expect(diaLargo('2026-11-30', '2026-12-11')).toBe('Lunes 30/11');
    expect(diaLargo('2025-12-31', '2026-12-11')).toBe('Miércoles 31/12/2025');
  });

  it('busca sin mayúsculas ni tildes en cualquiera de los textos, y vacío = todos', () => {
    expect(contiene('calefon', 'Revisión de CALEFÓN', null)).toBe(true);
    expect(contiene('gomez', null, 'Juan Gómez (T1)')).toBe(true);
    expect(contiene('termotanque', 'Revisión de calefón', undefined)).toBe(false);
    expect(contiene('  ', null)).toBe(true);
  });

  it('cantidades en singular y plural', () => {
    expect(cantidad(1, 'paso')).toBe('1 paso');
    expect(cantidad(5, 'trabajo')).toBe('5 trabajos');
  });
});
