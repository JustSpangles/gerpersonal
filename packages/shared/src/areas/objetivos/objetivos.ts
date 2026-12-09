import type { FieldDefinition } from '../../area.ts';
import { compareDeadlines } from '../../dates.ts';
import { formatMoney } from '../../money.ts';

/**
 * Objetivos (código O): personales (`correr 10 km`) o de plata (`juntar
 * $ 500.000 para las vacaciones`). Los de plata llevan la meta y cuánto se
 * lleva juntado. Están en curso hasta que se marcan cumplidos; ahí guardan
 * el día en que se cumplieron.
 * Campos, tipos y contratos de la API, compartidos por el núcleo y la PC.
 */

export const TIPOS_OBJETIVO = ['personal', 'plata'] as const;
export type TipoObjetivo = (typeof TIPOS_OBJETIVO)[number];

const TIPO: FieldDefinition = {
  key: 'tipo',
  label: 'Tipo',
  type: 'enum',
  options: [...TIPOS_OBJETIVO],
  optionLabels: { personal: 'Personal', plata: 'De plata' },
  required: true,
};
const TITULO: FieldDefinition = { key: 'titulo', label: 'Qué', type: 'text', required: true, hint: 'Ej.: correr 10 km' };
/** En los de plata, el qué es para qué se junta. */
const TITULO_PLATA: FieldDefinition = { ...TITULO, hint: 'Para qué es. Ej.: vacaciones en Bariloche' };
const META_OBLIGATORIA: FieldDefinition = {
  key: 'meta',
  label: 'Meta',
  type: 'money',
  required: true,
  hint: 'Cuánta plata querés juntar. Ej.: 500.000',
  summaryWithLabel: true,
};
/** En el registro la meta puede faltar: los personales no tienen (el servicio la exige en los de plata). */
const META: FieldDefinition = { ...META_OBLIGATORIA, required: false };
const PROGRESO: FieldDefinition = {
  key: 'progreso',
  label: 'Llevás',
  type: 'money',
  hint: 'Cuánto juntaste hasta ahora',
  summaryWithLabel: true,
  // Recién anotado no lleva nada: en la confirmación no hace falta decirlo.
  summaryOmit: 0,
};
/** Se puede saltear: `objetivo leer 12 libros - uno por mes` es una nota. */
const LIMITE: FieldDefinition = {
  key: 'limite',
  label: 'Fecha límite',
  type: 'date',
  future: true,
  skippable: true,
  hint: 'Ej.: 31/12',
  summaryWithLabel: true,
};
const NOTA: FieldDefinition = { key: 'nota', label: 'Nota', type: 'text' };
const CUMPLIDO: FieldDefinition = {
  key: 'cumplido',
  label: 'Cumplido',
  type: 'date',
  hint: 'El día que lo cumpliste. Vacío, sigue en curso',
  summaryWithLabel: true,
};

/** `objetivo qué - fecha límite - nota` (el tipo lo pone la palabra clave). */
export const CAMPOS_OBJETIVO_PERSONAL: FieldDefinition[] = [TIPO, TITULO, LIMITE, NOTA];

/** `ahorrar meta - qué - fecha límite - nota` (el tipo lo pone la palabra clave). */
export const CAMPOS_OBJETIVO_PLATA: FieldDefinition[] = [TIPO, META_OBLIGATORIA, TITULO_PLATA, LIMITE, NOTA];

/** Todos los campos de un objetivo (validación del servicio y la API). La meta y lo que se lleva, solo en los de plata. */
export const CAMPOS_OBJETIVO: FieldDefinition[] = [TIPO, TITULO, META, PROGRESO, LIMITE, NOTA, CUMPLIDO];

/** Los campos que tiene un objetivo de ese tipo (ver y editar en el bot, formulario de editar en la PC). */
export function camposDeObjetivo(tipo: TipoObjetivo): FieldDefinition[] {
  return tipo === 'plata'
    ? CAMPOS_OBJETIVO.map((field) => (field === TITULO ? TITULO_PLATA : field))
    : CAMPOS_OBJETIVO.filter((field) => field.key !== 'meta' && field.key !== 'progreso');
}

/** Formulario de la PC para anotar uno nuevo, sin el tipo (lo da el botón que se toca). */
export function camposNuevoObjetivo(tipo: TipoObjetivo): FieldDefinition[] {
  return tipo === 'plata' ? [TITULO_PLATA, META_OBLIGATORIA, PROGRESO, LIMITE, NOTA] : [TITULO, LIMITE, NOTA];
}

