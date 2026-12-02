import { loadAreaRegistry } from '@ger/shared/node';
import type { FastifyInstance } from 'fastify';
import { createTestDb, createTestMedia, removeTestMedia } from '../db/testing.ts';
import { buildRecordsRegistry, loadAreaRecords } from '../records/areaRecords.ts';
import type { RecordsContext } from '../records/service.ts';
import { loadAreaRoutes } from './areaRoutes.ts';
import { buildServer } from './server.ts';

/** Token de mentira para los tests de la API. */
export const TEST_TOKEN = 'token-de-prueba-1234567890';

const areas = await loadAreaRegistry();
const handlers = await loadAreaRecords();
const areaRoutes = await loadAreaRoutes();

export interface TestApp {
  app: FastifyInstance;
  /** Base, registros y fotos que usa la API (para preparar o revisar datos sin pasar por HTTP). */
  ctx: RecordsContext;
  /** `Authorization` con el token de prueba. */
  headers: { authorization: string };
  cleanup(): Promise<void>;
}

/**
 * La API entera (rutas base, de cada área y de fotos) con base en memoria
 * y carpeta de fotos temporal. Solo para tests; al terminar, `cleanup()`.
 */
export async function createTestApp(): Promise<TestApp> {
  const ctx: RecordsContext = { db: createTestDb(), records: buildRecordsRegistry(areas, handlers), media: createTestMedia() };
  const app = buildServer({ ...ctx, areas, areaRoutes, apiToken: TEST_TOKEN, version: '0.0.0' });
  await app.ready();
  return {
    app,
    ctx,
    headers: { authorization: `Bearer ${TEST_TOKEN}` },
    async cleanup() {
      await app.close();
      removeTestMedia(ctx.media);
    },
  };
}
