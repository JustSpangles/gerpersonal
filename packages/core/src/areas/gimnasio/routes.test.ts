import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../../api/testing.ts';
import { listAttachments } from '../../records/service.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.cleanup());

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url: `/areas/gimnasio${url}`, headers: t.headers, ...(payload ? { payload } : {}) });

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const subirFoto = (code: string) =>
  t.app.inject({ method: 'POST', url: `/registros/${code}/fotos`, headers: { ...t.headers, 'content-type': 'image/jpeg' }, payload: JPG });

describe('API de Gimnasio: ejercicios', () => {
  it('pide token', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/areas/gimnasio/ejercicios' })).statusCode).toBe(401);
  });

  it('crear, ver, editar y borrar', async () => {
    const created = await call('POST', '/ejercicios', { ejercicio: 'press banca', series: '10/8/6', peso: '50/55/60', fecha: '2026-11-20' });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      ejercicio: { code: 'G1', series: '10/8/6', peso: '50/55/60', detalle: [{ repeticiones: 10, peso: 50 }, {}, {}] },
      nuevoRecord: null,
    });

    expect((await call('GET', '/ejercicios/g1')).json()).toMatchObject({ ejercicio: { code: 'G1' } });
    const edited = await call('PATCH', '/ejercicios/G1', { nota: 'me costó' });
    expect(edited.statusCode).toBe(200);
    expect(edited.json().ejercicio).toMatchObject({ nota: 'me costó', series: '10/8/6' });

    expect((await call('DELETE', '/ejercicios/G1')).statusCode).toBe(204);
    const missing = await call('GET', '/ejercicios/G1');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'No existe el ejercicio G1' });
  });

  it('avisa el récord nuevo al crear', async () => {
    await call('POST', '/ejercicios', { ejercicio: 'press banca', series: '8', peso: '50', fecha: '2026-11-20' });
    const created = await call('POST', '/ejercicios', { ejercicio: 'Press Banca', series: '6', peso: '60', fecha: '2026-11-27' });
    expect(created.json().nuevoRecord).toMatchObject({ actual: { code: 'G2', peso: 60 }, anterior: { code: 'G1', peso: 50 } });
  });

  it('errores por campo', async () => {
    const response = await call('POST', '/ejercicios', { ejercicio: 'press banca', series: '10/8/6', peso: '50/55' });
    expect(response.statusCode).toBe(400);
    expect(response.json().campos).toEqual({ peso: 'tiene que ser uno para todas las series o uno por serie (3)' });
  });

  it('listar con filtros, nombres, récords y evolución', async () => {
    await call('POST', '/ejercicios', { ejercicio: 'press banca', series: '10', peso: '50', fecha: '2026-11-20' });
    await call('POST', '/ejercicios', { ejercicio: 'sentadilla', series: '5', peso: '100', fecha: '2026-11-25' });
    await call('POST', '/ejercicios', { ejercicio: 'press banca', series: '8', peso: '55', fecha: '2026-11-27' });

    expect((await call('GET', '/ejercicios')).json().ejercicios.map((e: { code: string }) => e.code)).toEqual(['G3', 'G2', 'G1']);
    const filtered = await call('GET', '/ejercicios?ejercicio=PRESS%20BANCA&desde=2026-11-21&limit=10');
    expect(filtered.json().ejercicios.map((e: { code: string }) => e.code)).toEqual(['G3']);
    expect((await call('GET', '/ejercicios?desde=ayer')).statusCode).toBe(400);

    expect((await call('GET', '/nombres')).json()).toEqual({ nombres: ['press banca', 'sentadilla'] });
    expect((await call('GET', '/records')).json().records).toMatchObject([
      { ejercicio: 'press banca', peso: 55, repeticiones: 8, code: 'G3' },
      { ejercicio: 'sentadilla', peso: 100, repeticiones: 5, code: 'G2' },
    ]);
    expect((await call('GET', '/evolucion?ejercicio=press%20banca')).json()).toMatchObject({
      ejercicio: 'press banca',
      dias: [{ fecha: '2026-11-20', pesoMax: 50 }, { fecha: '2026-11-27', pesoMax: 55 }],
    });
    const sinNombre = await call('GET', '/evolucion');
    expect(sinNombre.statusCode).toBe(400);
    expect(sinNombre.json().campos).toEqual({ ejercicio: 'falta' });
    const repetido = await call('GET', '/evolucion?ejercicio=a&ejercicio=b');
    expect(repetido.statusCode).toBe(400);
    expect(repetido.json().campos).toEqual({ ejercicio: 'tiene que ser un solo nombre' });
  });

  it('borrar un ejercicio borra sus fotos', async () => {
    await call('POST', '/ejercicios', { ejercicio: 'press banca', series: '10', peso: '50' });
    expect((await subirFoto('G1')).statusCode).toBe(201);
    const [foto] = listAttachments(t.ctx.db, 'G1');
    expect((await call('DELETE', '/ejercicios/G1')).statusCode).toBe(204);
    expect(listAttachments(t.ctx.db, 'G1')).toEqual([]);
    expect(existsSync(t.ctx.media.resolve(foto!.filePath))).toBe(false);
  });

  it('un código de otro registro de Gimnasio no es un ejercicio', async () => {
    await call('POST', '/pesos', { peso: 80 });
    expect((await call('GET', '/ejercicios/G1')).statusCode).toBe(404);
    expect((await call('DELETE', '/ejercicios/G1')).statusCode).toBe(404);
  });
});

