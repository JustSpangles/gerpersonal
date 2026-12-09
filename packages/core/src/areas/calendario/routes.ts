import type {
  AgendarCuotasInput,
  AgendarCuotasResponse,
  EventoInput,
  EventoResponse,
  EventosResponse,
  FiltrosEventos,
} from '@ger/shared/areas/calendario/eventos.ts';
import { defineAreaRoutes } from '../../api/areaRoutes.ts';
import { removeWithAttachments } from '../../records/service.ts';
import { agendarCuotas, createEvento, deleteEvento, getEvento, listEventos, updateEvento } from './service.ts';

/**
 * API del Calendario, montada en `/areas/calendario/`. Capa fina: cada ruta
 * llama al servicio, que valida. Los errores los traduce el servidor.
 */

type CodeParams = { Params: { code: string } };

export default defineAreaRoutes(async (app, { db, media }) => {
  app.get<{ Querystring: FiltrosEventos }>('/eventos', async (request): Promise<EventosResponse> => ({ eventos: listEventos(db, request.query) }));

  app.post<{ Body: EventoInput }>('/eventos', async (request, reply) => {
    const evento = createEvento(db, request.body);
    return reply.code(201).send({ evento } satisfies EventoResponse);
  });

  app.get<CodeParams>('/eventos/:code', async (request): Promise<EventoResponse> => ({ evento: getEvento(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<EventoInput> }>(
    '/eventos/:code',
    async (request): Promise<EventoResponse> => ({ evento: updateEvento(db, request.params.code, request.body) }),
  );

  // Borra también sus fotos, igual que `borrar` en el bot.
  app.delete<CodeParams>('/eventos/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteEvento(db, request.params.code));
    return reply.code(204).send();
  });

  // Agenda los pagos que faltan de un plan de cuotas de Finanzas.
  app.post<{ Body: AgendarCuotasInput }>('/cuotas', async (request, reply) => {
    const result = agendarCuotas(db, request.body);
    return reply.code(201).send(result satisfies AgendarCuotasResponse);
  });
});
