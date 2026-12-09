import { describe, expect, it } from 'vitest';
import { textoVence } from '../../dates.ts';
import { estadoTarea, ordenarPendientes } from './tareas.ts';

const HOY = '2026-12-09'; // miércoles

describe('tareas', () => {
  it('estado según la fecha límite', () => {
    expect(estadoTarea({ limite: '2026-12-08', hecha: null }, HOY)).toBe('vencida');
    expect(estadoTarea({ limite: HOY, hecha: null }, HOY)).toBe('hoy');
    expect(estadoTarea({ limite: '2026-12-20', hecha: null }, HOY)).toBe('proxima');
    expect(estadoTarea({ limite: null, hecha: null }, HOY)).toBe('sin-fecha');
    expect(estadoTarea({ limite: '2026-12-01', hecha: '2026-12-02' }, HOY)).toBe('hecha');
  });

  it('cuándo vence, en palabras', () => {
    expect(textoVence(null, HOY)).toBeNull();
    expect(textoVence('2026-12-05', HOY)).toBe('venció el 05/12');
    expect(textoVence('2026-12-08', HOY)).toBe('venció ayer');
    expect(textoVence(HOY, HOY)).toBe('vence hoy');
    expect(textoVence('2026-12-10', HOY)).toBe('vence mañana');
    expect(textoVence('2026-12-11', HOY)).toBe('vence el viernes 11/12');
    expect(textoVence('2026-12-24', HOY)).toBe('vence el 24/12');
  });

  it('pendientes: con fecha primero (las vencidas arriba), después sin fecha, en el orden en que se anotaron', () => {
    const tareas = [
      { code: 'A1', limite: null },
      { code: 'A2', limite: '2026-12-20' },
      { code: 'A10', limite: '2026-12-05' },
      { code: 'A3', limite: null },
      { code: 'A4', limite: '2026-12-20' },
    ];
    expect(ordenarPendientes(tareas).map((t) => t.code)).toEqual(['A10', 'A2', 'A4', 'A1', 'A3']);
  });
});