describe('API de Gimnasio: peso corporal', () => {
  it('crear, listar, editar y borrar', async () => {
    const created = await call('POST', '/pesos', { peso: 80.5, fecha: '2026-11-30' });
    expect(created.statusCode).toBe(201);
    expect(created.json().peso).toMatchObject({ code: 'G1', peso: 80.5, fecha: '2026-11-30' });
    await call('POST', '/pesos', { peso: 82, fecha: '2026-11-01' });

    expect((await call('GET', '/pesos')).json().pesos.map((p: { peso: number }) => p.peso)).toEqual([80.5, 82]);
    expect((await call('GET', '/pesos?desde=2026-11-15')).json().pesos).toHaveLength(1);
    expect((await call('GET', '/pesos/G1')).json().peso.code).toBe('G1');
    expect((await call('PATCH', '/pesos/G1', { peso: 80 })).json().peso.peso).toBe(80);
    expect((await call('DELETE', '/pesos/G1')).statusCode).toBe(204);
    expect((await call('GET', '/pesos/G1')).json()).toEqual({ error: 'No existe el peso G1' });
  });

  it('resumen: el primero, el último y cuántos hay', async () => {
    await call('POST', '/pesos', { peso: 82, fecha: '2026-11-01' });
    await call('POST', '/pesos', { peso: 80.5, fecha: '2026-11-30' });
    expect((await call('GET', '/resumen-peso')).json()).toMatchObject({ primero: { peso: 82 }, ultimo: { peso: 80.5 }, cantidad: 2 });
  });

  it('errores por campo', async () => {
    const response = await call('POST', '/pesos', { peso: 805 });
    expect(response.statusCode).toBe(400);
    expect(response.json().campos).toEqual({ peso: 'tiene que ser 400 o menos' });
  });
});

describe('API de Gimnasio: fotos de progreso', () => {
  it('crear, subir la foto, listar por pose, editar y borrar con la foto', async () => {
    const created = await call('POST', '/progreso', { pose: 'perfil', fecha: '2026-11-20' });
    expect(created.statusCode).toBe(201);
    expect(created.json().progreso).toMatchObject({ code: 'G1', pose: 'perfil', fotos: [] });
    await call('POST', '/progreso', {});
    expect((await subirFoto('G1')).statusCode).toBe(201);

    const [conFoto] = (await call('GET', '/progreso?pose=perfil')).json().progresos;
    expect(conFoto).toMatchObject({ code: 'G1', fotos: [{ id: 1, recordCode: 'G1', mime: 'image/jpeg' }] });
    expect((await call('GET', '/progreso')).json().progresos.map((p: { code: string }) => p.code)).toEqual(['G2', 'G1']);
    expect((await call('GET', '/progreso?pose=costado')).statusCode).toBe(400);

    expect((await call('PATCH', '/progreso/G1', { pose: 'espalda' })).json().progreso.pose).toBe('espalda');
    expect((await call('GET', '/progreso/G1')).json().progreso.fotos).toHaveLength(1);
    expect((await call('DELETE', '/progreso/G1')).statusCode).toBe(204);
    expect(listAttachments(t.ctx.db, 'G1')).toEqual([]);
    expect((await call('GET', '/progreso/G1')).json()).toEqual({ error: 'No existe la foto de progreso G1' });
  });
});
