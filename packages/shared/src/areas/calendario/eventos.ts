import type { FieldDefinition } from '../../area.ts';
import type { TipoMovimiento } from '../finanzas/movimientos.ts';

/**
 * Calendario: eventos y responsabilidades (código E), con aviso opcional por
 * WhatsApp 3 días antes, o 7 y 3 días antes. Los pagos de cuotas que agenda
 * Finanzas también son eventos, marcados con su cuota.
 * Campos, tipos y contratos de la API, compartidos por el núcleo y la PC.
 */

export const AVISOS = ['no', '3', '7'] as const;
export type Aviso = (typeof AVISOS)[number];

/** Cuántos días antes se avisa: `3` → [3]; `7` → [7, 3]; `no` → []. */
export function diasDeAviso(aviso: Aviso): number[] {
  return aviso === '7' ? [7, 3] : aviso === '3' ? [3] : [];
}

const FECHA: FieldDefinition = { key: 'fecha', label: 'Fecha', type: 'date', required: true, future: true, hint: 'Ej.: 19/12 o mañana' };
const HORA: FieldDefinition = {
  key: 'hora',
  label: 'Hora',
  type: 'time',
  skippable: true,
  hint: 'Ej.: 21:30. Si no va, es para todo el día',
};
const TITULO: FieldDefinition = { key: 'titulo', label: 'Qué', type: 'text', required: true, hint: 'Ej.: cenar con papá' };
const MENSAJE: FieldDefinition = {
  key: 'mensaje',
  label: 'Mensaje',
  type: 'text',
  hint: 'Lo que querés que te diga el bot cuando te lo recuerde',
};
const AVISO: FieldDefinition = {
  key: 'aviso',
  label: 'Aviso',
  type: 'enum',
  options: [...AVISOS],
  optionLabels: { no: 'Sin aviso', '3': '3 días antes', '7': '7 y 3 días antes' },
  default: 'no',
  // En la confirmación: `aviso 3 días antes`, y nada si no hay aviso.
  summaryWithLabel: true,
  summaryOmit: 'no',
};

/**
 * Lo que se escribe en el bot: `agendar fecha - hora - qué - mensaje`. La hora
 * se puede saltear (`agendar 19/12 - cenar con papá`). El aviso no se escribe:
 * el bot lo pregunta después de agendar.
 */
export const CAMPOS_AGENDAR: FieldDefinition[] = [FECHA, HORA, TITULO, MENSAJE];

/** Todos los campos de un evento (ver, editar y el formulario de la PC). */
export const CAMPOS_EVENTO: FieldDefinition[] = [...CAMPOS_AGENDAR, AVISO];

/** Un evento que es el pago de una cuota (lo agenda Finanzas). */
export interface CuotaAgendada {
  tipo: TipoMovimiento;
  /** El concepto de Finanzas (`Mercado Crédito`). */
  concepto: string;
  numero: number;
  total: number | null;
  /** Monto de la cuota, en centavos. */
  monto: number;
  /** Ya se anotó esa cuota en Finanzas: no hace falta avisar. */
  pagada: boolean;
}

export interface Evento {
  /** E1, E2… */
  code: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** HH:MM, o `null` si es para todo el día. */
  hora: string | null;
  titulo: string;
  /** Lo que el bot dice al recordarlo. */
  mensaje: string | null;
  aviso: Aviso;
  /** Si es el pago de una cuota, cuál. */
  cuota: CuotaAgendada | null;
  createdAt: string;
  updatedAt: string;
}

export interface EventoInput {
  fecha: string;
  hora?: string | null;
  titulo: string;
  mensaje?: string | null;
  aviso?: Aviso | null;
}

export interface FiltrosEventos {
  /** Desde esta fecha (incluida), AAAA-MM-DD. */
  desde?: string;
  /** Hasta esta fecha (incluida), AAAA-MM-DD. */
  hasta?: string;
  limit?: number;
}

/** Lo que se muestra en un día: un evento, o los pagos de cuotas juntos si son más de uno. */
export type ItemDia = { tipo: 'evento'; evento: Evento } | { tipo: 'cuotas'; eventos: Evento[] };

/** El nombre de lo que hay en un día: el del evento, o "Pago de cuotas" si son varias cuotas. */
export function nombreItem(item: ItemDia): string {
  return item.tipo === 'evento' ? item.evento.titulo : 'Pago de cuotas';
}

/**
 * Los eventos de un día, para mostrar o avisar: los que no son cuotas, por
 * hora (los de todo el día primero), y las cuotas al final: si es una sola,
 * con su nombre; si son varias, juntas como "Pago de cuotas".
 */
export function itemsDelDia(eventos: readonly Evento[]): ItemDia[] {
  const porHora = (a: Evento, b: Evento) => (a.hora ?? '').localeCompare(b.hora ?? '') || a.code.localeCompare(b.code, 'es', { numeric: true });
  const comunes = eventos.filter((e) => !e.cuota).sort(porHora);
  const cuotas = eventos.filter((e) => e.cuota).sort(porHora);
  const items: ItemDia[] = comunes.map((evento) => ({ tipo: 'evento', evento }));
  if (cuotas.length === 1) items.push({ tipo: 'evento', evento: cuotas[0]! });
  else if (cuotas.length > 1) items.push({ tipo: 'cuotas', eventos: cuotas });
  return items;
}

// Respuestas de la API (`/areas/calendario/...`).
export interface EventosResponse {
  eventos: Evento[];
}
export interface EventoResponse {
  evento: Evento;
}

/** Agendar los pagos que faltan de un plan de cuotas de Finanzas. */
export interface AgendarCuotasInput {
  tipo: TipoMovimiento;
  concepto: string;
}
export interface AgendarCuotasResponse {
  /** Los eventos nuevos. */
  agendados: Evento[];
  /** Cuántas cuotas ya estaban agendadas (no se repiten). */
  yaEstaban: number;
}
