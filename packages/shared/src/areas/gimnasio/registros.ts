import type { Foto } from '../../api.ts';
import type { FieldDefinition } from '../../area.ts';

/**
 * Gimnasio: tres registros con código G (un solo contador para los tres):
 * ejercicios (con sus series), peso corporal y fotos de progreso.
 * Campos, tipos y contratos de la API, compartidos por el núcleo y la PC.
 */

export const POSES = ['frente', 'perfil', 'espalda'] as const;
export type Pose = (typeof POSES)[number];

const FECHA: FieldDefinition = { key: 'fecha', label: 'Fecha', type: 'date', default: 'today' };
/** La nota va antes que la fecha, como en Finanzas; si lo último es una fecha, va a la fecha (`peso 80,5 - ayer`). */
const NOTA: FieldDefinition = { key: 'nota', label: 'Nota', type: 'text', skipIfNextFits: true };

/** Cómo se sintió el ejercicio, del 1 al 10 (10 = lo más difícil). */
const DIFICULTAD: FieldDefinition = {
  key: 'dificultad',
  label: 'Dificultad',
  type: 'int',
  min: 1,
  max: 10,
  skippable: true,
  hint: 'Cómo lo sentiste, del 1 al 10 (10 = lo más difícil). Si es sin peso, dejá el peso vacío: hice dominadas - 3x8 - - 7',
};

/**
 * Campos de un ejercicio, en el orden en que se escriben en el bot:
 * `hice press banca - 3x10 - 60 - 8 - me costó la última - ayer`.
 * La dificultad se puede saltear: si en su lugar va texto, es la nota.
 */
export const CAMPOS_EJERCICIO: FieldDefinition[] = [
  { key: 'ejercicio', label: 'Ejercicio', type: 'text', required: true, hint: 'Ej.: press banca, sentadilla' },
  {
    key: 'series',
    label: 'Series',
    type: 'list',
    integer: true,
    min: 1,
    max: 999,
    maxItems: 20,
    required: true,
    hint: '3x10 (3 series de 10) o 10/8/6 (una por serie)',
  },
  {
    key: 'peso',
    label: 'Peso',
    type: 'list',
    unit: 'kg',
    min: 0.5,
    max: 1000,
    maxItems: 20,
    hint: 'En kg: uno para todas (60) o uno por serie (50/55/60). Sin peso: con el cuerpo',
  },
  DIFICULTAD,
  NOTA,
  FECHA,
];

export const CAMPOS_PESO: FieldDefinition[] = [
  { key: 'peso', label: 'Peso', type: 'number', unit: 'kg', min: 20, max: 400, required: true, hint: 'En kg. Ej.: 80,5' },
  NOTA,
  FECHA,
];

export const CAMPOS_PROGRESO: FieldDefinition[] = [
  { key: 'pose', label: 'Pose', type: 'enum', options: [...POSES], default: 'frente' },
  NOTA,
  FECHA,
];

// --- Ejercicios -----------------------------------------------------------------

/** Una serie: repeticiones y peso en kg (`null` = con el peso del cuerpo). */
export interface Serie {
  repeticiones: number;
  peso: number | null;
}

