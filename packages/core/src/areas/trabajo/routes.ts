import type {
  ClienteDetalleResponse,
  ClienteInput,
  ClienteResponse,
  ClientesResponse,
} from '@ger/shared/areas/trabajo/clientes.ts';
import type { HerramientaInput, HerramientaResponse, HerramientasResponse } from '@ger/shared/areas/trabajo/herramientas.ts';
import type { FiltrosTrabajos, TrabajoInput, TrabajoResponse, TrabajosResponse } from '@ger/shared/areas/trabajo/historial.ts';
import type { ProcedimientoInput, ProcedimientoResponse, ProcedimientosResponse } from '@ger/shared/areas/trabajo/procedimientos.ts';
import { defineAreaRoutes } from '../../api/areaRoutes.ts';
import { removeWithAttachments } from '../../records/service.ts';
import {
  conseguirHerramienta,
  createCliente,
  createHerramienta,
  createProcedimiento,
  createTrabajo,
  deleteCliente,
  deleteHerramienta,
  deleteProcedimiento,
  deleteTrabajo,
  getClienteDetalle,
  getHerramienta,
  getProcedimiento,
  getTrabajo,
  listClientes,
  listHerramientas,
  listProcedimientos,
  listTrabajos,
  updateCliente,
  updateHerramienta,
  updateProcedimiento,
  updateTrabajo,
} from './service.ts';

/**
 * API de Trabajo, montada en `/areas/trabajo/`. Capa fina: cada ruta llama
 * al servicio, que valida. Los errores los traduce el servidor. Borrar un
 * registro borra también sus fotos y videos, igual que `borrar` en el bot.
 */

type CodeParams = { Params: { code: string } };
type BuscarQuery = { Querystring: { buscar?: string } };

export default defineAreaRoutes(async (app, { db, media }) => {
  // --- Herramientas ---
  app.get('/herramientas', async (): Promise<HerramientasResponse> => listHerramientas(db));

  app.post<{ Body: HerramientaInput }>('/herramientas', async (request, reply) => {
    const herramienta = createHerramienta(db, request.body);
    return reply.code(201).send({ herramienta } satisfies HerramientaResponse);
  });

  app.get<CodeParams>('/herramientas/:code', async (request): Promise<HerramientaResponse> => ({ herramienta: getHerramienta(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<HerramientaInput> }>(
    '/herramientas/:code',
    async (request): Promise<HerramientaResponse> => ({ herramienta: updateHerramienta(db, request.params.code, request.body) }),
  );

  // Una que faltaba pasa a las que tiene (como `conseguí T4` en el bot).
  app.post<CodeParams>(
    '/herramientas/:code/conseguida',
    async (request): Promise<HerramientaResponse> => ({ herramienta: conseguirHerramienta(db, request.params.code).herramienta }),
  );

  app.delete<CodeParams>('/herramientas/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteHerramienta(db, request.params.code));
    return reply.code(204).send();
  });

  // --- Procedimientos ---
  app.get<BuscarQuery>(
    '/procedimientos',
    async (request): Promise<ProcedimientosResponse> => ({ procedimientos: listProcedimientos(db, request.query.buscar) }),
  );

  app.post<{ Body: ProcedimientoInput }>('/procedimientos', async (request, reply) => {
    const procedimiento = createProcedimiento(db, request.body);
    return reply.code(201).send({ procedimiento } satisfies ProcedimientoResponse);
  });

  app.get<CodeParams>(
    '/procedimientos/:code',
    async (request): Promise<ProcedimientoResponse> => ({ procedimiento: getProcedimiento(db, request.params.code) }),
  );

  app.patch<CodeParams & { Body: Partial<ProcedimientoInput> }>(
    '/procedimientos/:code',
    async (request): Promise<ProcedimientoResponse> => ({ procedimiento: updateProcedimiento(db, request.params.code, request.body) }),
  );

  app.delete<CodeParams>('/procedimientos/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteProcedimiento(db, request.params.code));
    return reply.code(204).send();
  });

  // --- Clientes ---
  app.get<BuscarQuery>('/clientes', async (request): Promise<ClientesResponse> => ({ clientes: listClientes(db, request.query.buscar) }));

  app.post<{ Body: ClienteInput }>('/clientes', async (request, reply) => {
    const cliente = createCliente(db, request.body);
    return reply.code(201).send({ cliente } satisfies ClienteResponse);
  });

  // El cliente y sus trabajos.
  app.get<CodeParams>('/clientes/:code', async (request): Promise<ClienteDetalleResponse> => getClienteDetalle(db, request.params.code));

  app.patch<CodeParams & { Body: Partial<ClienteInput> }>(
    '/clientes/:code',
    async (request): Promise<ClienteResponse> => ({ cliente: updateCliente(db, request.params.code, request.body) }),
  );

  // Sus trabajos quedan en el historial, sin cliente.
  app.delete<CodeParams>('/clientes/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteCliente(db, request.params.code));
    return reply.code(204).send();
  });

  // --- Historial ---
  app.get<{ Querystring: FiltrosTrabajos }>('/trabajos', async (request): Promise<TrabajosResponse> => ({ trabajos: listTrabajos(db, request.query) }));

  app.post<{ Body: TrabajoInput }>('/trabajos', async (request, reply) => {
    const guardado = createTrabajo(db, request.body);
    return reply.code(201).send(guardado satisfies TrabajoResponse);
  });

  app.get<CodeParams>('/trabajos/:code', async (request): Promise<TrabajoResponse> => ({ trabajo: getTrabajo(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<TrabajoInput> }>(
    '/trabajos/:code',
    async (request): Promise<TrabajoResponse> => updateTrabajo(db, request.params.code, request.body),
  );

  app.delete<CodeParams>('/trabajos/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteTrabajo(db, request.params.code));
    return reply.code(204).send();
  });
});
