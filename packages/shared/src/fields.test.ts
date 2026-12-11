import { describe, expect, it } from 'vitest';
import type { FieldDefinition } from './area.ts';
import { CAMPOS_MOVIMIENTO } from './areas/finanzas/movimientos.ts';
import {
  applyDefaults,
  formatFieldShort,
  formatFieldSummary,
  formatFieldValue,
  isMultiline,
  parseFieldValue,
  parseNumberList,
  splitLines,
  toInputText,
  validateValues,
} from './fields.ts';

const NOW = new Date('2026-11-16T15:00:00Z'); // 12:00 en Buenos Aires
const campo = (key: string) => CAMPOS_MOVIMIENTO.find((f) => f.key === key)!;

describe('validateValues', () => {
  it('acepta un registro completo y recorta espacios', () => {
    const result = validateValues(
      CAMPOS_MOVIMIENTO,
      { tipo: 'egreso', monto: 150000, categoria: '  comida ', nota: null, fecha: '2026-11-15' },
      'create',
    );
    expect(result).toEqual({
      ok: true,
      values: { tipo: 'egreso', monto: 150000, categoria: 'comida', nota: null, fecha: '2026-11-15' },
    });
  });

  it('al crear, avisa qué falta y qué está mal, campo por campo', () => {
    const result = validateValues(CAMPOS_MOVIMIENTO, { tipo: 'regalo', monto: 0, fecha: '2026-02-30', otro: 1 }, 'create');
    expect(result).toEqual({
      ok: false,
      errors: {
        tipo: 'tiene que ser egreso o ingreso',
        monto: 'tiene que ser mayor a 0',
        categoria: 'falta',
        fecha: 'tiene que ser una fecha AAAA-MM-DD',
        otro: 'campo desconocido',
      },
    });
  });

  it('al editar, todo es opcional pero no se pueden vaciar los obligatorios', () => {
    expect(validateValues(CAMPOS_MOVIMIENTO, { nota: null }, 'update')).toEqual({ ok: true, values: { nota: null } });
    expect(validateValues(CAMPOS_MOVIMIENTO, { categoria: null, fecha: null }, 'update')).toEqual({
      ok: false,
      errors: { categoria: 'falta', fecha: 'falta' },
    });
  });

  it('montos en centavos enteros', () => {
    expect(validateValues([campo('monto')], { monto: 15.5 }, 'create')).toMatchObject({ ok: false });
  });
});

describe('applyDefaults', () => {
  it('completa fecha con hoy (Argentina) y lo opcional con null', () => {
    expect(applyDefaults(CAMPOS_MOVIMIENTO, { tipo: 'ingreso', monto: 1, categoria: 'x' }, NOW)).toEqual({
      tipo: 'ingreso',
      monto: 1,
      categoria: 'x',
      nota: null,
      fecha: '2026-11-16',
    });
  });

  it('no pisa lo que vino', () => {
    expect(applyDefaults([campo('fecha')], { fecha: '2026-01-02' }, NOW)).toEqual({ fecha: '2026-01-02' });
  });

  it('hora "now" y enum con valor por defecto', () => {
    const fields: FieldDefinition[] = [
      { key: 'hora', type: 'time', default: 'now' },
      { key: 'cantidad', type: 'enum', options: ['poco', 'normal', 'mucho'], default: 'normal' },
    ];
    expect(applyDefaults(fields, {}, NOW)).toEqual({ hora: '12:00', cantidad: 'normal' });
  });
});

describe('parseFieldValue', () => {
  it('interpreta lo que se escribe', () => {
    expect(parseFieldValue(campo('monto'), '1.500,50')).toEqual({ ok: true, value: 150050 });
    expect(parseFieldValue(campo('tipo'), 'INGRESO')).toEqual({ ok: true, value: 'ingreso' });
    expect(parseFieldValue(campo('tipo'), 'gasto')).toEqual({ ok: true, value: 'egreso' });
    expect(parseFieldValue(campo('fecha'), 'ayer', NOW)).toEqual({ ok: true, value: '2026-11-15' });
    expect(parseFieldValue(campo('categoria'), '  super  ')).toEqual({ ok: true, value: 'super' });
    expect(parseFieldValue({ key: 'peso', type: 'number' }, '80,5')).toEqual({ ok: true, value: 80.5 });
  });

  it('vacío: null si es opcional, error si es obligatorio', () => {
    expect(parseFieldValue(campo('nota'), '   ')).toEqual({ ok: true, value: null });
    expect(parseFieldValue(campo('fecha'), '')).toEqual({ ok: true, value: null });
    expect(parseFieldValue(campo('categoria'), '')).toEqual({ ok: false, error: 'falta' });
  });

  it('errores en castellano', () => {
    expect(parseFieldValue(campo('monto'), 'mil')).toMatchObject({ ok: false, error: expect.stringContaining('monto válido') });
    expect(parseFieldValue(campo('monto'), '0')).toEqual({ ok: false, error: 'tiene que ser mayor a 0' });
    expect(parseFieldValue(campo('tipo'), 'otro')).toEqual({ ok: false, error: 'tiene que ser egreso o ingreso' });
    expect(parseFieldValue({ key: 'n', type: 'int', min: 1, max: 10 }, '11')).toEqual({ ok: false, error: 'tiene que ser 10 o menos' });
    expect(parseFieldValue({ key: 'n', type: 'int' }, '2,5')).toEqual({ ok: false, error: 'tiene que ser un número entero' });
  });
});

