import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../../api/testing.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(() => t.cleanup());

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  t.app.inject({ method, url: `/areas/objetivos${url}`, headers: t.headers, ...(payload ? { payload } : {}) });

describe('API de Objetivos', () => {
  it('pide token', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/areas/objetivos/objetivos' })).statusCode).toBe(401);
  });

  it('crear de plata, sumar, marcar cumplido, volver a en curso, editar y borrar', async () => {
    const created = await call('POST', '/objetivos', { tipo: 'plata', titulo: 'vacaciones', meta: 50000000 });
    expect(created.statusCode).toBe(201);
    expect(created.json().objetivo).toMatchObject({ code: 'O1', tipo: 'plata', meta: 50000000, progreso: 0, cumplido: null });

    expect((await call('POST', '/objetivos/O1/sumar', { monto: 15000000 })).json().objetivo.progreso).toBe(15000000);
    expect((await call('POST', '/objetivos/o1/sumar', { monto: 0 })).statusCode).toBe(400);

    const cumplido = await call('POST', '/objetivos/O1/cumplido');
    expect(cumplido.json().objetivo.cumplido).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await call('GET', '/objetivos')).json()).toMatchObject({ enCurso: [], cumplidos: [{ code: 'O1' }] });

    expect((await call('PATCH', '/objetivos/O1', { cumplido: null, progreso: 20000000 })).json().objetivo).toMatchObject({
      cumplido: null,
      progreso: 20000000,
    });
    expect((await call('GET', '/objetivos/O1')).json().objetivo.progreso).toBe(20000000);

    expect((await call('DELETE', '/objetivos/O1')).statusCode).toBe(204);
    expect((await call('GET', '/objetivos/O1')).statusCode).toBe(404);
  });

  it('errores por campo', async () => {
    const sinMeta = await call('POST', '/objetivos', { tipo: 'plata', titulo: 'auto' });
    expect(sinMeta.statusCode).toBe(400);
    expect(sinMeta.json().campos).toEqual({ meta: 'falta' });
    await call('POST', '/objetivos', { tipo: 'personal', titulo: 'correr 10 km' });
    const personal = await call('POST', '/objetivos/O1/sumar', { monto: 100 });
    expect(personal.statusCode).toBe(400);
    expect(personal.json().campos).toEqual({ objetivo: 'O1 es un objetivo personal: no lleva plata' });
    expect((await call('POST', '/objetivos/O7/cumplido')).statusCode).toBe(404);
  });
});
