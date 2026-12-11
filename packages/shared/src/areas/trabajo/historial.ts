import type { Foto } from '../../api.ts';
import type { FieldDefinition } from '../../area.ts';
import type { Cliente } from './clientes.ts';

/**
 * Trabajo, historial: los trabajos que hizo Ger, del más nuevo al más viejo,
 * con fecha, cliente, qué hizo, comentarios y fotos o videos. Código T.
 */

const TRABAJO: FieldDefinition = {
  key: 'trabajo',
  label: 'Qué hiciste',
  type: 'text',
  required: true,
  maxLength: 300,
  hint: 'Ej.: cambio de flexible de la cocina',
};
/**
 * Se puede saltear: `trabajo cambio de flexible - Gómez` no tiene fecha (es
 * hoy) y `trabajo cambio de flexible - ayer - Gómez` sí. Una fecha mal
 * escrita (`31/02`) igual se avisa.
 */
const FECHA: FieldDefinition = { key: 'fecha', label: 'Fecha', type: 'date', default: 'today', skippable: true };
const CLIENTE: FieldDefinition = {
  key: 'cliente',
  label: 'Cliente',
  type: 'text',
  maxLength: 200,
  hint: 'Nombre, apellido o código (T3). Si no está, se anota como cliente nuevo',
};
const COMENTARIOS: FieldDefinition = { key: 'comentarios', label: 'Comentarios', type: 'text', multiline: true, maxLength: 5000 };

/**
 * Campos de un trabajo, en el orden del bot:
 * `trabajo qué hiciste - fecha - cliente - comentarios` (la fecha se puede saltear).
 */
export const CAMPOS_TRABAJO: FieldDefinition[] = [TRABAJO, FECHA, CLIENTE, COMENTARIOS];

/** El filtro de las consultas del bot (`trabajos gómez`, `clientes gómez`, `procedimientos calefactor`). */
export const CAMPO_BUSCAR: FieldDefinition = {
  key: 'buscar',
  label: 'Buscar',
  type: 'text',
  maxLength: 100,
  hint: 'Parte de un nombre, una dirección o un trabajo',
};

export interface Trabajo {
  /** T1, T2… */
  code: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** Qué hizo. */
  trabajo: string;
  /** `Juan Gómez (T3)` (ver `etiquetaCliente`), o `null` si no tiene. Es lo que se edita en la PC. */
  cliente: string | null;
  /** Código del cliente, o `null`. */
  clienteCode: string | null;
  comentarios: string | null;
  /** Fotos y videos, del más viejo al más nuevo. */
  fotos: Foto[];
  createdAt: string;
  updatedAt: string;
}

export interface TrabajoInput {
  trabajo: string;
  /** Si falta, hoy. */
  fecha?: string;
  /**
   * El cliente como se escribe: su código (`T3`), `Juan Gómez (T3)`, o su
   * nombre o apellido. Si no hay ninguno con ese nombre, se anota uno nuevo.
   * `null` o vacío: sin cliente.
   */
  cliente?: string | null;
  comentarios?: string | null;
}

/** Filtros de `GET /trabajos`. */
export interface FiltrosTrabajos {
  /** Solo los de este cliente (código). */
  cliente?: string;
  /** Texto que aparece en el trabajo, los comentarios o el nombre del cliente. */
  buscar?: string;
  /** AAAA-MM-DD */
  desde?: string;
  hasta?: string;
  limit?: number;
}

// Respuestas de la API (`/areas/trabajo/trabajos…`).
export interface TrabajosResponse {
  /** Del más nuevo al más viejo. */
  trabajos: Trabajo[];
}
export interface TrabajoResponse {
  trabajo: Trabajo;
  /** Si al guardarlo se anotó un cliente nuevo (escrito por nombre y no había ninguno), ese cliente. */
  clienteNuevo?: Cliente;
}
