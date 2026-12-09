import type { FieldValues } from '@ger/shared';
import {
  CAMPOS_EJERCICIO,
  CAMPOS_PESO,
  CAMPOS_PROGRESO,
  textoNuevoRecord,
  type Ejercicio,
  type EjercicioInput,
  type PesoCorporal,
  type PesoInput,
  type Progreso,
  type ProgresoInput,
} from '@ger/shared/areas/gimnasio/registros.ts';
import type { Db } from '../../db/database.ts';
import { defineAreaRecords, type RecordView } from '../../records/areaRecords.ts';
import { NotFoundError } from '../../records/errors.ts';
import {
  createEjercicio,
  createPeso,
  createProgreso,
  deleteEjercicio,
  deletePeso,
  deleteProgreso,
  findEjercicio,
  findPeso,
  findProgreso,
  updateEjercicio,
  updatePeso,
  updateProgreso,
} from './service.ts';

/**
 * Gimnasio para el bot: `ver`, `editar` y `borrar` con códigos G…, y los
 * comandos `hice`, `peso` y `progreso`. Los tres registros comparten el
 * prefijo G: un código es de una sola tabla, así que se busca en las tres.
 * Solo llama al servicio, que valida todo lo que recibe.
 */

const ejercicio = (e: Ejercicio, notice?: string): RecordView => ({
  code: e.code,
  fields: CAMPOS_EJERCICIO,
  values: { ejercicio: e.ejercicio, series: e.series, peso: e.peso, dificultad: e.dificultad, nota: e.nota, fecha: e.fecha },
  ...(notice ? { notice } : {}),
});

const peso = (p: PesoCorporal): RecordView => ({
  code: p.code,
  fields: CAMPOS_PESO,
  values: { peso: p.peso, nota: p.nota, fecha: p.fecha },
});

const progreso = (p: Progreso): RecordView => ({
  code: p.code,
  fields: CAMPOS_PROGRESO,
  values: { pose: p.pose, nota: p.nota, fecha: p.fecha },
});

/** Los valores vienen sin tipo propio; el servicio los valida igual que si vinieran de la API. */
const asInput = <T>(values: FieldValues) => values as unknown as T;

interface Tipo {
  find(db: Db, code: string): RecordView | null;
  update(db: Db, code: string, patch: FieldValues, now: Date): RecordView;
  delete(db: Db, code: string): RecordView;
}

const TIPOS: readonly Tipo[] = [
  {
    find: (db, code) => {
      const found = findEjercicio(db, code);
      return found && ejercicio(found);
    },
    update: (db, code, patch, now) => ejercicio(updateEjercicio(db, code, asInput<Partial<EjercicioInput>>(patch), now)),
    delete: (db, code) => ejercicio(deleteEjercicio(db, code)),
  },
  {
    find: (db, code) => {
      const found = findPeso(db, code);
      return found && peso(found);
    },
    update: (db, code, patch, now) => peso(updatePeso(db, code, asInput<Partial<PesoInput>>(patch), now)),
    delete: (db, code) => peso(deletePeso(db, code)),
  },
  {
    find: (db, code) => {
      const found = findProgreso(db, code);
      return found && progreso(found);
    },
    update: (db, code, patch, now) => progreso(updateProgreso(db, code, asInput<Partial<ProgresoInput>>(patch), now)),
    delete: (db, code) => progreso(deleteProgreso(db, code)),
  },
];

function tipoDe(db: Db, code: string): Tipo {
  const tipo = TIPOS.find((t) => t.find(db, code) !== null);
  if (!tipo) throw new NotFoundError(`No existe el registro ${code.trim().toUpperCase()}`);
  return tipo;
}

export default defineAreaRecords({
  find(db, code) {
    for (const tipo of TIPOS) {
      const found = tipo.find(db, code);
      if (found) return found;
    }
    return null;
  },
  update: (db, code, patch, now) => tipoDe(db, code).update(db, code, patch, now),
  delete: (db, code) => tipoDe(db, code).delete(db, code),
  commands: {
    ejercicio(db, values, now) {
      const created = createEjercicio(db, asInput<EjercicioInput>(values), now);
      return ejercicio(created.ejercicio, created.nuevoRecord ? textoNuevoRecord(created.nuevoRecord) : undefined);
    },
    peso: (db, values, now) => peso(createPeso(db, asInput<PesoInput>(values), now)),
    progreso: (db, values, now) => progreso(createProgreso(db, asInput<ProgresoInput>(values), now)),
  },
});
