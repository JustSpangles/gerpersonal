import { textoVence, todayISO, type FieldValues } from '@ger/shared';
import tareas from '@ger/shared/areas/tareas/definition.ts';
import { CAMPOS_REGISTRO_TAREA, CAMPOS_TAREA, estadoTarea, type Tarea, type TareaInput } from '@ger/shared/areas/tareas/tareas.ts';
import { defineAreaRecords, type RecordView } from '../../records/areaRecords.ts';
import { createTarea, deleteTarea, findTarea, listTareas, marcarHecha, updateTarea } from './service.ts';

/**
 * Tareas para el bot: `ver`, `editar` y `borrar` con códigos A…, y los
 * comandos `tarea` (anotar), `hecha A3` (marcarla) y `tareas` (las pendientes).
 * Solo llama al servicio, que valida todo lo que recibe.
 */

/** Hasta cuántas pendientes muestra `tareas`. */
const MAX_EN_LISTA = 30;

function view(tarea: Tarea, extra: Pick<RecordView, 'action' | 'notice'> & { fields?: RecordView['fields'] } = {}): RecordView {
  return {
    code: tarea.code,
    fields: CAMPOS_REGISTRO_TAREA,
    values: { titulo: tarea.titulo, limite: tarea.limite, nota: tarea.nota, hecha: tarea.hecha },
    ...extra,
  };
}

/** Una pendiente en una línea: `• A3 comprar cables · vence hoy` (las vencidas, con ⚠️). */
function linea(tarea: Tarea, hoy: string): string {
  const vence = textoVence(tarea.limite, hoy);
  const alerta = estadoTarea(tarea, hoy) === 'vencida' ? '⚠️ ' : '';
  return `• ${tarea.code} ${tarea.titulo}${vence ? ` · ${alerta}${vence}` : ''}`;
}

/** Respuesta de `tareas`: las pendientes, las vencidas arriba. */
export function textoPendientes(pendientes: readonly Tarea[], hoy: string): string {
  const ejemplo = tareas.commands!.find((c) => c.id === 'tarea')!.example;
  if (pendientes.length === 0) return [`${tareas.emoji} No tenés tareas pendientes 🎉`, `_Para anotar una: ${ejemplo}_`].join('\n');
  const mas = pendientes.length - MAX_EN_LISTA;
  return [
    `${tareas.emoji} *Tareas pendientes* (${pendientes.length})`,
    ...pendientes.slice(0, MAX_EN_LISTA).map((tarea) => linea(tarea, hoy)),
    ...(mas > 0 ? [`_…y ${mas} más (en la PC están todas)_`] : []),
    `_Cuando hagas una: hecha ${pendientes[0]!.code}_`,
  ].join('\n');
}

/** Debajo de `hecha`: cuántas quedan. */
export function textoQuedan(pendientes: readonly Tarea[], hoy: string): string {
  if (pendientes.length === 0) return '🎉 ¡No te queda ninguna pendiente!';
  const vencidas = pendientes.filter((tarea) => estadoTarea(tarea, hoy) === 'vencida').length;
  const cuantas = pendientes.length === 1 ? 'Te queda 1 pendiente' : `Te quedan ${pendientes.length} pendientes`;
  const detalle = vencidas === 0 ? '' : vencidas === 1 ? ' (1 vencida)' : ` (${vencidas} vencidas)`;
  return `${tareas.emoji} ${cuantas}${detalle}. Para verlas: tareas`;
}

/** Los valores vienen sin tipo propio; el servicio los valida igual que si vinieran de la API. */
const asInput = <T>(values: FieldValues) => values as unknown as T;

export default defineAreaRecords({
  find(db, code) {
    const tarea = findTarea(db, code);
    return tarea ? view(tarea) : null;
  },
  update: (db, code, patch, now) => view(updateTarea(db, code, asInput<Partial<TareaInput>>(patch), now)),
  delete: (db, code) => view(deleteTarea(db, code)),
  commands: {
    tarea: (db, values, now) => view(createTarea(db, asInput<TareaInput>(values), now)),
    hecha(db, values, now) {
      const { tarea, yaEstaba } = marcarHecha(db, String(values.tarea), now);
      if (yaEstaba) return view(tarea, { action: 'ya estaba hecha' });
      return view(tarea, { action: 'hecha', fields: CAMPOS_TAREA, notice: textoQuedan(listTareas(db).pendientes, todayISO(now)) });
    },
    pendientes: (db, _values, now) => ({ answer: textoPendientes(listTareas(db).pendientes, todayISO(now)) }),
  },
});
