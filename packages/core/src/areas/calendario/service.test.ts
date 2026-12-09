import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../db/database.ts';
import { createTestDb } from '../../db/testing.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import { createMovimiento } from '../finanzas/service.ts';
import { avisosPendientes } from './avisos.ts';
import { agendarCuotas, createEvento, deleteEvento, findEvento, listEventos, updateEvento } from './service.ts';

// 19/11/2026 12:00 en Buenos Aires.
const NOW = new Date('2026-11-19T15:00:00Z');
/** Un momento en hora de Argentina (UTC−3). */
const at = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-03:00`);
let db: Db;

beforeEach(() => {
  db = createTestDb();
});

const evento = (fecha: string, titulo: string, extra: { hora?: string; mensaje?: string; aviso?: '3' | '7' | 'no' } = {}) =>
  createEvento(db, { fecha, titulo, ...extra }, NOW);

describe('eventos', () => {
  it('crea con código, sin hora (todo el día) y sin aviso por defecto', () => {
    expect(evento('2026-12-19', 'cenar con papá', { hora: '21:30', mensaje: 'comprar papas' })).toMatchObject({
      code: 'E1',
      fecha: '2026-12-19',
      hora: '21:30',
      titulo: 'cenar con papá',
      mensaje: 'comprar papas',
      aviso: 'no',
      cuota: null,
    });
    expect(evento('2026-12-24', 'regalos')).toMatchObject({ code: 'E2', hora: null });
  });

  it('valida y no gasta un código si falla', () => {
    expect(() => createEvento(db, { fecha: '2026-13-01', titulo: '' }, NOW)).toThrow(ValidationError);
    expect(() => createEvento(db, { fecha: '2026-12-01', titulo: 'x', aviso: '5' as '3' }, NOW)).toThrow(ValidationError);
    expect(evento('2026-12-01', 'x').code).toBe('E1');
  });

  it('lista por fecha y hora, los de todo el día primero', () => {
    evento('2026-12-20', 'c', { hora: '10:00' });
    evento('2026-12-19', 'b', { hora: '21:30' });
    evento('2026-12-20', 'a');
    expect(listEventos(db).map((e) => e.titulo)).toEqual(['b', 'a', 'c']);
    expect(listEventos(db, { desde: '2026-12-20', hasta: '2026-12-20' }).map((e) => e.titulo)).toEqual(['a', 'c']);
    expect(() => listEventos(db, { desde: 'mañana' })).toThrow(ValidationError);
  });

  it('edita, cambia el aviso y borra', () => {
    evento('2026-12-19', 'cena');
    expect(updateEvento(db, 'e1', { aviso: '7', hora: '20:00' }, NOW)).toMatchObject({ aviso: '7', hora: '20:00' });
    expect(updateEvento(db, 'E1', { hora: null }, NOW).hora).toBeNull();
    expect(deleteEvento(db, 'E1').code).toBe('E1');
    expect(findEvento(db, 'E1')).toBeNull();
    expect(() => updateEvento(db, 'E1', { titulo: 'x' })).toThrow(NotFoundError);
  });
});

describe('pagos de cuotas', () => {
  beforeEach(() => {
    createMovimiento(db, { tipo: 'egreso', monto: 2500000, categoria: 'Mercado Crédito cuota 2 de 4', fecha: '2026-11-05' }, NOW);
  });

  it('agenda las cuotas que faltan, una por mes, con aviso 3 días antes, sin repetir', () => {
    const { agendados, yaEstaban } = agendarCuotas(db, { tipo: 'egreso', concepto: 'mercado credito' }, NOW);
    expect(yaEstaban).toBe(0);
    expect(agendados.map((e) => [e.fecha, e.titulo, e.aviso, e.cuota?.numero, e.cuota?.monto])).toEqual([
      ['2026-12-05', 'Mercado Crédito cuota 3 de 4', '3', 3, 2500000],
      ['2027-01-05', 'Mercado Crédito cuota 4 de 4', '3', 4, 2500000],
    ]);
    expect(agendarCuotas(db, { tipo: 'egreso', concepto: 'Mercado Crédito' }, NOW)).toEqual({ agendados: [], yaEstaban: 2 });
  });

  it('una cuota agendada se ve pagada cuando se anota en Finanzas', () => {
    agendarCuotas(db, { tipo: 'egreso', concepto: 'Mercado Crédito' }, NOW);
    expect(findEvento(db, 'E1')?.cuota?.pagada).toBe(false);
    createMovimiento(db, { tipo: 'egreso', monto: 2500000, categoria: 'mercado crédito cuota 3', fecha: '2026-12-03' }, NOW);
    expect(findEvento(db, 'E1')?.cuota?.pagada).toBe(true);
  });

  it('sin total, agenda solo la próxima; sin plan, avisa que no hay', () => {
    createMovimiento(db, { tipo: 'egreso', monto: 100, categoria: 'tele cuota 2', fecha: '2026-11-10' }, NOW);
    expect(agendarCuotas(db, { tipo: 'egreso', concepto: 'tele' }, NOW).agendados.map((e) => e.titulo)).toEqual(['tele cuota 3']);
    expect(() => agendarCuotas(db, { tipo: 'egreso', concepto: 'nada' }, NOW)).toThrow(NotFoundError);
  });
});

describe('avisos', () => {
  const textos = (now: Date) => avisosPendientes(db, now).map((a) => a.texto);
  const mandar = (now: Date) =>
    avisosPendientes(db, now).map((a) => {
      a.marcar();
      return a.texto;
    });

  it('3 días antes, desde las 9; una sola vez', () => {
    evento('2026-12-19', 'cenar con papá', { hora: '21:30', mensaje: 'acordate de comprar papas', aviso: '3' });
    expect(textos(at('2026-12-16', '08:59'))).toEqual([]);
    expect(mandar(at('2026-12-16', '09:00'))).toEqual([
      '🔔 En 3 días (sábado 19/12, 21:30): cenar con papá\n💬 acordate de comprar papas',
    ]);
    expect(textos(at('2026-12-16', '09:01'))).toEqual([]);
  });

  it('con 7: a los 7 y a los 3 días; si el núcleo estuvo apagado, avisa al volver con los días que faltan', () => {
    evento('2026-12-19', 'turno médico', { aviso: '7' });
    expect(mandar(at('2026-12-12', '09:00'))).toEqual(['🔔 En 7 días (sábado 19/12): turno médico']);
    // Apagado el 16: avisa el 17 con los días que faltan de verdad.
    expect(mandar(at('2026-12-17', '10:00'))).toEqual(['🔔 En 2 días (sábado 19/12): turno médico']);
  });

  it('si ya toca el de 3 días, el de 7 no se manda; lo agendado tarde no se avisa tarde', () => {
    evento('2026-12-19', 'turno', { aviso: '7' });
    expect(mandar(at('2026-12-16', '09:00'))).toEqual(['🔔 En 3 días (sábado 19/12): turno']);
    // Agendado (19/11) cuando faltaba menos de 3 días: no avisa enseguida.
    evento('2026-11-20', 'mañana', { aviso: '3' });
    expect(textos(at('2026-11-19', '15:00')).filter((t) => t.includes('mañana'))).toEqual([]);
  });

  it('las cuotas del mismo día van juntas como pago de cuotas; las pagadas no se avisan', () => {
    createMovimiento(db, { tipo: 'egreso', monto: 2500000, categoria: 'Mercado Crédito cuota 1 de 3', fecha: '2026-11-05' }, NOW);
    createMovimiento(db, { tipo: 'egreso', monto: 4000000, categoria: 'celular cuota 4 de 12', fecha: '2026-11-05' }, NOW);
    agendarCuotas(db, { tipo: 'egreso', concepto: 'Mercado Crédito' }, NOW);
    agendarCuotas(db, { tipo: 'egreso', concepto: 'celular' }, NOW);
    expect(mandar(at('2026-12-02', '09:00'))).toEqual([
      '🔔 En 3 días (sábado 05/12): pago de cuotas\n• Mercado Crédito cuota 2 de 3 · $ 25.000\n• celular cuota 5 de 12 · $ 40.000',
    ]);

    // En enero, la de Mercado Crédito ya está pagada: solo queda la del celular, con su nombre.
    createMovimiento(db, { tipo: 'egreso', monto: 2500000, categoria: 'Mercado Crédito cuota 3', fecha: '2026-12-30' }, NOW);
    expect(mandar(at('2027-01-02', '09:00'))).toEqual(['🔔 En 3 días (martes 05/01): celular cuota 6 de 12 · $ 40.000']);
  });

  it('resumen de la mañana: desde las 7, una vez, solo si hoy hay algo', () => {
    expect(mandar(at('2026-12-18', '07:00'))).toEqual([]);
    evento('2026-12-19', 'cenar con papá', { hora: '21:30', mensaje: 'acordate de comprar papas' });
    evento('2026-12-19', 'pagar la luz');
    expect(textos(at('2026-12-19', '06:59'))).toEqual([]);
    expect(mandar(at('2026-12-19', '07:00'))).toEqual([
      '☀️ ¡Buen día! Hoy, sábado 19/12:\n• pagar la luz\n• 21:30 cenar con papá\n  💬 acordate de comprar papas',
    ]);
    expect(textos(at('2026-12-19', '07:01'))).toEqual([]);
  });
});
