import { randomUUID } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadAreaRegistry } from '@ger/shared/node';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../db/testing.ts';
import { SQLITE_HEADER } from '../db/snapshot.ts';
import { buildRecordsRegistry, loadAreaRecords } from '../records/areaRecords.ts';
import { createMediaStore } from '../records/media.ts';
import { attachPhoto, createRecord, type RecordsContext } from '../records/service.ts';
import { loadAreaRoutes } from './areaRoutes.ts';
import { buildServer } from './server.ts';
import { TEST_TOKEN } from './testing.ts';

const areas = await loadAreaRegistry();
const handlers = await loadAreaRecords();
const areaRoutes = await loadAreaRoutes();

const NOW = new Date('2026-11-19T16:30:00Z');
const JPG = { data: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), mime: 'image/jpeg' };
const headers = { authorization: `Bearer ${TEST_TOKEN}` };

// Una carpeta de datos como la del núcleo: app.db, media/, whatsapp/ y config.json al lado.
let dataDir: string;
let ctx: RecordsContext;
let app: FastifyInstance;

beforeEach(async () => {
  dataDir = join(tmpdir(), `ger-test-backup-${randomUUID()}`);
  mkdirSync(join(dataDir, 'whatsapp'), { recursive: true });
  writeFileSync(join(dataDir, 'whatsapp', 'creds.json'), '{"secreto":true}');
  writeFileSync(join(dataDir, 'config.json'), '{"apiToken":"secreto"}');

  ctx = { db: createTestDb(), records: buildRecordsRegistry(areas, handlers), media: createMediaStore(join(dataDir, 'media')) };
  app = buildServer({ ...ctx, areas, areaRoutes, apiToken: TEST_TOKEN, version: '1.2.3', tmpDir: join(dataDir, 'tmp') });
  await app.ready();
});

afterEach(async () => {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const get = (url: string, auth = headers) => app.inject({ method: 'GET', url, headers: auth });
const gasto = () => createRecord(ctx, 'finanzas', 'gasto', { tipo: 'egreso', monto: 150000, categoria: 'comida' }, NOW).record.code;

describe('respaldo', () => {
  it('pide el token, como el resto de la API', async () => {
    for (const url of ['/backup', '/backup/app.db', '/backup/media/2026-11/F1_2026-11-19_13-30.jpg']) {
      expect((await get(url, { authorization: 'Bearer otro' })).statusCode).toBe(401);
    }
  });

  it('GET /backup lista las fotos con su tamaño (sin fotos, ninguna)', async () => {
    expect((await get('/backup')).json()).toEqual({ version: '1.2.3', fotos: [] });

    const code = gasto();
    attachPhoto(ctx, code, JPG, NOW);
    attachPhoto(ctx, code, { data: new Uint8Array([1, 2]), mime: 'image/png' }, new Date('2026-12-01T12:00:00Z'));

    expect((await get('/backup')).json()).toEqual({
      version: '1.2.3',
      fotos: [
        { archivo: '2026-11/F1_2026-11-19_13-30.jpg', bytes: 7 },
        { archivo: '2026-12/F1_2026-12-01_09-00.png', bytes: 2 },
      ],
    });
  });

  it('GET /backup/app.db da una copia de la base que se puede abrir', async () => {
    gasto();
    const response = await get('/backup/app.db');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('application/vnd.sqlite3');
    expect(response.headers['cache-control']).toBe('no-store');

    const copy = response.rawPayload;
    expect(copy.subarray(0, 16).toString('latin1')).toBe(SQLITE_HEADER);
    const file = join(dataDir, 'copia.db');
    writeFileSync(file, copy);
    const restored = new DatabaseSync(file, { readOnly: true });
    try {
      expect(restored.prepare('SELECT code FROM finanzas_movimientos').all()).toEqual([{ code: 'F1' }]);
    } finally {
      restored.close();
    }
  });

  it('GET /backup/media/<archivo> da la foto tal cual', async () => {
    attachPhoto(ctx, gasto(), JPG, NOW);
    const response = await get('/backup/media/2026-11/F1_2026-11-19_13-30.jpg');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toBe('image/jpeg');
    expect(response.rawPayload).toEqual(Buffer.from(JPG.data));

    expect((await get('/backup/media/2026-11/F1_otra.jpg')).statusCode).toBe(404);
    expect((await get('/backup/media/2026-11')).statusCode).toBe(404);
  });

  it('nunca da la sesión de WhatsApp ni config.json, aunque se pidan con ..', async () => {
    attachPhoto(ctx, gasto(), JPG, NOW);
    for (const path of [
      '../whatsapp/creds.json',
      '..%2Fwhatsapp%2Fcreds.json',
      '%2E%2E/config.json',
      '2026-11/../../config.json',
      '..\\config.json',
      '/etc/passwd',
      'C:%5CWindows%5Cwin.ini',
    ]) {
      const response = await get(`/backup/media/${path}`);
      expect(response.statusCode, path).toBe(404);
      expect(response.body, path).not.toContain('secreto');
    }
  });
});
