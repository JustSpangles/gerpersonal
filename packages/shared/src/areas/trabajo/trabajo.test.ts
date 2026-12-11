import { describe, expect, it } from 'vitest';
import { mediaProblem } from '../../api.ts';
import { loadAreaRegistry } from '../../node.ts';
import { parseCommandArgs } from '../../commands.ts';
import { clienteDesdeTexto, codigoEnTexto, coincideCliente, etiquetaCliente, nombreCliente } from './clientes.ts';
import { herramientasDe, normalizarPasos, pasosDe } from './procedimientos.ts';

const NOW = new Date('2026-12-09T15:00:00Z');
const trabajo = (await loadAreaRegistry()).get('trabajo')!;
const comando = (id: string) => trabajo.commands.find((c) => c.id === id)!;

describe('clientes', () => {
  it('nombre, etiqueta y el código escrito', () => {
    const juan = { code: 'T3', nombre: 'Juan', apellido: 'Gómez' };
    expect(nombreCliente(juan)).toBe('Juan Gómez');
    expect(nombreCliente({ nombre: 'Doña Rosa', apellido: null })).toBe('Doña Rosa');
    expect(etiquetaCliente(juan)).toBe('Juan Gómez (T3)');
    expect(codigoEnTexto('t3')).toBe('T3');
    expect(codigoEnTexto('Juan Gómez (T3)')).toBe('T3');
    expect(codigoEnTexto(' Juan Gómez ( t3 ) ')).toBe('T3');
    expect(codigoEnTexto('Juan Gómez')).toBeNull();
    expect(codigoEnTexto('T3 Gómez')).toBeNull();
  });

  it('un cliente nuevo desde lo escrito: la primera palabra es el nombre', () => {
    expect(clienteDesdeTexto('  Juan   Carlos Gómez ')).toEqual({ nombre: 'Juan', apellido: 'Carlos Gómez' });
    expect(clienteDesdeTexto('Rosa')).toEqual({ nombre: 'Rosa', apellido: null });
  });

  it('buscar sin mayúsculas ni tildes, en nombre, dirección y teléfono', () => {
    const c = { nombre: 'José', apellido: 'Álvarez', direccion: 'Av. Mitre 1234', telefono: '11 5555-1234' };
    expect(coincideCliente(c, 'jose alvarez')).toBe(true);
    expect(coincideCliente(c, 'MITRE')).toBe(true);
    expect(coincideCliente(c, '5555')).toBe(true);
    expect(coincideCliente(c, 'gomez')).toBe(false);
    expect(coincideCliente(c, '')).toBe(true);
  });
});

describe('procedimientos', () => {
  it('el paso a paso limpio, y las herramientas separadas', () => {
    expect(normalizarPasos('1. cerrar\n\n2. abrir ')).toBe('cerrar\nabrir');
    expect(normalizarPasos('')).toBeNull();
    expect(pasosDe({ pasos: 'cerrar\nabrir' })).toEqual(['cerrar', 'abrir']);
    expect(herramientasDe({ herramientas: 'llave Stillson, detector de fugas; pinza\n' })).toEqual(['llave Stillson', 'detector de fugas', 'pinza']);
    expect(herramientasDe({ herramientas: null })).toEqual([]);
  });
});

describe('comandos del bot', () => {
  it('trabajo: la fecha se puede saltear', () => {
    expect(parseCommandArgs(comando('trabajo'), 'purga - Gómez - pérdida', NOW)).toEqual({
      ok: true,
      values: { trabajo: 'purga', cliente: 'Gómez', comentarios: 'pérdida' },
    });
    expect(parseCommandArgs(comando('trabajo'), 'purga - ayer - Gómez', NOW)).toEqual({
      ok: true,
      values: { trabajo: 'purga', fecha: '2026-12-08', cliente: 'Gómez' },
    });
    expect(parseCommandArgs(comando('trabajo'), 'purga - 31/02 - Gómez', NOW)).toMatchObject({ ok: false, errors: { fecha: expect.any(String) } });
  });

  it('herramienta y me falta fijan el estado', () => {
    expect(parseCommandArgs(comando('herramienta'), 'pinza - cortar', NOW)).toEqual({ ok: true, values: { estado: 'tengo', nombre: 'pinza', usos: 'cortar' } });
    expect(parseCommandArgs(comando('falta'), 'soldadora', NOW)).toEqual({ ok: true, values: { estado: 'falta', nombre: 'soldadora' } });
  });
});

describe('mediaProblem', () => {
  it('fotos hasta 15 MB, videos MP4 hasta 100 MB, y nada más', () => {
    expect(mediaProblem({ type: 'image/jpeg', size: 15 * 1024 * 1024 })).toBeNull();
    expect(mediaProblem({ type: 'image/png', size: 15 * 1024 * 1024 + 1 })).toBe('La foto pasa de 15 MB.');
    expect(mediaProblem({ type: 'video/mp4', size: 100 * 1024 * 1024 })).toBeNull();
    expect(mediaProblem({ type: 'video/mp4', size: 100 * 1024 * 1024 + 1 })).toBe('El video pasa de 100 MB.');
    expect(mediaProblem({ type: 'video/quicktime', size: 1 })).toBe('Tiene que ser una foto JPG, PNG o WebP, o un video MP4.');
    expect(mediaProblem({ type: 'image/gif', size: 1 })).toBe('Tiene que ser una foto JPG, PNG o WebP, o un video MP4.');
    expect(mediaProblem({ type: 'constructor', size: 1 })).not.toBeNull();
  });
});
