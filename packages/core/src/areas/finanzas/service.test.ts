import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../db/database.ts';
import { createTestDb } from '../../db/testing.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import {
  createMovimiento,
  deleteMovimiento,
  findMovimiento,
  getMovimiento,
  getResumen,
  listCategorias,
  listColores,
  listMovimientos,
  listPlanesCuotas,
  planDeMovimiento,
  setColor,
  updateMovimiento,
} from './service.ts';

// 16/11/2026 12:00 en Buenos Aires.
const NOW = new Date('2026-11-16T15:00:00Z');
let db: Db;

beforeEach(() => {
  db = createTestDb();
});

const gasto = (monto: number, categoria: string, fecha: string, nota?: string) =>
  createMovimiento(db, { tipo: 'egreso', monto, categoria, fecha, nota }, NOW);
const ingreso = (monto: number, categoria: string, fecha: string) =>
  createMovimiento(db, { tipo: 'ingreso', monto, categoria, fecha }, NOW);

describe('crear', () => {
  it('guarda el movimiento con código correlativo y fecha de hoy por defecto', () => {
    const m = createMovimiento(db, { tipo: 'egreso', monto: 150000, categoria: 'comida' }, NOW);
    expect(m).toEqual({
      code: 'F1',
      tipo: 'egreso',
      monto: 150000,
      categoria: 'comida',
      nota: null,
      fecha: '2026-11-16',
      cuota: null,
      cuotas: null,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    });
    expect(gasto(100, 'otra', '2026-11-01').code).toBe('F2');
  });

  it('valida campo por campo y no gasta un código si falla', () => {
    const error = (() => {
      try {
        createMovimiento(db, { tipo: 'egreso', monto: -5, categoria: '' }, NOW);
      } catch (e) {
        return e;
      }
    })();
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fields).toEqual({ monto: 'tiene que ser mayor a 0', categoria: 'no puede estar vacío' });
    expect((error as ValidationError).message).toContain('Monto: tiene que ser mayor a 0');
    expect(gasto(100, 'x', '2026-11-01').code).toBe('F1');
  });

  it('reutiliza la categoría existente aunque cambien mayúsculas o tildes', () => {
    gasto(100, 'Café', '2026-11-01');
    expect(gasto(100, 'cafe', '2026-11-02').categoria).toBe('Café');
    expect(gasto(100, '  Mercado   Pago ', '2026-11-02').categoria).toBe('Mercado Pago');
  });
});

describe('ver, editar y borrar', () => {
  it('busca por código, sin importar mayúsculas', () => {
    gasto(100, 'x', '2026-11-01');
    expect(getMovimiento(db, 'f1').code).toBe('F1');
    expect(findMovimiento(db, 'F99')).toBeNull();
    expect(findMovimiento(db, 'C1')).toBeNull();
    expect(() => getMovimiento(db, 'F99')).toThrow(NotFoundError);
  });

  it('edita solo los campos que vienen', () => {
    gasto(100, 'x', '2026-11-01', 'nota vieja');
    const later = new Date('2026-11-17T10:00:00Z');
    const m = updateMovimiento(db, 'F1', { monto: 250050, nota: null }, later);
    expect(m).toMatchObject({ code: 'F1', monto: 250050, nota: null, categoria: 'x', fecha: '2026-11-01' });
    expect(m.updatedAt).toBe(later.toISOString());
    expect(m.createdAt).toBe(NOW.toISOString());
  });

  it('al editar valida y no deja vaciar lo obligatorio', () => {
    gasto(100, 'x', '2026-11-01');
    expect(() => updateMovimiento(db, 'F1', { categoria: null as unknown as string })).toThrow(ValidationError);
    expect(() => updateMovimiento(db, 'F1', { tipo: 'regalo' as 'egreso' })).toThrow(ValidationError);
    expect(() => updateMovimiento(db, 'F9', { monto: 1 })).toThrow(NotFoundError);
  });

  it('se puede corregir cómo se escribe la categoría del único movimiento que la usa', () => {
    gasto(100, 'comida', '2026-11-01');
    expect(updateMovimiento(db, 'F1', { categoria: 'Comida' }).categoria).toBe('Comida');
  });

  it('borra y el código no se reutiliza', () => {
    gasto(100, 'x', '2026-11-01');
    expect(deleteMovimiento(db, 'F1').code).toBe('F1');
    expect(findMovimiento(db, 'F1')).toBeNull();
    expect(gasto(100, 'x', '2026-11-01').code).toBe('F2');
    expect(() => deleteMovimiento(db, 'F1')).toThrow(NotFoundError);
  });
});

