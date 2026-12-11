import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../../api/testing.ts';
import { listAttachments } from '../../records/service.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.cleanup());

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url: `/areas/trabajo${url}`, headers: t.headers, ...(payload ? { payload } : {}) });

const subir = (code: string, body: Buffer, type: string) =>
  t.app.inject({ method: 'POST', url: `/registros/${code}/fotos`, headers: { ...t.headers, 'content-type': type }, payload: body });

describe('API de Trabajo', () => {
  it('pide token', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/areas/trabajo/trabajos' })).statusCode).toBe(401);
  });

  it('herramientas: crear, separar tengo/faltan, conseguir, editar y borrar', async () => {
    const created = await call('POST', '/herramientas', { nombre: 'detector de fugas', estado: 'falta', usos: 'buscar pérdidas' });
    expect(created.statusCode).toBe(201);
    expect(created.json().herramienta).toMatchObject({ code: 'T1', estado: 'falta' });
    await call('POST', '/herramientas', { nombre: 'pinza' });
    expect((await call('GET', '/herramientas')).json()).toMatchObject({ tengo: [{ code: 'T2' }], faltan: [{ code: 'T1' }] });

    expect((await call('POST', '/herramientas/t1/conseguida')).json().herramienta.estado).toBe('tengo');
    expect((await call('PATCH', '/herramientas/T1', { nota: 'marca X' })).json().herramienta.nota).toBe('marca X');
    const duplicada = await call('POST', '/herramientas', { nombre: 'PINZA' });
    expect(duplicada.statusCode).toBe(400);
    expect(duplicada.json().campos.nombre).toContain('ya está anotada como T2');
    expect((await call('DELETE', '/herramientas/T1')).statusCode).toBe(204);
    expect((await call('GET', '/herramientas/T1')).statusCode).toBe(404);
  });

  it('procedimientos: el paso a paso se guarda limpio y se busca', async () => {
    const created = await call('POST', '/procedimientos', { titulo: 'Purgar un calefactor', pasos: '1. cerrar el gas\n2. purgar' });
    expect(created.json().procedimiento).toMatchObject({ code: 'T1', pasos: 'cerrar el gas\npurgar' });
    expect((await call('GET', '/procedimientos?buscar=purgar')).json().procedimientos).toHaveLength(1);
    expect((await call('GET', '/procedimientos?buscar=termotanque')).json().procedimientos).toHaveLength(0);
    expect((await call('PATCH', '/procedimientos/T1', { detalles: 'con el piloto apagado' })).json().procedimiento.detalles).toBe('con el piloto apagado');
    expect((await call('DELETE', '/procedimientos/T1')).statusCode).toBe(204);
  });

  it('clientes y trabajos: cliente al vuelo, el detalle con sus trabajos, y borrar con fotos y videos', async () => {
    const created = await call('POST', '/trabajos', { trabajo: 'cambio de flexible', cliente: 'Juan Gómez', comentarios: 'pérdida en la cocina' });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      trabajo: { code: 'T2', cliente: 'Juan Gómez (T1)', clienteCode: 'T1', fecha: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
      clienteNuevo: { code: 'T1', nombre: 'Juan', apellido: 'Gómez' },
    });
    await call('PATCH', '/clientes/T1', { direccion: 'Mitre 1234' });
    expect((await call('GET', '/clientes?buscar=mitre')).json().clientes).toMatchObject([{ code: 'T1', trabajos: 1 }]);
    expect((await call('GET', '/clientes/T1')).json()).toMatchObject({ cliente: { code: 'T1' }, trabajos: [{ code: 'T2' }] });

    // Una foto y un video, por la misma ruta.
    expect((await subir('T2', Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg')).statusCode).toBe(201);
    const video = await subir('T2', Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]), 'video/mp4');
    expect(video.statusCode).toBe(201);
    expect(video.json().foto).toMatchObject({ recordCode: 'T2', mime: 'video/mp4' });
    const { trabajos } = (await call('GET', '/trabajos?cliente=T1')).json();
    expect(trabajos[0].fotos.map((f: { mime: string }) => f.mime)).toEqual(['image/jpeg', 'video/mp4']);
    const archivo = listAttachments(t.ctx.db, 'T2')[1]!.filePath;
    expect(archivo).toMatch(/^\d{4}-\d{2}\/T2_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.mp4$/);
    const servido = await t.app.inject({ method: 'GET', url: `/fotos/${video.json().foto.id}`, headers: t.headers });
    expect(servido.headers['content-type']).toBe('video/mp4');

    expect((await call('DELETE', '/trabajos/T2')).statusCode).toBe(204);
    expect(listAttachments(t.ctx.db, 'T2')).toEqual([]);
    expect((await call('GET', '/clientes/T1')).json().trabajos).toEqual([]);
  });

  it('errores por campo: cliente ambiguo, filtros inválidos', async () => {
    await call('POST', '/clientes', { nombre: 'Juan', apellido: 'Gómez' });
    await call('POST', '/clientes', { nombre: 'Ana', apellido: 'Gómez' });
    const res = await call('POST', '/trabajos', { trabajo: 'x', cliente: 'Gómez' });
    expect(res.statusCode).toBe(400);
    expect(res.json().campos.cliente).toContain('hay 2 clientes');
    expect((await call('GET', '/trabajos?desde=ayer')).statusCode).toBe(400);
    expect((await call('GET', '/trabajos/T9')).statusCode).toBe(404);
  });
});

describe('videos en cualquier registro', () => {
  it('un video de más de 100 MB no entra; una foto, hasta 15 MB', async () => {
    await call('POST', '/herramientas', { nombre: 'pinza' });
    const grande = await subir('T1', Buffer.alloc(100 * 1024 * 1024 + 1), 'video/mp4');
    expect(grande.statusCode).toBe(413);
    expect(grande.json().error).toBe('El video pasa de 100 MB');
    // 20 MB: demasiado para una foto, bien para un video.
    expect((await subir('T1', Buffer.alloc(20 * 1024 * 1024), 'image/jpeg')).json().error).toBe('La foto pasa de 15 MB');
    expect((await subir('T1', Buffer.alloc(20 * 1024 * 1024), 'video/mp4')).statusCode).toBe(201);
    // Otros videos (QuickTime) no.
    expect((await subir('T1', Buffer.from([1, 2, 3]), 'video/quicktime')).json().campos).toEqual({
      foto: 'tiene que ser una foto JPG, PNG o WebP, o un video MP4',
    });
  });
});