/** El código de un objetivo en los comandos que lo marcan (`cumplí O2`). */
export const CAMPO_CODIGO_OBJETIVO: FieldDefinition = {
  key: 'objetivo',
  label: 'Objetivo',
  type: 'text',
  required: true,
  hint: 'El código del objetivo, ej.: O2',
};

/** `sumé monto - objetivo`: el código se puede omitir si hay uno solo de plata en curso. */
export const CAMPOS_SUMAR: FieldDefinition[] = [
  { key: 'monto', label: 'Monto', type: 'money', required: true, hint: 'Cuánto sumás. Ej.: 50.000' },
  {
    ...CAMPO_CODIGO_OBJETIVO,
    required: false,
    hint: 'El código del objetivo, ej.: O2. Si tenés uno solo de plata en curso, no hace falta',
  },
];

export interface Objetivo {
  /** O1, O2… */
  code: string;
  tipo: TipoObjetivo;
  titulo: string;
  nota: string | null;
  /** Fecha límite (AAAA-MM-DD), o `null` si no tiene. */
  limite: string | null;
  /** Meta en centavos (solo los de plata). */
  meta: number | null;
  /** Lo juntado hasta ahora, en centavos (0 en los personales). */
  progreso: number;
  /** Día en que se cumplió (AAAA-MM-DD), o `null` si sigue en curso. */
  cumplido: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ObjetivoInput {
  tipo: TipoObjetivo;
  titulo: string;
  nota?: string | null;
  limite?: string | null;
  /** Obligatoria en los de plata; los personales no tienen. */
  meta?: number | null;
  /** Vacío o `null`: 0. */
  progreso?: number | null;
  /** Vacío o `null`: en curso. */
  cumplido?: string | null;
}

/** Sumar plata a lo juntado de un objetivo (`POST /objetivos/:code/sumar`). */
export interface SumarInput {
  /** En centavos, mayor a 0. */
  monto: number;
}

/** Qué porcentaje de la meta se lleva (redondeado para abajo; puede pasar de 100). `null` si no es de plata. */
export function porcentajeObjetivo(objetivo: Pick<Objetivo, 'meta' | 'progreso'>): number | null {
  if (!objetivo.meta) return null;
  return Math.floor((objetivo.progreso * 100) / objetivo.meta);
}

/** Llegó a la meta (o la pasó). Los personales nunca "llegan": se marcan cumplidos. */
export function llegoALaMeta(objetivo: Pick<Objetivo, 'meta' | 'progreso'>): boolean {
  return objetivo.meta !== null && objetivo.progreso >= objetivo.meta;
}

/** `$ 150.000 de $ 500.000 (30 %)`. Vacío si no es de plata. */
export function textoAvance(objetivo: Pick<Objetivo, 'meta' | 'progreso'>): string {
  if (objetivo.meta === null) return '';
  return `${formatMoney(objetivo.progreso)} de ${formatMoney(objetivo.meta)} (${porcentajeObjetivo(objetivo)} %)`;
}

/** `$ 150.000 de $ 500.000 (30 %) · faltan $ 350.000`, o `¡llegaste a la meta!`. Vacío si no es de plata. */
export function textoProgreso(objetivo: Pick<Objetivo, 'meta' | 'progreso'>): string {
  if (objetivo.meta === null) return '';
  const falta = llegoALaMeta(objetivo) ? '¡llegaste a la meta!' : `faltan ${formatMoney(objetivo.meta - objetivo.progreso)}`;
  return `${textoAvance(objetivo)} · ${falta}`;
}

/** En curso en el orden en que se muestran: por fecha límite (la más cercana arriba) y al final los que no tienen. */
export function ordenarEnCurso<T extends Pick<Objetivo, 'code' | 'limite'>>(objetivos: readonly T[]): T[] {
  return [...objetivos].sort(compareDeadlines);
}

// Respuestas de la API (`/areas/objetivos/...`).
export interface ObjetivosResponse {
  /** En el orden de `ordenarEnCurso`. */
  enCurso: Objetivo[];
  /** Del más reciente al más viejo. */
  cumplidos: Objetivo[];
}
export interface ObjetivoResponse {
  objetivo: Objetivo;
}