describe('mostrar y editar', () => {
  it('formato para mostrar', () => {
    expect(formatFieldValue(campo('monto'), 150000)).toBe('$ 1.500');
    expect(formatFieldValue(campo('fecha'), '2026-11-05')).toBe('05/11');
    expect(formatFieldValue(campo('nota'), null)).toBe('');
    expect(formatFieldValue(campo('tipo'), 'egreso')).toBe('Gasto');
  });

  it('texto editable que vuelve a dar el mismo valor', () => {
    for (const [key, value] of [
      ['monto', 150050],
      ['fecha', '2026-11-05'],
      ['tipo', 'egreso'],
    ] as const) {
      const field = campo(key);
      expect(parseFieldValue(field, toInputText(field, value))).toEqual({ ok: true, value });
    }
  });
});

describe('campo list (series y pesos)', () => {
  const series: FieldDefinition = { key: 'series', type: 'list', integer: true, min: 1, max: 999, maxItems: 20, required: true };
  const peso: FieldDefinition = { key: 'peso', type: 'list', unit: 'kg', min: 0.5, max: 1000, maxItems: 20 };

  it('entiende NxV, listas con barra y un solo valor', () => {
    expect(parseFieldValue(series, '3x10')).toEqual({ ok: true, value: '10/10/10' });
    expect(parseFieldValue(series, '3 X 10')).toEqual({ ok: true, value: '10/10/10' });
    expect(parseFieldValue(series, '3×10')).toEqual({ ok: true, value: '10/10/10' });
    expect(parseFieldValue(series, '2x10/8')).toEqual({ ok: true, value: '10/10/8' });
    expect(parseFieldValue(series, '10 / 8 / 6')).toEqual({ ok: true, value: '10/8/6' });
    expect(parseFieldValue(series, '5')).toEqual({ ok: true, value: '5' });
  });

  it('errores en castellano', () => {
    expect(parseFieldValue(series, '10/8,5')).toMatchObject({ ok: false, error: 'cada valor tiene que ser un número entero' });
    expect(parseFieldValue(series, '0x10')).toMatchObject({ ok: false });
    expect(parseFieldValue(series, '30x10')).toMatchObject({ ok: false, error: 'no puede tener más de 20 valores' });
    expect(parseFieldValue(series, 'diez')).toMatchObject({
      ok: false,
      error: 'tiene que ser una lista de números (ej.: 3x10 o 10/8/6)',
    });
    expect(parseFieldValue(series, '')).toEqual({ ok: false, error: 'falta' });
  });

  it('no arma listas enormes', () => {
    expect(parseFieldValue(series, '1000000000x10')).toMatchObject({ ok: false, error: 'no puede tener más de 20 valores' });
  });

  it('pesos con coma decimal y la unidad al final', () => {
    expect(parseFieldValue(peso, '62,5')).toEqual({ ok: true, value: '62.5' });
    expect(parseFieldValue(peso, '50/55/60 kg')).toEqual({ ok: true, value: '50/55/60' });
    expect(parseFieldValue(peso, '60kg')).toEqual({ ok: true, value: '60' });
    expect(parseFieldValue(peso, '60 KG')).toEqual({ ok: true, value: '60' });
    expect(parseFieldValue(peso, '')).toEqual({ ok: true, value: null });
  });

  it('se muestra comprimido si todos son iguales, con la unidad', () => {
    expect(formatFieldValue(series, '10/10/10')).toBe('3 × 10');
    expect(formatFieldValue(series, '10/8/6')).toBe('10/8/6');
    expect(formatFieldValue(series, '5')).toBe('5');
    expect(formatFieldValue(peso, '62.5')).toBe('62,5 kg');
    expect(formatFieldValue(peso, '50/55/60')).toBe('50/55/60 kg');
  });

  it('texto editable que vuelve a dar el mismo valor', () => {
    expect(toInputText(series, '10/10/10')).toBe('3x10');
    expect(toInputText(peso, '62.5/65')).toBe('62,5/65');
    for (const value of ['10/10/10', '10/8/6', '5']) {
      expect(parseFieldValue(series, toInputText(series, value))).toEqual({ ok: true, value });
    }
  });

  it('la API recibe el texto canónico', () => {
    expect(validateValues([series], { series: '10/8/6' }, 'create').ok).toBe(true);
    expect(validateValues([series], { series: '3x10' }, 'create')).toMatchObject({ ok: false });
    expect(validateValues([series], { series: '0/8' }, 'create')).toMatchObject({
      ok: false,
      errors: { series: 'cada valor tiene que ser 1 o más' },
    });
    expect(validateValues([series], { series: Array(21).fill('1').join('/') }, 'create')).toMatchObject({
      ok: false,
      errors: { series: 'no puede tener más de 20 valores' },
    });
    expect(validateValues([peso], { peso: '62.5/65' }, 'create').ok).toBe(true);
  });

  it('parseNumberList da los números del texto canónico', () => {
    expect(parseNumberList('62.5/65')).toEqual([62.5, 65]);
    expect(parseNumberList('10')).toEqual([10]);
  });
});

