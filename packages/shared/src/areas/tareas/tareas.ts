import type { FieldDefinition } from '../../area.ts';
import { compareDeadlines } from '../../dates.ts';

/**
 * Tareas: cosas para hacer (código A), con o sin fecha límite. Una tarea está
 * pendiente hasta que se marca hecha; ahí guarda el día en que se hizo.
 * Campos, tipos y contratos de la API, compartidos por el núcleo y la PC.
 */

const TITULO: FieldDefinition = { key: 'titulo', label: 'Qué', type: 'text', required: true, hint: 'Ej.: comprar cables' };
/**
 * Se puede saltear: `tarea llamar a Juan - por el presupuesto` es una nota.
 * Una fecha mal escrita (`31/02`) igual se avisa.
 */
const LIMITE: FieldDefinition = {
  key: 'limite',
  label: 'Fecha límite',
  type: 'date',
  future: true,
  skippable: true,
  hint: 'Ej.: 20/12 o mañana',
  summaryWithLabel: true,
};
const NOTA: FieldDefinition = { key: 'nota', label: 'Nota', type: 'text' };
const HECHA: FieldDefinition = {
  key: 'hecha',
  label: 'Hecha',
  type: 'date',
  hint: 'El día que la hiciste. Vacía, sigue pendiente',
  summaryWithLabel: true,
};

/** Lo que se escribe en el bot: `tarea qué - fecha límite - nota`. También el formulario para anotar una en la PC. */
export const CAMPOS_TAREA: FieldDefinition[] = [TITULO, LIMITE, NOTA];

/** Todos los campos de una tarea (ver, editar y el formulario de editar en la PC). */
export const CAMPOS_REGISTRO_TAREA: FieldDefinition[] = [...CAMPOS_TAREA, HECHA];

/** El código de una tarea en los comandos que la marcan (`hecha A3`). */
export const CAMPO_CODIGO_TAREA: FieldDefinition = {
  key: 'tarea',
  label: 'Tarea',
  type: 'text',
  required: true,
  hint: 'El código de la tarea, ej.: A3',
};

export interface Tarea {
  /** A1, A2… */
  code: string;
  titulo: string;
  nota: string | null;
  /** Fecha límite (AAAA-MM-DD), o `null` si no tiene. */
  limite: string | null;
  /** Día en que se hizo (AAAA-MM-DD), o `null` si está pendiente. */
  hecha: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TareaInput {
  titulo: string;
  nota?: string | null;
  limite?: string | null;
  /** Vacía o `null`: pendiente. */
  hecha?: string | null;
}

/**
 * Cómo está una tarea pendiente respecto de hoy: vencida (la fecha límite ya
 * pasó), vence hoy, con fecha más adelante, o sin fecha.
 */
export type EstadoTarea = 'vencida' | 'hoy' | 'proxima' | 'sin-fecha' | 'hecha';

export function estadoTarea(tarea: Pick<Tarea, 'limite' | 'hecha'>, hoy: string): EstadoTarea {
  if (tarea.hecha) return 'hecha';
  if (!tarea.limite) return 'sin-fecha';
  if (tarea.limite < hoy) return 'vencida';
  return tarea.limite === hoy ? 'hoy' : 'proxima';
}

/** Pendientes en el orden en que se muestran: las vencidas arriba, después por fecha y al final las que no tienen. */
export function ordenarPendientes<T extends Pick<Tarea, 'code' | 'limite'>>(tareas: readonly T[]): T[] {
  return [...tareas].sort(compareDeadlines);
}

// Respuestas de la API (`/areas/tareas/...`).
export interface TareasResponse {
  /** En el orden de `ordenarPendientes`. */
  pendientes: Tarea[];
  /** De la más reciente a la más vieja. */
  hechas: Tarea[];
}
export interface TareaResponse {
  tarea: Tarea;
}
