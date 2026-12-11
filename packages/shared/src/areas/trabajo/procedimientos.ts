import type { FieldDefinition } from '../../area.ts';
import { splitLines } from '../../fields.ts';

/**
 * Trabajo, procedimientos: cómo se hace cada trabajo, con detalles, el paso a
 * paso y las herramientas que usa. Código T. El paso a paso se carga cómodo
 * desde la PC (un paso por renglón); el bot los anota con título y detalles,
 * y los muestra con `ver`.
 */

const TITULO: FieldDefinition = { key: 'titulo', label: 'Título', type: 'text', required: true, maxLength: 200, hint: 'Ej.: purgar un calefactor' };
const DETALLES: FieldDefinition = {
  key: 'detalles',
  label: 'Detalles',
  type: 'text',
  multiline: true,
  maxLength: 5000,
  hint: 'Cuándo se hace, precauciones, materiales…',
};
const PASOS: FieldDefinition = {
  key: 'pasos',
  label: 'Pasos',
  type: 'text',
  numbered: 'paso',
  maxLength: 10000,
  hint: 'Un paso por renglón (se numeran solos)',
};
const HERRAMIENTAS: FieldDefinition = {
  key: 'herramientas',
  label: 'Herramientas',
  type: 'text',
  maxLength: 1000,
  hint: 'Separadas por comas. Ej.: llave Stillson, detector de fugas',
};

/** Todos los campos de un procedimiento (ver, editar y el formulario de la PC). */
export const CAMPOS_PROCEDIMIENTO: FieldDefinition[] = [TITULO, DETALLES, PASOS, HERRAMIENTAS];

/** Lo que se escribe en el bot: `procedimiento título - detalles`. El paso a paso, desde la PC o con `editar T7 pasos - …`. */
export const CAMPOS_PROCEDIMIENTO_BOT: FieldDefinition[] = [TITULO, DETALLES];

export interface Procedimiento {
  /** T1, T2… */
  code: string;
  titulo: string;
  detalles: string | null;
  /** Un paso por renglón, sin numerar (ver `pasosDe`). */
  pasos: string | null;
  /** Nombres separados por comas (ver `herramientasDe`). */
  herramientas: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProcedimientoInput {
  titulo: string;
  detalles?: string | null;
  pasos?: string | null;
  herramientas?: string | null;
}

/** Los pasos de un procedimiento, en orden. */
export const pasosDe = (procedimiento: Pick<Procedimiento, 'pasos'>): string[] => splitLines(procedimiento.pasos);

/**
 * El paso a paso como se guarda: un paso por renglón, sin numeración ni
 * viñetas ni renglones vacíos (así se puede pegar una lista ya numerada).
 * `null` si no queda ninguno.
 */
export function normalizarPasos(text: string | null | undefined): string | null {
  const pasos = splitLines(text);
  return pasos.length > 0 ? pasos.join('\n') : null;
}

/** Las herramientas que usa: `llave Stillson, detector de fugas` → dos nombres. */
export function herramientasDe(procedimiento: Pick<Procedimiento, 'herramientas'>): string[] {
  return (procedimiento.herramientas ?? '')
    .split(/[,;\n]/)
    .map((nombre) => nombre.trim())
    .filter((nombre) => nombre !== '');
}

// Respuestas de la API (`/areas/trabajo/procedimientos…`).
export interface ProcedimientosResponse {
  /** Por título. */
  procedimientos: Procedimiento[];
}
export interface ProcedimientoResponse {
  procedimiento: Procedimiento;
}
