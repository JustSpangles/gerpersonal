import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../db/database.ts';
import { createTestDb } from '../../db/testing.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import {
  conseguirHerramienta,
  createCliente,
  createHerramienta,
  createProcedimiento,
  createTrabajo,
  deleteCliente,
  deleteHerramienta,
  findCliente,
  findHerramienta,
  findProcedimiento,
  findTrabajo,
  getClienteDetalle,
  listClientes,
  listHerramientas,
  listProcedimientos,
  listTrabajos,
  resolverCliente,
  updateCliente,
  updateHerramienta,
  updateProcedimiento,
  updateTrabajo,
} from './service.ts';

// Miércoles 09/12/2026 12:00 en Buenos Aires.
const NOW = new Date('2026-12-09T15:00:00Z');
let db: Db;

beforeEach(() => {
  db = createTestDb();
});

describe('herramientas', () => {
  it('crea con código T, la tengo por defecto, y las lista separadas y por nombre', () => {
    expect(createHerramienta(db, { nombre: 'Llave Stillson', usos: 'cañerías y uniones' }, NOW)).toMatchObject({
      code: 'T1',
      nombre: 'Llave Stillson',
      estado: 'tengo',
      usos: 'cañerías y uniones',
      nota: null,
    });
    createHerramienta(db, { nombre: 'detector de fugas', estado: 'falta' }, NOW);
    createHerramienta(db, { nombre: 'Árbol de llaves', estado: 'tengo' }, NOW);
    const { tengo, faltan } = listHerramientas(db);
    expect(tengo.map((h) => h.nombre)).toEqual(['Árbol de llaves', 'Llave Stillson']);
    expect(faltan.map((h) => h.code)).toEqual(['T2']);
  });

  it('no deja anotar dos veces la misma (sin mayúsculas ni tildes) y no gasta el código', () => {
    createHerramienta(db, { nombre: 'Detector de fugas', estado: 'falta' }, NOW);
    expect(() => createHerramienta(db, { nombre: 'detector de  FUGAS' }, NOW)).toThrow(
      expect.objectContaining({ fields: { nombre: 'ya está anotada como T1 (te falta). Si la conseguiste: conseguí T1' } }),
    );
    expect(createHerramienta(db, { nombre: 'pinza' }, NOW).code).toBe('T2');
    expect(() => updateHerramienta(db, 'T2', { nombre: 'detector de fugas' }, NOW)).toThrow(ValidationError);
    expect(updateHerramienta(db, 'T2', { nombre: 'Pinza' }, NOW).nombre).toBe('Pinza');
  });

  it('conseguí: por código, número, nombre entero o parte del nombre (si es una sola de las que faltan)', () => {
    createHerramienta(db, { nombre: 'detector de fugas', estado: 'falta' }, NOW);
    createHerramienta(db, { nombre: 'llave de 14', estado: 'falta' }, NOW);
    createHerramienta(db, { nombre: 'llave de 18', estado: 'falta' }, NOW);

    expect(conseguirHerramienta(db, 'detector', NOW)).toMatchObject({ herramienta: { code: 'T1', estado: 'tengo' }, yaLaTenia: false });
    expect(conseguirHerramienta(db, 'Detector de Fugas', NOW).yaLaTenia).toBe(true);
    expect(() => conseguirHerramienta(db, 'llave', NOW)).toThrow(
      expect.objectContaining({ fields: { herramienta: 'hay 2 que dicen «llave»: T2 llave de 14, T3 llave de 18. Escribí el código' } }),
    );
    expect(conseguirHerramienta(db, '3', NOW).herramienta.code).toBe('T3');
    expect(conseguirHerramienta(db, 't2', NOW).herramienta.estado).toBe('tengo');
    expect(() => conseguirHerramienta(db, 'soldadora', NOW)).toThrow(NotFoundError);
    expect(() => conseguirHerramienta(db, 'T9', NOW)).toThrow('No existe la herramienta T9');
  });

  it('se edita y se borra; el código no se reutiliza', () => {
    createHerramienta(db, { nombre: 'pinza' }, NOW);
    expect(updateHerramienta(db, 'T1', { estado: 'falta', nota: 'se rompió' }, NOW)).toMatchObject({ estado: 'falta', nota: 'se rompió' });
    expect(deleteHerramienta(db, 'T1').nombre).toBe('pinza');
    expect(findHerramienta(db, 'T1')).toBeNull();
    expect(createHerramienta(db, { nombre: 'pinza' }, NOW).code).toBe('T2');
  });
});

