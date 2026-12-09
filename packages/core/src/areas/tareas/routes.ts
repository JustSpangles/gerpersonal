import type { TareaInput, TareaResponse, TareasResponse } from '@ger/shared/areas/tareas/tareas.ts';
import { defineAreaRoutes } from '../../api/areaRoutes.ts';
import { removeWithAttachments } from '../../records/service.ts';
import { createTarea, deleteTarea, getTarea, listTareas, marcarHecha, updateTarea } from './service.ts';

/**
 * API de Tareas, montada en `/areas/tareas/`. Capa fina: cada ruta llama al
 * servicio, que valida. Los errores los traduce el servidor.
 * Para volver una tarea a pendiente: `PATCH { hecha: null }`.
 */

type CodeParams = { Params: { code: string } };

export default defineAreaRoutes(async (app, { db, media }) => {
  app.get('/tareas', async (): Promise<TareasResponse> => listTareas(db));

  app.post<{ Body: TareaInput }>('/tareas', async (request, reply) => {
    const tarea = createTarea(db, request.body);
    return reply.code(201).send({ tarea } satisfies TareaResponse);
  });

  app.get<CodeParams>('/tareas/:code', async (request): Promise<TareaResponse> => ({ tarea: getTarea(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<TareaInput> }>(
    '/tareas/:code',
    async (request): Promise<TareaResponse> => ({ tarea: updateTarea(db, request.params.code, request.body) }),
  );

  // La marca hecha hoy (con la fecha del núcleo, como `hecha A3` en el bot).
  app.post<CodeParams>('/tareas/:code/hecha', async (request): Promise<TareaResponse> => ({ tarea: marcarHecha(db, request.params.code).tarea }));

  // Borra también sus fotos, igual que `borrar` en el bot.
  app.delete<CodeParams>('/tareas/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteTarea(db, request.params.code));
    return reply.code(204).send();
  });
});
