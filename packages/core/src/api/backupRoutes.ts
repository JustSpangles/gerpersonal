import { createReadStream, statSync } from 'node:fs';
import { MEDIA_EXTENSIONS, type BackupResponse } from '@ger/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { Db } from '../db/database.ts';
import { snapshotDatabase } from '../db/snapshot.ts';
import { NotFoundError } from '../records/errors.ts';
import type { MediaStore } from '../records/media.ts';

/**
 * Respaldo diario: el programa de PC, al abrirse, pide una copia de la base y
 * de las fotos que todavía no tiene (ver `desktop/electron/backup.ts`).
 *
 * Solo salen la base y `data/media/`: nunca la sesión de WhatsApp
 * (`data/whatsapp/`, es secreta y restaurarla haría pelear dos núcleos) ni
 * `config.json`. Piden el token, como el resto de la API.
 */

export interface BackupRoutesOptions {
  db: Db;
  media: MediaStore;
  version: string;
  /** Dónde se arma la copia de la base antes de mandarla. */
  tmpDir: string;
}

/** Extensión → tipo, para mandar cada foto o video con su `Content-Type`. */
const MIME_BY_EXTENSION = Object.fromEntries(Object.entries(MEDIA_EXTENSIONS).map(([mime, extension]) => [extension, mime]));

/**
 * Valida una ruta dentro de `data/media/` pedida por la PC: partes con
 * letras, números, `.`, `_` y `-`, separadas por `/`. Nada de `..`, barras
 * invertidas, unidades de Windows ni rutas absolutas.
 */
function mediaPath(text: string): string {
  const parts = text.split('/');
  const valid = parts.every((part) => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..');
  if (!valid) throw new NotFoundError('No existe ese archivo');
  return parts.join('/');
}

export const backupRoutes: FastifyPluginAsync<BackupRoutesOptions> = async (app, { db, media, version, tmpDir }) => {
  // Primero la base, después la lista: así toda foto que nombra la base ya está en la lista.
  app.get('/backup/app.db', async (_request, reply) => {
    const copy = snapshotDatabase(db, tmpDir);
    return reply
      .type('application/vnd.sqlite3')
      .header('Cache-Control', 'no-store')
      .header('Content-Disposition', 'attachment; filename="app.db"')
      .send(copy);
  });

  app.get('/backup', async (): Promise<BackupResponse> => ({
    version,
    fotos: media.list().map(({ file, bytes }) => ({ archivo: file, bytes })),
  }));

  app.get<{ Params: { '*': string } }>('/backup/media/*', async (request, reply) => {
    const file = mediaPath(request.params['*']);
    const full = media.resolve(file);
    const stats = statSync(full, { throwIfNoEntry: false });
    if (!stats?.isFile()) throw new NotFoundError('No existe ese archivo');

    const extension = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
    return reply
      .type(MIME_BY_EXTENSION[extension] ?? 'application/octet-stream')
      .header('Cache-Control', 'no-store')
      .header('Content-Length', stats.size)
      .send(createReadStream(full));
  });
};
