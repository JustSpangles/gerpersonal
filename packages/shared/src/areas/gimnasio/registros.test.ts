import { describe, expect, it } from 'vitest';
import { commandHelp, createCommandMatcher, parseCommandArgs } from '../../commands.ts';
import { formatFieldValue } from '../../fields.ts';
import { loadAreaRegistry } from '../../node.ts';
import { CAMPOS_EJERCICIO, describirSerie, textoNuevoRecord } from './registros.ts';

// 01/12/2026 12:00 en Buenos Aires.
const NOW = new Date('2026-12-01T15:00:00Z');

const registry = await loadAreaRegistry();
const gimnasio = registry.get('gimnasio')!;
const comando = (id: string) => gimnasio.commands.find((c) => c.id === id)!;
const match = createCommandMatcher(registry);

describe('comandos de Gimnasio', () => {
  it('tiene ejercicio, peso y progreso, con sus palabras clave', () => {
    expect(gimnasio.commands.map((c) => [c.id, c.keywords])).toEqual([
      ['ejercicio', ['hice', 'ejercicio']],
      ['peso', ['peso', 'me pesé']],
      ['progreso', ['progreso']],
    ]);
    expect(comando('progreso').requiresPhoto).toBe(true);
    expect(match('me pese 80,5')).toMatchObject({ command: { id: 'peso' }, args: '80,5' });
  });

  it('ejercicio: 3x10 con un peso para todas', () => {
    expect(parseCommandArgs(comando('ejercicio'), 'press banca - 3x10 - 60', NOW)).toEqual({
      ok: true,
      values: { ejercicio: 'press banca', series: '10/10/10', peso: '60' },
    });
  });

  it('ejercicio: una serie por número y un peso por serie', () => {
    expect(parseCommandArgs(comando('ejercicio'), 'press banca - 10/8/6 - 50/55/60', NOW)).toEqual({
      ok: true,
      values: { ejercicio: 'press banca', series: '10/8/6', peso: '50/55/60' },
    });
  });

  it('ejercicio sin peso (con el cuerpo)', () => {
    expect(parseCommandArgs(comando('ejercicio'), 'dominadas - 3x8', NOW)).toEqual({
      ok: true,
      values: { ejercicio: 'dominadas', series: '8/8/8' },
    });
  });

  it('peso corporal', () => {
    expect(parseCommandArgs(comando('peso'), '80,5', NOW)).toEqual({ ok: true, values: { peso: 80.5 } });
    expect(parseCommandArgs(comando('peso'), '805', NOW)).toEqual({ ok: false, errors: { peso: 'tiene que ser 400 o menos' } });
  });

  it('progreso: todo es opcional (la pose, si no va, es frente)', () => {
    expect(parseCommandArgs(comando('progreso'), 'perfil', NOW)).toEqual({ ok: true, values: { pose: 'perfil' } });
    expect(parseCommandArgs(comando('progreso'), '', NOW)).toEqual({ ok: true, values: {} });
  });

  it('el formato del ejercicio explica series y peso', () => {
    expect(commandHelp(gimnasio, comando('ejercicio'))).toBe(
      [
        '🏋️ *Anotar un ejercicio*',
        'hice ejercicio - series - peso - dificultad - nota - fecha',
        '• Ejercicio: ej.: press banca, sentadilla',
        '• Series: 3x10 (3 series de 10) o 10/8/6 (una por serie)',
        '• Peso: opcional. En kg: uno para todas (60) o uno por serie (50/55/60). Sin peso: con el cuerpo',
        '• Dificultad: opcional. Cómo lo sentiste, del 1 al 10 (10 = lo más difícil). Si es sin peso, dejá el peso vacío: hice dominadas - 3x8 - - 7',
        '• Nota: opcional. Si ponés una fecha, va como fecha',
        '• Fecha: opcional (si no va: hoy). Ej.: ayer o 16/11',
        'Ejemplo: hice press banca - 10/8/6 - 50/55/60',
        '_También sirve: ejercicio_',
      ].join('\n'),
    );
  });

  it('la foto de progreso va como pie de una foto', () => {
    expect(commandHelp(gimnasio, comando('progreso'))).toContain('📷 Va como pie de una foto.\nEjemplo: progreso perfil');
  });

  it('se muestra como en la confirmación del bot', () => {
    const campo = (key: string) => CAMPOS_EJERCICIO.find((f) => f.key === key)!;
    expect(formatFieldValue(campo('series'), '10/10/10')).toBe('3 × 10');
    expect(formatFieldValue(campo('peso'), '57.5')).toBe('57,5 kg');
  });
});

describe('récords', () => {
  it('una serie se describe con peso o con repeticiones', () => {
    expect(describirSerie({ peso: 60, repeticiones: 6 })).toBe('60 kg × 6');
    expect(describirSerie({ peso: 57.5, repeticiones: 1 })).toBe('57,5 kg × 1');
    expect(describirSerie({ peso: null, repeticiones: 8 })).toBe('8 repeticiones');
    expect(describirSerie({ peso: null, repeticiones: 1 })).toBe('1 repetición');
  });

  it('el aviso de récord nuevo dice el de antes', () => {
    const base = { ejercicio: 'press banca', fecha: '2026-12-01' };
    expect(
      textoNuevoRecord({
        actual: { ...base, code: 'G2', peso: 60, repeticiones: 6 },
        anterior: { ...base, code: 'G1', peso: 57.5, repeticiones: 8 },
      }),
    ).toBe('🏆 ¡Récord en press banca! 60 kg × 6 (antes: 57,5 kg × 8)');
  });
});
