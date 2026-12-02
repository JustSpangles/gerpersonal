import type {
  EjercicioInput,
  EjercicioResponse,
  EjerciciosResponse,
  EvolucionResponse,
  FiltrosEjercicios,
  FiltrosPesos,
  FiltrosProgreso,
  NombresResponse,
  PesoInput,
  PesoResponse,
  PesosResponse,
  ProgresoInput,
  ProgresoResponse,
  ProgresosResponse,
  RecordsResponse,
  ResumenPeso,
} from '@ger/shared/areas/gimnasio/registros.ts';
import { defineAreaRoutes } from '../../api/areaRoutes.ts';
import { removeWithAttachments } from '../../records/service.ts';
import {
  createEjercicio,
  createPeso,
  createProgreso,
  deleteEjercicio,
  deletePeso,
  deleteProgreso,
  getEjercicio,
  getEvolucion,
  getPeso,
  getProgreso,
  getRecords,
  getResumenPeso,
  listEjercicios,
  listNombresEjercicios,
  listPesos,
  listProgreso,
  updateEjercicio,
  updatePeso,
  updateProgreso,
} from './service.ts';

/**
 * API de Gimnasio, montada en `/areas/gimnasio/`. Capa fina: cada ruta llama
 * a una función del servicio, que es la que valida. Los errores
 * (ValidationError → 400, NotFoundError → 404) los traduce el servidor.
 * Al borrar un registro se borran también sus fotos, igual que `borrar` en el bot.
 */

type CodeParams = { Params: { code: string } };

export default defineAreaRoutes(async (app, { db, media }) => {
  // --- Ejercicios ---
  app.get<{ Querystring: FiltrosEjercicios }>(
    '/ejercicios',
    async (request): Promise<EjerciciosResponse> => ({ ejercicios: listEjercicios(db, request.query) }),
  );

  app.post<{ Body: EjercicioInput }>('/ejercicios', async (request, reply) => {
    const { ejercicio, nuevoRecord } = createEjercicio(db, request.body);
    return reply.code(201).send({ ejercicio, nuevoRecord } satisfies EjercicioResponse);
  });

  app.get<CodeParams>('/ejercicios/:code', async (request): Promise<EjercicioResponse> => ({ ejercicio: getEjercicio(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<EjercicioInput> }>(
    '/ejercicios/:code',
    async (request): Promise<EjercicioResponse> => ({ ejercicio: updateEjercicio(db, request.params.code, request.body) }),
  );

  app.delete<CodeParams>('/ejercicios/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteEjercicio(db, request.params.code));
    return reply.code(204).send();
  });

  app.get('/nombres', async (): Promise<NombresResponse> => ({ nombres: listNombresEjercicios(db) }));

  app.get('/records', async (): Promise<RecordsResponse> => ({ records: getRecords(db) }));

  // El servicio valida: si el parámetro viene repetido, llega una lista.
  app.get<{ Querystring: { ejercicio?: unknown } }>(
    '/evolucion',
    async (request): Promise<EvolucionResponse> => getEvolucion(db, request.query.ejercicio),
  );

  // --- Peso corporal ---
  app.get<{ Querystring: FiltrosPesos }>('/pesos', async (request): Promise<PesosResponse> => ({ pesos: listPesos(db, request.query) }));

  app.post<{ Body: PesoInput }>('/pesos', async (request, reply) =>
    reply.code(201).send({ peso: createPeso(db, request.body) } satisfies PesoResponse),
  );

  app.get('/resumen-peso', async (): Promise<ResumenPeso> => getResumenPeso(db));

  app.get<CodeParams>('/pesos/:code', async (request): Promise<PesoResponse> => ({ peso: getPeso(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<PesoInput> }>(
    '/pesos/:code',
    async (request): Promise<PesoResponse> => ({ peso: updatePeso(db, request.params.code, request.body) }),
  );

  app.delete<CodeParams>('/pesos/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deletePeso(db, request.params.code));
    return reply.code(204).send();
  });

  // --- Fotos de progreso ---
  app.get<{ Querystring: FiltrosProgreso }>(
    '/progreso',
    async (request): Promise<ProgresosResponse> => ({ progresos: listProgreso(db, request.query) }),
  );

  app.post<{ Body: ProgresoInput }>('/progreso', async (request, reply) =>
    reply.code(201).send({ progreso: createProgreso(db, request.body ?? {}) } satisfies ProgresoResponse),
  );

  app.get<CodeParams>('/progreso/:code', async (request): Promise<ProgresoResponse> => ({ progreso: getProgreso(db, request.params.code) }));

  app.patch<CodeParams & { Body: Partial<ProgresoInput> }>(
    '/progreso/:code',
    async (request): Promise<ProgresoResponse> => ({ progreso: updateProgreso(db, request.params.code, request.body) }),
  );

  app.delete<CodeParams>('/progreso/:code', async (request, reply) => {
    removeWithAttachments(db, media, () => deleteProgreso(db, request.params.code));
    return reply.code(204).send();
  });
});
