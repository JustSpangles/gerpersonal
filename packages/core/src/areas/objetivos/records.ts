import { formatMoney, textoVence, todayISO, type FieldValues } from '@ger/shared';
import objetivos from '@ger/shared/areas/objetivos/definition.ts';
import { camposDeObjetivo, textoAvance, textoProgreso, type Objetivo, type ObjetivoInput } from '@ger/shared/areas/objetivos/objetivos.ts';
import { defineAreaRecords, type FollowUp, type RecordView } from '../../records/areaRecords.ts';
import { createObjetivo, deleteObjetivo, findObjetivo, listObjetivos, marcarCumplido, sumarAObjetivo, updateObjetivo } from './service.ts';

/**
 * Objetivos para el bot: `ver`, `editar` y `borrar` con códigos O…, y los
 * comandos `objetivo` y `ahorrar` (anotar), `sumé` (sumar plata a uno),
 * `cumplí` (marcarlo) y `objetivos` (los en curso). Solo llama al servicio,
 * que valida todo lo que recibe.
 */

type Extra = Pick<RecordView, 'action' | 'notice' | 'followUp'> & { fields?: RecordView['fields'] };

function view(objetivo: Objetivo, extra: Extra = {}): RecordView {
  return {
    code: objetivo.code,
    fields: camposDeObjetivo(objetivo.tipo),
    values: {
      tipo: objetivo.tipo,
      titulo: objetivo.titulo,
      meta: objetivo.meta,
      progreso: objetivo.tipo === 'plata' ? objetivo.progreso : null,
      limite: objetivo.limite,
      nota: objetivo.nota,
      cumplido: objetivo.cumplido,
    },
    ...extra,
  };
}

/** Para las confirmaciones de `sumé` y `cumplí`: solo el nombre del objetivo. */
const soloElTitulo = (objetivo: Objetivo) => camposDeObjetivo(objetivo.tipo).filter((field) => field.key === 'titulo');

/** Uno en curso en una línea: `• O2 vacaciones · $ 150.000 de $ 500.000 (30 %) · vence el 31/03`. */
function linea(objetivo: Objetivo, hoy: string): string {
  const partes = [`• ${objetivo.code} ${objetivo.titulo}`];
  if (objetivo.meta !== null) partes.push(textoAvance(objetivo));
  const vence = textoVence(objetivo.limite, hoy);
  if (vence) partes.push(vence.startsWith('venció') ? `⚠️ ${vence}` : vence);
  return partes.join(' · ');
}

/** Respuesta de `objetivos`: los en curso. */
export function textoEnCurso(enCurso: readonly Objetivo[], hoy: string): string {
  const [personal, plata] = objetivos.commands!;
  if (enCurso.length === 0) {
    return [`${objetivos.emoji} No tenés objetivos en curso.`, `_Para anotar uno: ${personal!.example} o ${plata!.example}_`].join('\n');
  }
  return [
    `${objetivos.emoji} *Objetivos en curso* (${enCurso.length})`,
    ...enCurso.map((objetivo) => linea(objetivo, hoy)),
    `_Cuando cumplas uno: cumplí ${enCurso[0]!.code}_`,
  ].join('\n');
}

/** Después de llegar a la meta: ¿lo marca cumplido? */
function preguntaCumplido(hoy: string): FollowUp {
  return {
    question: '🏁 ¿Lo marco como cumplido? Respondé *sí* o *no*.',
    answers: [
      { words: ['si', 'dale', 'ok', 'obvio'], patch: { cumplido: hoy }, emoji: '🎉', reply: '¡objetivo cumplido!' },
      { words: ['no', 'todavia no', 'despues'], patch: {}, emoji: '👌', reply: 'sigue en curso.' },
    ],
  };
}

/** Los valores vienen sin tipo propio; el servicio los valida igual que si vinieran de la API. */
const asInput = <T>(values: FieldValues) => values as unknown as T;

function crear(db: Parameters<typeof createObjetivo>[0], values: FieldValues, now: Date): RecordView {
  const objetivo = createObjetivo(db, asInput<ObjetivoInput>(values), now);
  if (objetivo.tipo !== 'plata') return view(objetivo);
  return view(objetivo, { notice: `💡 Cuando juntes algo: sumé 50.000 - ${objetivo.code}` });
}

export default defineAreaRecords({
  find(db, code) {
    const objetivo = findObjetivo(db, code);
    return objetivo ? view(objetivo) : null;
  },
  update: (db, code, patch, now) => view(updateObjetivo(db, code, asInput<Partial<ObjetivoInput>>(patch), now)),
  delete: (db, code) => view(deleteObjetivo(db, code)),
  commands: {
    personal: crear,
    plata: crear,
    sumar(db, values, now) {
      const { objetivo, llego } = sumarAObjetivo(db, asInput<{ monto: number; objetivo?: string | null }>(values), now);
      return view(objetivo, {
        action: `+ ${formatMoney(values.monto as number)}`,
        fields: soloElTitulo(objetivo),
        notice: `${objetivos.emoji} ${textoProgreso(objetivo)}`,
        ...(llego && !objetivo.cumplido ? { followUp: preguntaCumplido(todayISO(now)) } : {}),
      });
    },
    cumplido(db, values, now) {
      const { objetivo, yaEstaba } = marcarCumplido(db, String(values.objetivo), now);
      if (yaEstaba) return view(objetivo, { action: 'ya estaba cumplido' });
      const quedan = listObjetivos(db).enCurso.length;
      const siguen = quedan === 0 ? 'No te queda ninguno en curso.' : quedan === 1 ? 'Te queda 1 en curso.' : `Te quedan ${quedan} en curso.`;
      return view(objetivo, { action: 'cumplido', fields: soloElTitulo(objetivo), notice: `🎉 ¡Bien ahí! ${siguen}` });
    },
    'en-curso': (db, _values, now) => ({ answer: textoEnCurso(listObjetivos(db).enCurso, todayISO(now)) }),
  },
});
