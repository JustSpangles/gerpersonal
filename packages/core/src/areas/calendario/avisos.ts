import { addDays, daysBetween, formatDate, formatMoney, nowTime, todayISO, weekday } from '@ger/shared';
import { diasDeAviso, itemsDelDia, type Evento, type ItemDia } from '@ger/shared/areas/calendario/eventos.ts';
import type { Db } from '../../db/database.ts';
import { defineAvisos, type AvisoPendiente } from '../../scheduler.ts';
import {
  avisoEnviado,
  eventosConAviso,
  listEventos,
  marcarAvisoEnviado,
  marcarResumenEnviado,
  resumenEnviado,
  type EventoConId,
} from './service.ts';

/**
 * Avisos del Calendario por WhatsApp (hora de Argentina):
 * - **Resumen de la mañana**, desde las 07:00: lo que hay hoy. Solo si hay algo.
 * - **Avisos N días antes**, desde las 09:00 de ese día: 3 días antes, o 7 y 3.
 *   Si el núcleo estuvo apagado, avisa apenas vuelve (con los días que faltan de verdad).
 * Los pagos de cuotas del mismo día van juntos como "Pago de cuotas"; las
 * cuotas que ya se anotaron en Finanzas no se avisan.
 */

export const HORA_RESUMEN = '07:00';
export const HORA_AVISOS = '09:00';

/** `hoy`, `mañana`, `en 3 días`. */
function cuando(dias: number): string {
  if (dias <= 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  return `En ${dias} días`;
}

function fechaLarga(e: Pick<Evento, 'fecha' | 'hora'>): string {
  return `${weekday(e.fecha)} ${formatDate(e.fecha)}${e.hora ? `, ${e.hora}` : ''}`;
}

function lineaCuota(e: Evento): string {
  return `${e.titulo}${e.cuota?.monto ? ` · ${formatMoney(e.cuota.monto)}` : ''}`;
}

/** Un evento o los pagos de cuotas de un día, en una o varias líneas. */
function describirItem(item: ItemDia): string[] {
  if (item.tipo === 'cuotas') return ['pago de cuotas', ...item.eventos.map((e) => `• ${lineaCuota(e)}`)];
  const e = item.evento;
  return [e.cuota ? lineaCuota(e) : e.titulo, ...(e.mensaje ? [`💬 ${e.mensaje}`] : [])];
}

/** Aviso de unos días antes: `🔔 En 3 días (sábado 19/12, 21:30): cenar con papá` y el mensaje. */
export function textoAviso(hoy: string, item: ItemDia): string {
  const primero = item.tipo === 'evento' ? item.evento : item.eventos[0]!;
  const [titulo, ...resto] = describirItem(item);
  const hora = item.tipo === 'evento' ? primero.hora : null;
  return [`🔔 ${cuando(daysBetween(hoy, primero.fecha))} (${fechaLarga({ fecha: primero.fecha, hora })}): ${titulo}`, ...resto].join('\n');
}

/** Resumen de la mañana: lo de hoy, con la hora adelante. */
export function textoResumen(hoy: string, eventos: readonly Evento[]): string {
  const lineas = itemsDelDia(eventos).map((item) => {
    const [titulo, ...resto] = describirItem(item);
    const hora = item.tipo === 'evento' && item.evento.hora ? `${item.evento.hora} ` : '';
    return [`• ${hora}${titulo}`, ...resto.map((linea) => `  ${linea}`)].join('\n');
  });
  return [`☀️ ¡Buen día! Hoy, ${weekday(hoy)} ${formatDate(hoy)}:`, ...lineas].join('\n');
}

/** Momento (hora de Argentina) en que se agendó, para no avisar tarde lo que se agendó después. */
function agendadoEl(e: Evento): string {
  const at = new Date(e.createdAt);
  return `${todayISO(at)} ${nowTime(at)}`;
}

export function avisosPendientes(db: Db, now: Date): AvisoPendiente[] {
  const hoy = todayISO(now);
  const ahora = nowTime(now);
  const result: AvisoPendiente[] = [];

  // Resumen de la mañana: una vez por día, desde las 07:00, si hoy hay algo (sin las cuotas ya pagadas).
  if (ahora >= HORA_RESUMEN && !resumenEnviado(db, hoy)) {
    const deHoy = listEventos(db, { desde: hoy, hasta: hoy }).filter((e) => !e.cuota?.pagada);
    if (deHoy.length > 0) result.push({ texto: textoResumen(hoy, deHoy), marcar: () => marcarResumenEnviado(db, hoy, now) });
    else marcarResumenEnviado(db, hoy, now);
  }

  // Avisos N días antes que ya tocan, agrupados por (día del evento, días antes) para juntar las cuotas.
  const grupos = new Map<string, { dias: number; eventos: EventoConId[] }>();
  for (const e of eventosConAviso(db, hoy)) {
    for (const dias of diasDeAviso(e.aviso)) {
      const dia = addDays(e.fecha, -dias);
      if (dia > hoy || (dia === hoy && ahora < HORA_AVISOS)) continue; // todavía no
      if (avisoEnviado(db, e.id, dias)) continue;
      const yaNoHace =
        e.cuota?.pagada || // ya se pagó
        `${dia} ${HORA_AVISOS}` < agendadoEl(e) || // se agendó después: no se avisa tarde
        (dias === 7 && addDays(e.fecha, -3) <= hoy); // ya toca el de 3 días: con ese alcanza
      if (yaNoHace) {
        marcarAvisoEnviado(db, e.id, dias, now);
        continue;
      }
      const key = `${e.fecha}|${dias}|${e.cuota ? 'cuotas' : e.code}`;
      const grupo = grupos.get(key) ?? { dias, eventos: [] };
      grupo.eventos.push(e);
      grupos.set(key, grupo);
    }
  }
  for (const { dias, eventos } of grupos.values()) {
    for (const item of itemsDelDia(eventos)) {
      const incluidos = item.tipo === 'evento' ? [item.evento as EventoConId] : (item.eventos as EventoConId[]);
      result.push({
        texto: textoAviso(hoy, item),
        marcar: () => incluidos.forEach((e) => marcarAvisoEnviado(db, e.id, dias, now)),
      });
    }
  }
  return result;
}

export default defineAvisos(avisosPendientes);