describe('procedimientos', () => {
  it('guarda el paso a paso sin numeración ni renglones vacíos', () => {
    const p = createProcedimiento(
      db,
      { titulo: 'Purgar un calefactor', pasos: '1. Cerrar el gas\n\n2) Sacar el frente\r\n- Purgar\n• Probar con espuma', herramientas: 'llave Stillson' },
      NOW,
    );
    expect(p).toMatchObject({ code: 'T1', pasos: 'Cerrar el gas\nSacar el frente\nPurgar\nProbar con espuma', detalles: null });
    // Solo viñetas: no queda ningún paso.
    expect(updateProcedimiento(db, 'T1', { pasos: '-\n•' }, NOW).pasos).toBeNull();
    expect(updateProcedimiento(db, 'T1', { pasos: null }, NOW).pasos).toBeNull();
  });

  it('lista por título y busca en el título, los detalles, los pasos y las herramientas', () => {
    createProcedimiento(db, { titulo: 'Purgar un calefactor', pasos: 'cerrar el gas' }, NOW);
    createProcedimiento(db, { titulo: 'Cambiar un flexible', detalles: 'cocina o calefón', herramientas: 'llave francesa' }, NOW);
    expect(listProcedimientos(db).map((p) => p.code)).toEqual(['T2', 'T1']);
    expect(listProcedimientos(db, 'CALEFON').map((p) => p.code)).toEqual(['T2']);
    expect(listProcedimientos(db, 'gas').map((p) => p.code)).toEqual(['T1']);
    expect(listProcedimientos(db, 'francesa').map((p) => p.code)).toEqual(['T2']);
    expect(findProcedimiento(db, 'T3')).toBeNull();
  });

  it('valida el largo de los pasos', () => {
    expect(() => createProcedimiento(db, { titulo: 'x', pasos: 'a'.repeat(10_001) }, NOW)).toThrow(ValidationError);
    expect(createProcedimiento(db, { titulo: 'x', pasos: 'a'.repeat(9_000) }, NOW).code).toBe('T1');
  });
});

describe('clientes', () => {
  it('crea, lista por apellido y busca por nombre, dirección o teléfono', () => {
    expect(createCliente(db, { nombre: 'Juan', apellido: 'Gómez', direccion: 'Mitre 1234', telefono: '11 5555-1234' }, NOW)).toMatchObject({
      code: 'T1',
      trabajos: 0,
      ultimoTrabajo: null,
    });
    createCliente(db, { nombre: 'Ana', apellido: 'Álvarez' }, NOW);
    createCliente(db, { nombre: 'Doña Rosa', direccion: 'Belgrano 50' }, NOW);
    expect(listClientes(db).map((c) => c.code)).toEqual(['T2', 'T3', 'T1']);
    expect(listClientes(db, 'gomez').map((c) => c.code)).toEqual(['T1']);
    expect(listClientes(db, 'belgrano').map((c) => c.code)).toEqual(['T3']);
    expect(listClientes(db, '5555').map((c) => c.code)).toEqual(['T1']);
    expect(updateCliente(db, 'T3', { apellido: 'Pérez' }, NOW).apellido).toBe('Pérez');
  });

  it('resolver el cliente de un trabajo: código, nombre entero, apellido o nombre; si no hay, uno nuevo', () => {
    createCliente(db, { nombre: 'Juan', apellido: 'Gómez' }, NOW);
    createCliente(db, { nombre: 'Ana', apellido: 'Gómez' }, NOW);
    createCliente(db, { nombre: 'Rosa' }, NOW);
    createHerramienta(db, { nombre: 'pinza' }, NOW);

    expect(resolverCliente(db, 't1', NOW)).toMatchObject({ cliente: { code: 'T1' }, nuevo: false });
    expect(resolverCliente(db, 'Ana Gómez (T2)', NOW).cliente.code).toBe('T2');
    expect(resolverCliente(db, 'juan gomez', NOW).cliente.code).toBe('T1');
    expect(resolverCliente(db, 'ROSA', NOW).cliente.code).toBe('T3');
    expect(() => resolverCliente(db, 'Gómez', NOW)).toThrow(
      expect.objectContaining({ fields: { cliente: 'hay 2 clientes «Gómez»: T2 Ana Gómez, T1 Juan Gómez. Escribí el código' } }),
    );
    expect(() => resolverCliente(db, 'T4', NOW)).toThrow(expect.objectContaining({ fields: { cliente: 'T4 no es un cliente' } }));
    expect(() => resolverCliente(db, 'F4', NOW)).toThrow(expect.objectContaining({ fields: { cliente: 'F4 no es un cliente' } }));
    expect(() => resolverCliente(db, 'T99', NOW)).toThrow(expect.objectContaining({ fields: { cliente: 'no existe el cliente T99' } }));

    const nuevo = resolverCliente(db, 'María José Pérez', NOW);
    expect(nuevo).toMatchObject({ nuevo: true, cliente: { code: 'T5', nombre: 'María', apellido: 'José Pérez' } });
  });

  it('al borrar un cliente, sus trabajos quedan sin cliente', () => {
    createCliente(db, { nombre: 'Juan', apellido: 'Gómez' }, NOW);
    createTrabajo(db, { trabajo: 'cambio de flexible', cliente: 'T1' }, NOW);
    expect(deleteCliente(db, 'T1').trabajos).toBe(1);
    expect(findCliente(db, 'T1')).toBeNull();
    expect(findTrabajo(db, 'T2')).toMatchObject({ cliente: null, clienteCode: null });
  });
});

