import type { FieldValues } from '@ger/shared';
import { CAMPOS_EVENTO, type Evento, type EventoInput } from '@ger/shared/areas/calendario/eventos.ts';
import { defineAreaRecords, type FollowUp, type RecordView } from '../../records/areaRecords.ts';
import { createEvento, deleteEvento, findEvento, updateEvento } from './service.ts';

/**
 * Calendario para el bot: `ver`, `editar` y `borrar` con códigos E…, y
 * `agendar`, que después pregunta con cuánta anticipación avisar.
 */

function view(evento: Evento, followUp?: FollowUp): RecordView {
  return {
    code: evento.code,
    fields: CAMPOS_EVENTO,
    values: { fecha: evento.fecha, hora: evento.hora, titulo: evento.titulo, mensaje: evento.mensaje, aviso: evento.aviso },
    ...(followUp ? { followUp } : {}),
  };
}

/** Después de agendar: 3 → avisa 3 días antes; 7 → 7 y 3 días antes; no (o no contesta) → sin aviso. */
export const PREGUNTA_AVISO: FollowUp = {
  question: '🔔 ¿Te lo recuerdo con *3* o *7* días de anticipación? Respondé 3, 7 o no.\n_Con 7 te aviso a los 7 y a los 3 días._',
  answers: [
    { words: ['3', '3d', '3 d', '3 dias', 'tres', 'tres dias'], patch: { aviso: '3' }, emoji: '🔔', reply: 'te aviso 3 días antes.' },
    { words: ['7', '7d', '7 d', '7 dias', 'siete', 'siete dias'], patch: { aviso: '7' }, emoji: '🔔', reply: 'te aviso 7 y 3 días antes.' },
    { words: ['no', 'nop', 'nada', 'sin aviso', 'no hace falta'], patch: { aviso: 'no' }, emoji: '👌', reply: 'sin aviso.' },
  ],
};

/** Los valores vienen sin tipo propio; el servicio los valida igual que si vinieran de la API. */
const asInput = <T>(values: FieldValues) => values as unknown as T;

export default defineAreaRecords({
  find(db, code) {
    const evento = findEvento(db, code);
    return evento ? view(evento) : null;
  },
  update: (db, code, patch, now) => view(updateEvento(db, code, asInput<Partial<EventoInput>>(patch), now)),
  delete: (db, code) => view(deleteEvento(db, code)),
  commands: {
    agendar: (db, values, now) => view(createEvento(db, asInput<EventoInput>(values), now), PREGUNTA_AVISO),
  },
});
