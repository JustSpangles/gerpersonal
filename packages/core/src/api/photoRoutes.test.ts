import { existsSync, rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { attachPhoto } from '../records/service.ts';
import { createTestApp, type TestApp } from './testing.ts';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
let t: TestApp;

beforeEach(async () => {
  t = await createTestApp();
  const created = await t.app.inject({
    method: 'POST',
    url: '/areas/finanzas/movimientos',
    headers: t.headers,
    payload: { tipo: 'egreso', monto: 150000, categoria: 'comida' },
  });
  expect(created.json().movimiento.code).toBe('F1');
});

afterEach(() => t.cleanup());

const subir = (code: string, body: Buffer | string, type = 'image/jpeg') =>
  t.app.inject({ method: 'POST', url: `/registros/${code}/fotos`, headers: { ...t.headers, 'content-type': type }, payload: body });
const get = (url: string) => t.app.inject({ method: 'GET', url, headers: t.headers });

describe('fotos de cualquier registro', () => {
  it('subir, listar, bajar y borrar', async () => {
    const uploaded = await subir('f1', JPG);
    expect(uploaded.statusCode).toBe(201);
    const { foto } = uploaded.json();
    expect(foto).toEqual({ id: 1, recordCode: 'F1', mime: 'image/jpeg', createdAt: expect.any(String) });

    expect((await get('/registros/F1/fotos')).json()).toEqual({ fotos: [foto] });

    const file = await get('/fotos/1');
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('image/jpeg');
    expect(file.headers['cache-control']).toBe('private, no-cache');
    expect(file.rawPayload).toEqual(JPG);

    // El navegador la guarda y pregunta si cambió: el ETag es la ruta del archivo, que no se repite.
    const etag = file.headers.etag as string;
    expect(etag).toMatch(/^"2\d{3}-\d{2}\/F1_.+\.jpg"$/);
    const again = await t.app.inject({ method: 'GET', url: '/fotos/1', headers: { ...t.headers, 'if-none-match': etag } });
    expect(again.statusCode).toBe(304);
    expect(again.rawPayload.length).toBe(0);

    const [attachment] = t.ctx.db.prepare('SELECT file_path FROM attachments').all() as { file_path: string }[];
    const path = t.ctx.media.resolve(attachment!.file_path);
    expect((await t.app.inject({ method: 'DELETE', url: '/fotos/1', headers: t.headers })).statusCode).toBe(204);
    expect(existsSync(path)).toBe(false);
    const missing = await get('/fotos/1');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'No existe la foto 1' });
    expect((await get('/registros/F1/fotos')).json()).toEqual({ fotos: [] });
  });

  it('acepta PNG y WebP', async () => {
    expect((await subir('F1', Buffer.from([1, 2]), 'image/png')).json().foto.mime).toBe('image/png');
    expect((await subir('F1', Buffer.from([1, 2]), 'image/webp')).json().foto.mime).toBe('image/webp');
  });

  it('rechaza lo que no es una foto, con el error en castellano', async () => {
    for (const [body, type] of [
      ['hola', 'text/plain'],
      ['{"a":1}', 'application/json'],
      [Buffer.from([1, 2]), 'image/gif'],
    ] as const) {
      const response = await subir('F1', body, type);
      expect(response.statusCode).toBe(400);
      expect(response.json().campos).toEqual({ foto: 'tiene que ser una foto JPG, PNG o WebP, o un video MP4' });
    }
    expect((await get('/registros/F1/fotos')).json()).toEqual({ fotos: [] });
  });

  it('una foto de más de 15 MB no entra', async () => {
    const response = await subir('F1', Buffer.alloc(15 * 1024 * 1024 + 1));
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({ error: 'La foto pasa de 15 MB' });
  });

  it('el registro tiene que existir', async () => {
    const upload = await subir('F99', JPG);
    expect(upload.statusCode).toBe(404);
    expect(upload.json()).toEqual({ error: 'No existe el registro F99' });
    expect((await get('/registros/F99/fotos')).statusCode).toBe(404);
  });

  it('si el archivo ya no está en el disco, 404 en vez de un error interno', async () => {
    const photo = attachPhoto(t.ctx, 'F1', { data: JPG, mime: 'image/jpeg' });
    rmSync(t.ctx.media.resolve(photo.filePath));
    const response = await get(`/fotos/${photo.id}`);
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: `No se encontró el archivo de la foto ${photo.id}` });
  });

  it('un id que no es un número no existe', async () => {
    expect((await get('/fotos/abc')).json()).toEqual({ error: 'No existe la foto abc' });
  });

  it('pide token', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/registros/F1/fotos' })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'GET', url: '/fotos/1' })).statusCode).toBe(401);
  });

  it('al borrar el registro se borran sus fotos', async () => {
    await subir('F1', JPG);
    expect((await t.app.inject({ method: 'DELETE', url: '/areas/finanzas/movimientos/F1', headers: t.headers })).statusCode).toBe(204);
    expect((await get('/registros/F1/fotos')).statusCode).toBe(404);
    expect(t.ctx.db.prepare('SELECT COUNT(*) AS n FROM attachments').get()).toEqual({ n: 0 });
  });
});
