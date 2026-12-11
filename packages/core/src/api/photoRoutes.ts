import { createReadStream, existsSync } from 'node:fs';
import { MAX_PHOTO_BYTES, MAX_VIDEO_BYTES, type FotoResponse, type FotosResponse } from '@ger/shared';
import type { FastifyPluginAsync } from 'fastify';
import { NotFoundError } from '../records/errors.ts';
import {
  attachPhoto,
  deleteAttachment,
  getAttachment,
  getRecord,
  listAttachments,
  notAPhoto,
  toFoto,
  type RecordsContext,
} from '../records/service.ts';

/**
 * Fotos y videos de cualquier registro, para la PC (el bot los guarda por su
 * lado). Las rutas dicen "fotos" de cuando solo había fotos: un video va por
 * el mismo camino. Todas piden el token, como el resto de la API.
 *
 * Para subir, el archivo va tal cual en el cuerpo, con su `Content-Type`
 * (`image/jpeg`, `image/png`, `image/webp` o `video/mp4`): así no hace falta
 * `multipart` ni ninguna dependencia nueva. El límite depende del tipo: fotos
 * hasta 15 MB y videos hasta 100 MB.
 */

export interface PhotoRoutesOptions {
  ctx: RecordsContext;
}

type CodeParams = { Params: { code: string } };
type IdParams = { Params: { id: string } };

/** `/fotos/7` → 7. Cualquier otra cosa no existe. */
function photoId(text: string): number {
  const id = Number(text);
  if (!Number.isSafeInteger(id) || id < 1) throw new NotFoundError(`No existe la foto ${text}`);
  return id;
}

export const photoRoutes: FastifyPluginAsync<PhotoRoutesOptions> = async (app, { ctx }) => {
  // Solo en este plugin: el resto de la API sigue recibiendo JSON. La ruta no
  // tiene `bodyLimit` propio: así vale el de cada tipo.
  app.addContentTypeParser(/^image\//, { parseAs: 'buffer', bodyLimit: MAX_PHOTO_BYTES }, (_request, body, done) => done(null, body));
  app.addContentTypeParser(/^video\//, { parseAs: 'buffer', bodyLimit: MAX_VIDEO_BYTES }, (_request, body, done) => done(null, body));

  // Una foto o un video demasiado grande; los demás errores siguen al manejador del servidor.
  app.setErrorHandler((error, request, reply) => {
    if ((error as { code?: string }).code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      const video = (request.headers['content-type'] ?? '').toLowerCase().startsWith('video/');
      const text = video ? `El video pasa de ${MAX_VIDEO_BYTES / 1024 / 1024} MB` : `La foto pasa de ${MAX_PHOTO_BYTES / 1024 / 1024} MB`;
      return reply.code(413).send({ error: text });
    }
    throw error;
  });

  app.get<CodeParams>('/registros/:code/fotos', async (request): Promise<FotosResponse> => {
    const { record } = getRecord(ctx, request.params.code);
    return { fotos: listAttachments(ctx.db, record.code).map(toFoto) };
  });

  app.post<CodeParams & { Body: unknown }>('/registros/:code/fotos', async (request, reply) => {
    if (!Buffer.isBuffer(request.body)) throw notAPhoto();
    const mime = (request.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
    const attachment = attachPhoto(ctx, request.params.code, { data: request.body, mime });
    return reply.code(201).send({ foto: toFoto(attachment) } satisfies FotoResponse);
  });

  // El nombre del archivo no se repite (lleva el código y la hora), así que
  // sirve de ETag: el navegador guarda la foto y solo pregunta si cambió.
  app.get<IdParams>('/fotos/:id', async (request, reply) => {
    const attachment = getAttachment(ctx.db, photoId(request.params.id));
    const path = ctx.media.resolve(attachment.filePath);
    if (!existsSync(path)) throw new NotFoundError(`No se encontró el archivo de la foto ${attachment.id}`);

    const etag = `"${attachment.filePath}"`;
    reply.header('Cache-Control', 'private, no-cache').header('ETag', etag);
    if (request.headers['if-none-match'] === etag) return reply.code(304).send();
    return reply.type(attachment.mime).send(createReadStream(path));
  });

  app.delete<IdParams>('/fotos/:id', async (request, reply) => {
    deleteAttachment(ctx.db, ctx.media, photoId(request.params.id));
    return reply.code(204).send();
  });
};