describe('listar', () => {
  beforeEach(() => {
    gasto(1000, 'comida', '2026-10-31');
    gasto(2000, 'transporte', '2026-11-01');
    ingreso(500000, 'sueldo', '2026-11-05');
    gasto(3000, 'comida', '2026-11-05');
  });

  it('del más nuevo al más viejo', () => {
    expect(listMovimientos(db).map((m) => m.code)).toEqual(['F4', 'F3', 'F2', 'F1']);
  });

  it('filtra por fechas, tipo y categoría', () => {
    expect(listMovimientos(db, { desde: '2026-11-01', hasta: '2026-11-30' }).map((m) => m.code)).toEqual(['F4', 'F3', 'F2']);
    expect(listMovimientos(db, { tipo: 'ingreso' }).map((m) => m.code)).toEqual(['F3']);
    expect(listMovimientos(db, { categoria: 'comida', limit: 1 }).map((m) => m.code)).toEqual(['F4']);
  });

  it('rechaza filtros inválidos', () => {
    expect(() => listMovimientos(db, { desde: '01/11' })).toThrow(ValidationError);
  });

  it('categorías de la más usada a la menos', () => {
    expect(listCategorias(db)).toEqual(['comida', 'sueldo', 'transporte']);
    expect(listCategorias(db, 'ingreso')).toEqual(['sueldo']);
  });
});

describe('resumen', () => {
  it('totales del mes, por categoría y evolución con saldo acumulado', () => {
    ingreso(100000, 'sueldo', '2026-08-10'); // antes del período: arranca el acumulado
    gasto(30000, 'comida', '2026-09-15');
    ingreso(500000, 'sueldo', '2026-11-01');
    gasto(120000, 'alquiler', '2026-11-02');
    gasto(20000, 'comida', '2026-11-03');
    gasto(15000, 'comida', '2026-11-30');
    gasto(99999, 'comida', '2026-12-01'); // después del mes: no cuenta

    const resumen = getResumen(db, { mes: '2026-11', meses: 3 }, NOW);
    expect(resumen.mes).toBe('2026-11');
    expect(resumen.totales).toEqual({ ingresos: 500000, egresos: 155000, saldo: 345000 });
    expect(resumen.porCategoria).toEqual({
      egreso: [
        { categoria: 'alquiler', total: 120000 },
        { categoria: 'comida', total: 35000 },
      ],
      ingreso: [{ categoria: 'sueldo', total: 500000 }],
    });
    expect(resumen.meses).toEqual([
      { mes: '2026-09', ingresos: 0, egresos: 30000, saldo: -30000, saldoAcumulado: 70000 },
      { mes: '2026-10', ingresos: 0, egresos: 0, saldo: 0, saldoAcumulado: 70000 },
      { mes: '2026-11', ingresos: 500000, egresos: 155000, saldo: 345000, saldoAcumulado: 415000 },
    ]);
  });

  it('por defecto: el mes actual y 12 meses', () => {
    const resumen = getResumen(db, {}, NOW);
    expect(resumen.mes).toBe('2026-11');
    expect(resumen.meses).toHaveLength(12);
    expect(resumen.meses[0]?.mes).toBe('2025-12');
    expect(resumen.totales).toEqual({ ingresos: 0, egresos: 0, saldo: 0 });
  });

  it('rechaza meses inválidos', () => {
    expect(() => getResumen(db, { mes: '2026-13' })).toThrow(ValidationError);
    expect(() => getResumen(db, { meses: 0 })).toThrow(ValidationError);
  });
});

