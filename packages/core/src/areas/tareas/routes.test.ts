import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../../api/testing.ts';
import { attachPhoto, listAttachments } from '../../records/service.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.cleanup());

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url: `/areas/tareas${url}`, headers: t.headers, ...(payload ? { payload } : {}) });

describe('API de Tareas', () => {
  it('pide token', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/areas/tareas/tareas' })).statusCode).toBe(401);
  });

  it('crear, ver, editar, marcar hecha, volver a pendiente y borrar', async () => {
    const created = await call('POST', '/tareas', { titulo: 'comprar cables', limite: '2099-12-20' });
    expect(created.statusCode).toBe(201);
    expect(created.json().tarea).toMatchObject({ code: 'A1', titulo: 'comprar cables', limite: '2099-12-20', hecha: null });

    expect((await call('GET', '/tareas/a1')).json().tarea.code).toBe('A1');
    expect((await call('PATCH', '/tareas/A1', { nota: 'de 2,5 mm' })).json().tarea).toMatchObject({ nota: 'de 2,5 mm' });

    const hecha = await call('POST', '/tareas/A1/hecha');
    expect(hecha.statusCode).toBe(200);
    expect(hecha.json().tarea.hecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await call('GET', '/tareas')).json()).toMatchObject({ pendientes: [], hechas: [{ code: 'A1' }] });

    expect((await call('PATCH', '/tareas/A1', { hecha: null })).json().tarea.hecha).toBeNull();
    expect((await call('GET', '/tareas')).json()).toMatchObject({ pendientes: [{ code: 'A1' }], hechas: [] });

    attachPhoto(t.ctx, 'A1', { data: new Uint8Array([0xff, 0xd8, 0xff]), mime: 'image/jpeg' });
    expect((await call('DELETE', '/tareas/A1')).statusCode).toBe(204);
    expect(listAttachments(t.ctx.db, 'A1')).toEqual([]);
    expect((await call('GET', '/tareas/A1')).statusCode).toBe(404);
  });

  it('errores por campo', async () => {
    const res = await call('POST', '/tareas', { titulo: '', limite: 'mañana' });
    expect(res.statusCode).toBe(400);
    expect(res.json().campos).toMatchObject({ titulo: expect.any(String), limite: expect.any(String) });
    expect((await call('POST', '/tareas/A9/hecha')).statusCode).toBe(404);
  });
});