describe('unidad en campos numéricos', () => {
  const pesoCorporal: FieldDefinition = { key: 'peso', type: 'number', unit: 'kg', min: 20, max: 400, required: true };

  it('acepta la unidad al escribir y la muestra', () => {
    expect(parseFieldValue(pesoCorporal, '80,5 kg')).toEqual({ ok: true, value: 80.5 });
    expect(parseFieldValue(pesoCorporal, '80,5')).toEqual({ ok: true, value: 80.5 });
    expect(formatFieldValue(pesoCorporal, 80.5)).toBe('80,5 kg');
    expect(toInputText(pesoCorporal, 80.5)).toBe('80,5');
  });
});

describe('textos largos y el paso a paso', () => {
  const comentarios: FieldDefinition = { key: 'comentarios', label: 'Comentarios', type: 'text', multiline: true };
  const pasos: FieldDefinition = { key: 'pasos', label: 'Pasos', type: 'text', numbered: 'paso', maxLength: 50 };

  it('splitLines saca la numeración, las viñetas y los renglones vacíos', () => {
    expect(splitLines('1. cerrar el gas\r\n\n2) sacar el frente\n- purgar\n• probar\n* listo\n10 - fin')).toEqual([
      'cerrar el gas',
      'sacar el frente',
      'purgar',
      'probar',
      'listo',
      'fin',
    ]);
    // Un número que es parte del paso queda: "2 tornillos" no es una numeración.
    expect(splitLines('sacar 2 tornillos\n2 tornillos más')).toEqual(['sacar 2 tornillos', '2 tornillos más']);
    expect(splitLines(null)).toEqual([]);
  });

  it('el paso a paso se muestra numerado, y en una línea, cuántos son', () => {
    expect(formatFieldValue(pasos, 'cerrar el gas\npurgar')).toBe('1. cerrar el gas\n2. purgar');
    expect(formatFieldShort(pasos, 'cerrar el gas\npurgar')).toBe('2 pasos');
    expect(formatFieldShort(pasos, 'cerrar el gas')).toBe('1 paso');
    expect(formatFieldSummary(pasos, null)).toBe('');
  });

  it('un texto largo, en una línea, es el principio del primer renglón', () => {
    expect(formatFieldShort(comentarios, 'pérdida en la cocina')).toBe('pérdida en la cocina');
    expect(formatFieldShort(comentarios, 'pérdida en la cocina\nvolver el lunes')).toBe('pérdida en la cocina…');
    expect(formatFieldShort(comentarios, 'x'.repeat(80))).toBe(`${'x'.repeat(59)}…`);
    expect(formatFieldValue(comentarios, 'a\nb')).toBe('a\nb');
    expect(isMultiline(comentarios) && isMultiline(pasos)).toBe(true);
    expect(isMultiline(campo('categoria'))).toBe(false);
  });

  it('maxLength cambia el largo máximo de un texto', () => {
    expect(parseFieldValue(pasos, 'x'.repeat(51))).toEqual({ ok: false, error: 'no puede pasar de 50 caracteres' });
    expect(validateValues([pasos], { pasos: 'x'.repeat(51) }, 'create')).toEqual({ ok: false, errors: { pasos: 'no puede pasar de 50 caracteres' } });
    expect(parseFieldValue(comentarios, 'x'.repeat(2001))).toEqual({ ok: false, error: 'no puede pasar de 2000 caracteres' });
  });
});
