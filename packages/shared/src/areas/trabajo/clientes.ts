import type { FieldDefinition } from '../../area.ts';
import { formatCode, parseCode } from '../../codes.ts';
import { normalizeText } from '../../text.ts';
import type { Trabajo } from './historial.ts';

/**
 * Trabajo, clientes: nombre, apellido, dirección, teléfono e info adicional.
 * Sus trabajos salen del historial. Código T.
 */

const NOMBRE: FieldDefinition = { key: 'nombre', label: 'Nombre', type: 'text', required: true, maxLength: 100 };
const APELLIDO: FieldDefinition = { key: 'apellido', label: 'Apellido', type: 'text', maxLength: 100 };
const DIRECCION: FieldDefinition = { key: 'direccion', label: 'Dirección', type: 'text', maxLength: 300, hint: 'Calle y número, piso, barrio…' };
const TELEFONO: FieldDefinition = { key: 'telefono', label: 'Teléfono', type: 'text', maxLength: 50 };
const NOTA: FieldDefinition = {
  key: 'nota',
  label: 'Info adicional',
  type: 'text',
  multiline: true,
  hint: 'Qué artefactos tiene, horarios, cómo llegar…',
};

/**
 * Todos los campos de un cliente. En el bot, en este orden:
 * `cliente nombre - apellido - dirección - teléfono - info adicional`
 * (sin apellido, el lugar vacío: `cliente Doña Rosa - - Mitre 1234`).
 */
export const CAMPOS_CLIENTE: FieldDefinition[] = [NOMBRE, APELLIDO, DIRECCION, TELEFONO, NOTA];

export interface Cliente {
  /** T1, T2… */
  code: string;
  nombre: string;
  apellido: string | null;
  direccion: string | null;
  telefono: string | null;
  /** Info adicional. */
  nota: string | null;
  /** Cuántos trabajos tiene en el historial. */
  trabajos: number;
  /** Fecha del último trabajo (AAAA-MM-DD), o `null` si no tiene. */
  ultimoTrabajo: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClienteInput {
  nombre: string;
  apellido?: string | null;
  direccion?: string | null;
  telefono?: string | null;
  nota?: string | null;
}

/** `Juan Gómez` (o solo el nombre). */
export const nombreCliente = (cliente: Pick<Cliente, 'nombre' | 'apellido'>): string =>
  [cliente.nombre, cliente.apellido].filter(Boolean).join(' ');

/**
 * `Juan Gómez (T3)`: cómo se muestra el cliente de un trabajo, y lo que se
 * puede escribir para elegirlo (el código entre paréntesis lo identifica).
 */
export const etiquetaCliente = (cliente: Pick<Cliente, 'code' | 'nombre' | 'apellido'>): string =>
  `${nombreCliente(cliente)} (${cliente.code})`;

/**
 * El código de cliente escrito para un trabajo: `T3`, `t3` o al final entre
 * paréntesis (`Juan Gómez (T3)`, como lo muestra la PC). `null` si no hay.
 */
export function codigoEnTexto(text: string): string | null {
  const match = /^\s*([a-z]\d+)\s*$/i.exec(text) ?? /\(\s*([a-z]\d+)\s*\)\s*$/i.exec(text);
  const parsed = match ? parseCode(match[1]!) : null;
  return parsed ? formatCode(parsed.prefix, parsed.number) : null;
}

/** Un cliente nuevo a partir de lo que se escribió: la primera palabra es el nombre y el resto, el apellido. */
export function clienteDesdeTexto(text: string): ClienteInput {
  const [nombre = '', ...resto] = text.trim().split(/\s+/);
  return { nombre, apellido: resto.length > 0 ? resto.join(' ') : null };
}

/** El cliente tiene el texto buscado en el nombre, el apellido, la dirección o el teléfono (sin mayúsculas ni tildes). */
export function coincideCliente(cliente: Pick<Cliente, 'nombre' | 'apellido' | 'direccion' | 'telefono'>, buscado: string): boolean {
  const wanted = normalizeText(buscado);
  if (wanted === '') return true;
  const haystack = normalizeText([nombreCliente(cliente), cliente.direccion, cliente.telefono].filter(Boolean).join(' · '));
  return haystack.includes(wanted);
}

/** Orden de las listas: por apellido y nombre (sin apellido, por el nombre), sin mayúsculas ni tildes. */
export function compararClientes(a: Cliente, b: Cliente): number {
  const key = (c: Cliente) => normalizeText([c.apellido ?? c.nombre, c.nombre].join(' '));
  return key(a).localeCompare(key(b), 'es') || a.code.localeCompare(b.code, 'es', { numeric: true });
}

// Respuestas de la API (`/areas/trabajo/clientes…`).
export interface ClientesResponse {
  /** Por apellido y nombre. */
  clientes: Cliente[];
}
export interface ClienteResponse {
  cliente: Cliente;
}
/** `GET /clientes/:code`: el cliente y sus trabajos, del más nuevo al más viejo. */
export interface ClienteDetalleResponse {
  cliente: Cliente;
  trabajos: Trabajo[];
}