export interface Ejercicio {
  /** G1, G2… */
  code: string;
  ejercicio: string;
  /** Repeticiones de cada serie, texto canónico del campo `list`: `10/8/6`, `10/10/10`. */
  series: string;
  /** Peso en kg: uno para todas (`60`) o uno por serie (`50/55/60`); `null` = sin peso. */
  peso: string | null;
  /** Las series una por una. */
  detalle: Serie[];
  /** Cómo se sintió, del 1 al 10 (10 = lo más difícil), o `null`. */
  dificultad: number | null;
  /** AAAA-MM-DD */
  fecha: string;
  nota: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EjercicioInput {
  ejercicio: string;
  series: string;
  peso?: string | null;
  dificultad?: number | null;
  fecha?: string | null;
  nota?: string | null;
}

export interface FiltrosEjercicios {
  /** Desde esta fecha (incluida), AAAA-MM-DD. */
  desde?: string;
  /** Hasta esta fecha (incluida), AAAA-MM-DD. */
  hasta?: string;
  /** Nombre del ejercicio, sin importar mayúsculas ni tildes. */
  ejercicio?: string;
  limit?: number;
}

/**
 * La mejor serie de un ejercicio: la de más peso; si empatan, la de más
 * repeticiones; si siguen empatadas, la primera vez. Sin peso, la de más repeticiones.
 */
export interface RecordEjercicio {
  ejercicio: string;
  /** El registro donde se hizo. */
  code: string;
  fecha: string;
  repeticiones: number;
  peso: number | null;
}

/** Un ejercicio que superó el récord que había. */
export interface NuevoRecord {
  actual: RecordEjercicio;
  anterior: RecordEjercicio;
}

/** Un día de un ejercicio, para el gráfico de evolución. */
export interface DiaEjercicio {
  fecha: string;
  /** El peso más alto del día (`null` si fue sin peso). */
  pesoMax: number | null;
  /** Repeticiones de la serie más pesada (sin peso: las más repeticiones). */
  repeticiones: number;
  series: number;
  totalRepeticiones: number;
  /** Σ repeticiones × peso, en kg (0 sin peso). */
  volumen: number;
}

// --- Peso corporal y fotos de progreso ---------------------------------------------

export interface PesoCorporal {
  code: string;
  /** En kg. */
  peso: number;
  fecha: string;
  nota: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PesoInput {
  peso: number;
  fecha?: string | null;
  nota?: string | null;
}

export interface FiltrosPesos {
  desde?: string;
  hasta?: string;
  limit?: number;
}

export interface Progreso {
  code: string;
  pose: Pose;
  fecha: string;
  nota: string | null;
  /** De la más vieja a la más nueva. El comparador usa la primera. */
  fotos: Foto[];
  createdAt: string;
  updatedAt: string;
}

export interface ProgresoInput {
  pose?: Pose | null;
  fecha?: string | null;
  nota?: string | null;
}

export interface FiltrosProgreso {
  pose?: Pose;
  limit?: number;
}

// --- Respuestas de la API (`/areas/gimnasio/...`) ---------------------------------

export interface EjerciciosResponse {
  ejercicios: Ejercicio[];
}
export interface EjercicioResponse {
  ejercicio: Ejercicio;
  /** Solo al crear: el récord que superó, si superó alguno. */
  nuevoRecord?: NuevoRecord | null;
}
export interface NombresResponse {
  nombres: string[];
}
export interface RecordsResponse {
  records: RecordEjercicio[];
}
export interface EvolucionResponse {
  /** El nombre como está guardado. */
  ejercicio: string;
  dias: DiaEjercicio[];
}
export interface PesosResponse {
  pesos: PesoCorporal[];
}
export interface PesoResponse {
  peso: PesoCorporal;
}
/** `GET /resumen-peso`: el primero y el último de todos, y cuántos hay. */
export interface ResumenPeso {
  primero: PesoCorporal | null;
  ultimo: PesoCorporal | null;
  cantidad: number;
}
export interface ProgresosResponse {
  progresos: Progreso[];
}
export interface ProgresoResponse {
  progreso: Progreso;
}

// --- Textos (bot y PC) -------------------------------------------------------------

const kg = (peso: number) => `${String(peso).replace('.', ',')} kg`;

/** `60 kg × 6`, o `8 repeticiones` si fue sin peso. */
export function describirSerie(serie: { peso: number | null; repeticiones: number }): string {
  if (serie.peso !== null) return `${kg(serie.peso)} × ${serie.repeticiones}`;
  return serie.repeticiones === 1 ? '1 repetición' : `${serie.repeticiones} repeticiones`;
}

/** `🏆 ¡Récord en press banca! 60 kg × 6 (antes: 57,5 kg × 8)` */
export function textoNuevoRecord({ actual, anterior }: NuevoRecord): string {
  return `🏆 ¡Récord en ${actual.ejercicio}! ${describirSerie(actual)} (antes: ${describirSerie(anterior)})`;
}
