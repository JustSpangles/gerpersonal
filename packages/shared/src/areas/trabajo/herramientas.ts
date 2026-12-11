import type { FieldDefinition } from '../../area.ts';
import { normalizeText } from '../../text.ts';

/**
 * Trabajo, herramientas: las que Ger tiene y las que le faltan, con para qué
 * tareas sirven. Código T (comparten el contador con los demás registros de
 * Trabajo). Campos, tipos y contratos de la API, compartidos por el núcleo y la PC.
 */

export const ESTADOS_HERRAMIENTA = ['tengo', 'falta'] as const;
export type EstadoHerramienta = (typeof ESTADOS_HERRAMIENTA)[number];

const NOMBRE: FieldDefinition = { key: 'nombre', label: 'Nombre', type: 'text', required: true, maxLength: 200, hint: 'Ej.: llave Stillson 14"' };
const ESTADO: FieldDefinition = {
  key: 'estado',
  label: 'Estado',
  type: 'enum',
  options: [...ESTADOS_HERRAMIENTA],
  optionLabels: { tengo: 'La tengo', falta: 'Me falta' },
  default: 'tengo',
};
const USOS: FieldDefinition = { key: 'usos', label: 'Para qué', type: 'text', multiline: true, hint: 'Para qué tareas sirve' };
const NOTA: FieldDefinition = { key: 'nota', label: 'Nota', type: 'text', multiline: true, hint: 'Marca, medida, dónde comprarla, precio…' };

/**
 * Todos los campos de una herramienta (ver, editar y el formulario de la PC).
 * En el bot, `herramienta` y `me falta` fijan el estado: se escribe
 * `nombre - para qué - nota`.
 */
export const CAMPOS_HERRAMIENTA: FieldDefinition[] = [NOMBRE, ESTADO, USOS, NOTA];

/** La herramienta en `conseguí T4` (o su nombre: `conseguí detector de fugas`). */
export const CAMPO_CUAL_HERRAMIENTA: FieldDefinition = {
  key: 'herramienta',
  label: 'Herramienta',
  type: 'text',
  required: true,
  hint: 'El código (T4) o el nombre',
};

export interface Herramienta {
  /** T1, T2… */
  code: string;
  nombre: string;
  estado: EstadoHerramienta;
  /** Para qué tareas sirve. */
  usos: string | null;
  nota: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HerramientaInput {
  nombre: string;
  /** Si falta, `tengo`. */
  estado?: EstadoHerramienta;
  usos?: string | null;
  nota?: string | null;
}

/** Orden de las listas: por nombre, sin mayúsculas ni tildes. */
export function compararPorNombre(a: { nombre: string; code: string }, b: { nombre: string; code: string }): number {
  return normalizeText(a.nombre).localeCompare(normalizeText(b.nombre), 'es') || a.code.localeCompare(b.code, 'es', { numeric: true });
}

// Respuestas de la API (`/areas/trabajo/herramientas…`).
export interface HerramientasResponse {
  /** Las que tiene, por nombre. */
  tengo: Herramienta[];
  /** Las que le faltan, por nombre. */
  faltan: Herramienta[];
}
export interface HerramientaResponse {
  herramienta: Herramienta;
}
