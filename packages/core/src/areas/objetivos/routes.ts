import type { ObjetivoInput, ObjetivoResponse, ObjetivosResponse, SumarInput } from '@ger/shared/areas/objetivos/objetivos.ts';
import { defineAreaRoutes } from '../../api/areaRoutes.ts';
import { removeWithAttachments } from '../../records/service.ts';
import { createObjetivo, deleteObjetivo, getObjetivo, listObjetivos, marcarCumplido, sumarAObjetivo, updateObjetivo } from './service.ts';

/**
 * API de Objetivos, montada en `/areas/objetivos/`. Capa fina: cada ruta
 * llama al servicio, que valida. Los errores los traduce el servidor.
 * Para volver uno a en curso: `PATCH { cumplido: null }`.
 */

type CodeParams = { Params: { code: string } };

export default defineAreaRoutes(async (app, { db, media }) => {
  app.get('/objetivos', async (): Promise<ObjetivosResponse> => listObjetivos(db));

  app.post<{ Body: ObjetivoInput }>('/objetivos', async (request, reply) => {
    const objetivo = createObjetivo(db, request.body);
    return reply.code(201).send({ objetivo } satisfies ObjetivoResponse);
  });

  app.get<CodeParams>('/objetivos/:code', async (request): Promise<ObjetivoResponse> => ({ objetivo: getObjetivo(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<ObjetivoInput> }>(
    '/objetivos/:code',
    async (request): Promise<ObjetivoResponse> => ({ objetivo: updateObjetivo(db, request.params.code, request.body) }),
  );

  // Suma plata a lo juntado (como `sumé 50.000 - O2` en el bot).
  app.post<CodeParams & { Body: SumarInput }>(
    '/objetivos/:code/sumar',
    async (request): Promise<ObjetivoResponse> => ({
      objetivo: sumarAObjetivo(db, { ...(request.body ?? {}), objetivo: request.params.code }).objetivo,
    }),
  );

  // Lo marca cumplido hoy (con la fecha del núcleo, como `cumplí O2` en el bot).
  app.post<CodeParams>(
    '/objetivos/:code/cumplido',
    async (request): Promise<ObjetivoResponse> => ({ objetivo: marcarCumplido(db, request.params.code).objetivo }),
  );

  // Borra también sus fotos, igual que `borrar` en el bot.
  app.delete<CodeParams>('/objetivos/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteObjetivo(db, request.params.code));
    return reply.code(204).send();
  });
});