describe('cuotas', () => {
  const cuota = (monto: number, concepto: string, fecha: string) => gasto(monto, concepto, fecha);

  it('saca la cuota del final del concepto', () => {
    const m = cuota(1500000, 'Mercado Crédito cuota 2 de 12', '2026-11-05');
    expect(m).toMatchObject({ categoria: 'Mercado Crédito', cuota: 2, cuotas: 12 });
    expect(cuota(1500000, 'celular cuota 3/6', '2026-11-05')).toMatchObject({ categoria: 'celular', cuota: 3, cuotas: 6 });
    expect(cuota(1500000, 'heladera, cuota 1', '2026-11-05')).toMatchObject({ categoria: 'heladera', cuota: 1, cuotas: null });
    // "cuota" en el medio del concepto no es una cuota.
    expect(cuota(100, 'cuota del club', '2026-11-05')).toMatchObject({ categoria: 'cuota del club', cuota: null });
  });

  it('sin total, toma el de la cuota anterior del mismo plan (sin importar mayúsculas ni tildes)', () => {
    cuota(1500000, 'mercado crédito cuota 1 de 12', '2026-10-05');
    expect(cuota(1500000, 'Mercado Credito cuota 2', '2026-11-05')).toMatchObject({ categoria: 'mercado crédito', cuota: 2, cuotas: 12 });
  });

  it('valida la cuota y no gasta un código si está mal', () => {
    expect(() => cuota(100, 'tele cuota 13 de 12', '2026-11-05')).toThrow(ValidationError);
    expect(() => cuota(100, 'cuota 2', '2026-11-05')).toThrow(/falta el concepto/);
    expect(() => createMovimiento(db, { tipo: 'egreso', monto: 100, categoria: 'tele', cuota: 'dos' }, NOW)).toThrow(ValidationError);
    expect(cuota(100, 'tele cuota 1 de 2', '2026-11-05').code).toBe('F1');
  });

  it('el campo cuota sirve igual que escribirla en el concepto', () => {
    const m = createMovimiento(db, { tipo: 'egreso', monto: 100, categoria: 'tele', cuota: '2/10' }, NOW);
    expect(m).toMatchObject({ categoria: 'tele', cuota: 2, cuotas: 10 });
  });

  it('editar: cambiar, completar el total o sacar la cuota', () => {
    cuota(100, 'tele cuota 2', '2026-11-05');
    expect(updateMovimiento(db, 'F1', { cuota: '2 de 10' }, NOW)).toMatchObject({ cuota: 2, cuotas: 10 });
    // Sin total, se queda con el que tenía.
    expect(updateMovimiento(db, 'F1', { cuota: '3' }, NOW)).toMatchObject({ cuota: 3, cuotas: 10 });
    expect(updateMovimiento(db, 'F1', { categoria: 'televisor cuota 4' }, NOW)).toMatchObject({ categoria: 'televisor', cuota: 4, cuotas: 10 });
    expect(updateMovimiento(db, 'F1', { cuota: null }, NOW)).toMatchObject({ cuota: null, cuotas: null });
    expect(() => updateMovimiento(db, 'F1', { cuota: '11 de 10' }, NOW)).toThrow(ValidationError);
  });

  it('planes: los que siguen y los terminados, con lo que falta', () => {
    cuota(2500000, 'mercado crédito cuota 1 de 3', '2026-09-10');
    cuota(2500000, 'mercado crédito cuota 2', '2026-10-10');
    cuota(4000000, 'celular cuota 4 de 12', '2026-11-01');
    cuota(1000000, 'heladera cuota 5', '2026-11-03');
    gasto(500, 'kiosco', '2026-11-03');

    const { activos, terminados } = listPlanesCuotas(db);
    expect(terminados).toEqual([]);
    expect(activos.map((p) => [p.concepto, p.ultima, p.total, p.faltan, p.falta, p.proxima])).toEqual([
      ['mercado crédito', 2, 3, 1, 2500000, '2026-11-10'],
      ['celular', 4, 12, 8, 32000000, '2026-12-01'],
      ['heladera', 5, null, null, null, '2026-12-03'],
    ]);
    expect(activos[0]).toMatchObject({ anotadas: 2, pagado: 5000000, montoCuota: 2500000, movimientos: ['F1', 'F2'] });

    cuota(2500000, 'mercado crédito cuota 3', '2026-11-10');
    const despues = listPlanesCuotas(db);
    expect(despues.terminados.map((p) => [p.concepto, p.terminado, p.proxima])).toEqual([['mercado crédito', true, null]]);
    expect(planDeMovimiento(db, 'f6')).toMatchObject({ concepto: 'mercado crédito', ultima: 3, terminado: true });
    expect(planDeMovimiento(db, 'F5')).toBeNull();
  });

  it('una cuota 1 nueva del mismo concepto empieza otro plan', () => {
    cuota(100, 'préstamo cuota 1 de 2', '2026-01-10');
    cuota(100, 'préstamo cuota 2', '2026-02-10');
    cuota(300, 'préstamo cuota 1 de 6', '2026-10-10');
    const { activos, terminados } = listPlanesCuotas(db);
    expect(terminados.map((p) => [p.ultima, p.total])).toEqual([[2, 2]]);
    expect(activos.map((p) => [p.ultima, p.total, p.montoCuota])).toEqual([[1, 6, 300]]);
  });

  it('la próxima cuota: el mismo día del mes siguiente, o el último si ese mes es más corto', () => {
    cuota(100, 'gym cuota 1 de 6', '2027-01-31');
    expect(listPlanesCuotas(db).activos[0]?.proxima).toBe('2027-02-28');
  });
});

describe('colores de los conceptos', () => {
  it('se eligen por concepto, sin importar mayúsculas ni tildes, y se vuelven al automático', () => {
    expect(listColores(db)).toEqual({ colores: {}, orden: [] });
    expect(setColor(db, { concepto: 'Café', color: '#2A78D6' }).colores).toEqual({ cafe: '#2a78d6' });
    expect(setColor(db, { concepto: 'cafe', color: '#e34948' }).colores).toEqual({ cafe: '#e34948' });
    expect(setColor(db, { concepto: 'CAFÉ', color: null }).colores).toEqual({});
  });

  it('el orden de los conceptos es el de su primer uso', () => {
    gasto(100, 'super', '2026-11-05');
    gasto(100, 'nafta', '2026-11-01');
    gasto(100, 'super', '2026-11-06');
    expect(listColores(db).orden).toEqual(['super', 'nafta']);
  });

  it('rechaza colores inválidos', () => {
    expect(() => setColor(db, { concepto: 'x', color: 'rojo' })).toThrow(ValidationError);
    expect(() => setColor(db, { concepto: ' ', color: '#000000' })).toThrow(ValidationError);
  });
});