describe('historial', () => {
  it('crea con fecha de hoy por defecto y el cliente elegido; el cliente cuenta sus trabajos', () => {
    createCliente(db, { nombre: 'Juan', apellido: 'Gómez' }, NOW);
    const { trabajo, clienteNuevo } = createTrabajo(db, { trabajo: 'cambio de flexible', cliente: 'Gómez', comentarios: 'pérdida' }, NOW);
    expect(clienteNuevo).toBeUndefined();
    expect(trabajo).toMatchObject({
      code: 'T2',
      fecha: '2026-12-09',
      trabajo: 'cambio de flexible',
      cliente: 'Juan Gómez (T1)',
      clienteCode: 'T1',
      comentarios: 'pérdida',
      fotos: [],
    });
    createTrabajo(db, { trabajo: 'revisión', fecha: '2026-11-20', cliente: 'T1' }, NOW);
    expect(findCliente(db, 'T1')).toMatchObject({ trabajos: 2, ultimoTrabajo: '2026-12-09' });
    expect(getClienteDetalle(db, 'T1').trabajos.map((t) => t.code)).toEqual(['T2', 'T3']);
  });

  it('un cliente que no está se anota al vuelo, antes que el trabajo', () => {
    const { trabajo, clienteNuevo } = createTrabajo(db, { trabajo: 'instalación de calefactor', cliente: 'Ana Pérez' }, NOW);
    expect(clienteNuevo).toMatchObject({ code: 'T1', nombre: 'Ana', apellido: 'Pérez' });
    expect(trabajo).toMatchObject({ code: 'T2', cliente: 'Ana Pérez (T1)' });
  });

  it('si el cliente es ambiguo no guarda nada (ni gasta códigos)', () => {
    createCliente(db, { nombre: 'Juan', apellido: 'Gómez' }, NOW);
    createCliente(db, { nombre: 'Ana', apellido: 'Gómez' }, NOW);
    expect(() => createTrabajo(db, { trabajo: 'x', cliente: 'Gómez' }, NOW)).toThrow(ValidationError);
    expect(createTrabajo(db, { trabajo: 'x' }, NOW).trabajo).toMatchObject({ code: 'T3', cliente: null });
  });

  it('lista del más nuevo al más viejo, con filtros', () => {
    createCliente(db, { nombre: 'Juan', apellido: 'Gómez' }, NOW);
    createTrabajo(db, { trabajo: 'revisión anual', fecha: '2026-11-01', cliente: 'T1' }, NOW);
    createTrabajo(db, { trabajo: 'cambio de flexible', fecha: '2026-12-05', comentarios: 'cocina' }, NOW);
    createTrabajo(db, { trabajo: 'purga', fecha: '2026-12-05', cliente: 'T1' }, NOW);
    expect(listTrabajos(db).map((t) => t.code)).toEqual(['T4', 'T3', 'T2']);
    expect(listTrabajos(db, { cliente: 't1' }).map((t) => t.code)).toEqual(['T4', 'T2']);
    expect(listTrabajos(db, { buscar: 'GOMEZ' }).map((t) => t.code)).toEqual(['T4', 'T2']);
    expect(listTrabajos(db, { buscar: 'cocina' }).map((t) => t.code)).toEqual(['T3']);
    expect(listTrabajos(db, { desde: '2026-12-01', limit: 1 }).map((t) => t.code)).toEqual(['T4']);
    expect(() => listTrabajos(db, { desde: 'ayer' })).toThrow(ValidationError);
  });

  it('editar: cambia el cliente (o lo saca) y la fecha', () => {
    createCliente(db, { nombre: 'Juan', apellido: 'Gómez' }, NOW);
    createTrabajo(db, { trabajo: 'purga', cliente: 'T1' }, NOW);
    expect(updateTrabajo(db, 'T2', { cliente: null }, NOW).trabajo.cliente).toBeNull();
    const conNuevo = updateTrabajo(db, 'T2', { cliente: 'Rosa', fecha: '2026-12-01' }, NOW);
    expect(conNuevo.clienteNuevo).toMatchObject({ code: 'T3', nombre: 'Rosa', apellido: null });
    expect(conNuevo.trabajo).toMatchObject({ cliente: 'Rosa (T3)', fecha: '2026-12-01' });
    expect(() => updateTrabajo(db, 'T2', { trabajo: '' }, NOW)).toThrow(ValidationError);
    expect(() => updateTrabajo(db, 'T1', { trabajo: 'x' }, NOW)).toThrow('No existe el trabajo T1');
  });
});
