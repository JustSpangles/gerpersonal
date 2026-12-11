import {
  applyDefaults,
  fieldLabel,
  formatCode,
  isValidISODate,
  normalizeText,
  parseCode,
  validateValues,
  type FieldDefinition,
  type FieldValues,
} from '@ger/shared';
import {
  CAMPOS_CLIENTE,
  clienteDesdeTexto,
  codigoEnTexto,
  coincideCliente,
  compararClientes,
  etiquetaCliente,
  nombreCliente,
  type Cliente,
  type ClienteDetalleResponse,
  type ClienteInput,
} from '@ger/shared/areas/trabajo/clientes.ts';
import trabajo from '@ger/shared/areas/trabajo/definition.ts';
import {
  CAMPOS_HERRAMIENTA,
  compararPorNombre,
  type Herramienta,
  type HerramientaInput,
  type HerramientasResponse,
} from '@ger/shared/areas/trabajo/herramientas.ts';
import { CAMPOS_TRABAJO, type FiltrosTrabajos, type Trabajo, type TrabajoInput } from '@ger/shared/areas/trabajo/historial.ts';
import {
  CAMPOS_PROCEDIMIENTO,
  normalizarPasos,
  type Procedimiento,
  type ProcedimientoInput,
} from '@ger/shared/areas/trabajo/procedimientos.ts';
import { z } from 'zod';
import { transaction, type Db } from '../../db/database.ts';
import { nextCode } from '../../records/codes.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import { listAttachments, toFoto } from '../../records/service.ts';

/**
 * Trabajo (gasista): toda la lógica de las herramientas, los procedimientos,
 * los clientes y el historial de trabajos. El bot y la API solo llaman a
 * estas funciones, que validan lo que reciben. Sigue el patrón de Finanzas.
 *
 * Los cuatro registros comparten el prefijo T: un código es de una sola tabla.
 */

const PREFIX = trabajo.prefix;

const labelsOf = (fields: readonly FieldDefinition[]) => Object.fromEntries(fields.map((field) => [field.key, fieldLabel(field)]));

function validate(fields: readonly FieldDefinition[], input: unknown, mode: 'create' | 'update'): FieldValues {
  const result = validateValues(fields, input, mode);
  if (!result.ok) throw new ValidationError(result.errors, labelsOf(fields));
  return result.values;
}

/**
 * `t12` → `T12`. En los comandos del bot también vale el número solo
 * (`conseguí 4`). Cualquier otra cosa (u otro prefijo) no es un código de Trabajo.
 */
export function normalizeCode(code: string): string | null {
  const text = code.trim();
  if (/^\d+$/.test(text)) return Number(text) >= 1 && Number.isSafeInteger(Number(text)) ? formatCode(PREFIX, Number(text)) : null;
  const parsed = parseCode(text);
  return parsed && parsed.prefix === PREFIX ? formatCode(parsed.prefix, parsed.number) : null;
}

const shownCode = (code: string) => normalizeCode(code) ?? code.trim().toUpperCase();

/** Arma un `UPDATE` con los campos que vinieron. Devuelve `null` si no vino ninguno. */
function updateSql(table: string, columns: Readonly<Record<string, string>>, values: FieldValues): { sql: string; params: (string | number | null)[] } | null {
  const keys = Object.keys(columns).filter((key) => values[key] !== undefined);
  if (keys.length === 0) return null;
  return {
    sql: `UPDATE ${table} SET ${keys.map((key) => `${columns[key]} = ?`).join(', ')}, updated_at = ? WHERE code = ?`,
    params: keys.map((key) => values[key] ?? null),
  };
}

/** Un texto que no se repite: sin mayúsculas, tildes ni espacios de más. */
const clave = (text: string) => normalizeText(text).replace(/\s+/g, ' ').trim();

// --- Herramientas ---------------------------------------------------------------

interface HerramientaRow {
  code: string;
  nombre: string;
  estado: Herramienta['estado'];
  usos: string | null;
  nota: string | null;
  created_at: string;
  updated_at: string;
}

const HERRAMIENTA_COLUMNS = 'code, nombre, estado, usos, nota, created_at, updated_at';
const LABELS_HERRAMIENTA = labelsOf(CAMPOS_HERRAMIENTA);

const toHerramienta = (row: HerramientaRow): Herramienta => ({
  code: row.code,
  nombre: row.nombre,
  estado: row.estado,
  usos: row.usos,
  nota: row.nota,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const describirEstado = (herramienta: Herramienta) => (herramienta.estado === 'tengo' ? 'la tenés' : 'te falta');

function allHerramientas(db: Db): Herramienta[] {
  const rows = db.prepare(`SELECT ${HERRAMIENTA_COLUMNS} FROM trabajo_herramientas`).all() as unknown as HerramientaRow[];
  return rows.map(toHerramienta).sort(compararPorNombre);
}

/** Dos herramientas no pueden llamarse igual (sin contar mayúsculas ni tildes): sería la misma anotada dos veces. */
function checkNombreLibre(db: Db, nombre: string, propio?: string): void {
  const otra = allHerramientas(db).find((h) => h.code !== propio && clave(h.nombre) === clave(nombre));
  if (!otra) return;
  const conseguir = otra.estado === 'falta' ? `. Si la conseguiste: conseguí ${otra.code}` : '';
  throw new ValidationError({ nombre: `ya está anotada como ${otra.code} (${describirEstado(otra)})${conseguir}` }, LABELS_HERRAMIENTA);
}

export function createHerramienta(db: Db, input: HerramientaInput, now: Date = new Date()): Herramienta {
  const values = applyDefaults(CAMPOS_HERRAMIENTA, validate(CAMPOS_HERRAMIENTA, input, 'create'), now);
  checkNombreLibre(db, String(values.nombre));
  const timestamp = now.toISOString();
  return transaction(db, () => {
    const row = db
      .prepare(
        `INSERT INTO trabajo_herramientas (code, nombre, estado, usos, nota, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${HERRAMIENTA_COLUMNS}`,
      )
      .get(nextCode(db, PREFIX), values.nombre!, values.estado!, values.usos ?? null, values.nota ?? null, timestamp, timestamp) as unknown as HerramientaRow;
    return toHerramienta(row);
  });
}

/** La herramienta con ese código, o `null` si no existe (o el código es de otro registro). */
export function findHerramienta(db: Db, code: string): Herramienta | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  const row = db.prepare(`SELECT ${HERRAMIENTA_COLUMNS} FROM trabajo_herramientas WHERE code = ?`).get(normalized) as HerramientaRow | undefined;
  return row ? toHerramienta(row) : null;
}

export function getHerramienta(db: Db, code: string): Herramienta {
  const found = findHerramienta(db, code);
  if (!found) throw new NotFoundError(`No existe la herramienta ${shownCode(code)}`);
  return found;
}

/** Las que tiene y las que le faltan, cada lista por nombre. */
export function listHerramientas(db: Db): HerramientasResponse {
  const todas = allHerramientas(db);
  return { tengo: todas.filter((h) => h.estado === 'tengo'), faltan: todas.filter((h) => h.estado === 'falta') };
}

const COLUMNAS_HERRAMIENTA = { nombre: 'nombre', estado: 'estado', usos: 'usos', nota: 'nota' };

/** Cambia uno o más campos. Lo que no viene queda como estaba. */
export function updateHerramienta(db: Db, code: string, patch: Partial<HerramientaInput>, now: Date = new Date()): Herramienta {
  const values = validate(CAMPOS_HERRAMIENTA, patch, 'update');
  const current = getHerramienta(db, code);
  if (values.nombre !== undefined) checkNombreLibre(db, String(values.nombre), current.code);
  const update = updateSql('trabajo_herramientas', COLUMNAS_HERRAMIENTA, values);
  if (!update) return current;
  const row = db.prepare(`${update.sql} RETURNING ${HERRAMIENTA_COLUMNS}`).get(...update.params, now.toISOString(), current.code) as unknown as HerramientaRow;
  return toHerramienta(row);
}

/**
 * La herramienta de `conseguí …`: por código (`T4`, o `4`), por su nombre
 * entero, o por una parte del nombre si una sola de las que faltan la tiene.
 */
export function buscarHerramienta(db: Db, cual: string): Herramienta {
  const text = cual.trim();
  const code = normalizeCode(text);
  if (code) return getHerramienta(db, code);

  const todas = allHerramientas(db);
  const exacta = todas.find((h) => clave(h.nombre) === clave(text));
  if (exacta) return exacta;
  const parecidas = todas.filter((h) => h.estado === 'falta' && clave(h.nombre).includes(clave(text)));
  if (parecidas.length === 1) return parecidas[0]!;
  if (parecidas.length > 1) {
    const opciones = parecidas.map((h) => `${h.code} ${h.nombre}`);
    throw new ValidationError({ herramienta: `hay ${parecidas.length} que dicen «${text}»: ${opciones.join(', ')}. Escribí el código` });
  }
  throw new NotFoundError(`No tenés anotada «${text}» entre las que te faltan`);
}

/**
 * Pasa una herramienta que faltaba a las que tiene. Si ya la tenía, queda
 * como estaba: `yaLaTenia` lo dice.
 */
export function conseguirHerramienta(db: Db, cual: string, now: Date = new Date()): { herramienta: Herramienta; yaLaTenia: boolean } {
  const current = buscarHerramienta(db, cual);
  if (current.estado === 'tengo') return { herramienta: current, yaLaTenia: true };
  return { herramienta: updateHerramienta(db, current.code, { estado: 'tengo' }, now), yaLaTenia: false };
}

/** Borra la herramienta y la devuelve. Su código no se reutiliza. */
export function deleteHerramienta(db: Db, code: string): Herramienta {
  const current = getHerramienta(db, code);
  db.prepare('DELETE FROM trabajo_herramientas WHERE code = ?').run(current.code);
  return current;
}

// --- Procedimientos -------------------------------------------------------------

interface ProcedimientoRow {
  code: string;
  titulo: string;
  detalles: string | null;
  pasos: string | null;
  herramientas: string | null;
  created_at: string;
  updated_at: string;
}

const PROCEDIMIENTO_COLUMNS = 'code, titulo, detalles, pasos, herramientas, created_at, updated_at';

const toProcedimiento = (row: ProcedimientoRow): Procedimiento => ({
  code: row.code,
  titulo: row.titulo,
  detalles: row.detalles,
  pasos: row.pasos,
  herramientas: row.herramientas,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Valida y deja el paso a paso como se guarda (un paso por renglón, sin numerar). */
function procedimientoValues(input: unknown, mode: 'create' | 'update'): FieldValues {
  const values = validate(CAMPOS_PROCEDIMIENTO, input, mode);
  if (typeof values.pasos === 'string') values.pasos = normalizarPasos(values.pasos);
  return values;
}

export function createProcedimiento(db: Db, input: ProcedimientoInput, now: Date = new Date()): Procedimiento {
  const values = procedimientoValues(input, 'create');
  const timestamp = now.toISOString();
  return transaction(db, () => {
    const row = db
      .prepare(
        `INSERT INTO trabajo_procedimientos (code, titulo, detalles, pasos, herramientas, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${PROCEDIMIENTO_COLUMNS}`,
      )
      .get(
        nextCode(db, PREFIX),
        values.titulo!,
        values.detalles ?? null,
        values.pasos ?? null,
        values.herramientas ?? null,
        timestamp,
        timestamp,
      ) as unknown as ProcedimientoRow;
    return toProcedimiento(row);
  });
}

export function findProcedimiento(db: Db, code: string): Procedimiento | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  const row = db.prepare(`SELECT ${PROCEDIMIENTO_COLUMNS} FROM trabajo_procedimientos WHERE code = ?`).get(normalized) as ProcedimientoRow | undefined;
  return row ? toProcedimiento(row) : null;
}

export function getProcedimiento(db: Db, code: string): Procedimiento {
  const found = findProcedimiento(db, code);
  if (!found) throw new NotFoundError(`No existe el procedimiento ${shownCode(code)}`);
  return found;
}

/**
 * Los procedimientos por título. Con `buscar`, solo los que lo tienen en el
 * título, los detalles, los pasos o las herramientas (sin mayúsculas ni tildes).
 */
export function listProcedimientos(db: Db, buscar?: string): Procedimiento[] {
  const rows = db.prepare(`SELECT ${PROCEDIMIENTO_COLUMNS} FROM trabajo_procedimientos`).all() as unknown as ProcedimientoRow[];
  const wanted = clave(buscar ?? '');
  return rows
    .map(toProcedimiento)
    .filter((p) => wanted === '' || clave([p.titulo, p.detalles, p.pasos, p.herramientas].filter(Boolean).join(' · ')).includes(wanted))
    .sort((a, b) => clave(a.titulo).localeCompare(clave(b.titulo), 'es') || a.code.localeCompare(b.code, 'es', { numeric: true }));
}

const COLUMNAS_PROCEDIMIENTO = { titulo: 'titulo', detalles: 'detalles', pasos: 'pasos', herramientas: 'herramientas' };

export function updateProcedimiento(db: Db, code: string, patch: Partial<ProcedimientoInput>, now: Date = new Date()): Procedimiento {
  const values = procedimientoValues(patch, 'update');
  const current = getProcedimiento(db, code);
  const update = updateSql('trabajo_procedimientos', COLUMNAS_PROCEDIMIENTO, values);
  if (!update) return current;
  const row = db.prepare(`${update.sql} RETURNING ${PROCEDIMIENTO_COLUMNS}`).get(...update.params, now.toISOString(), current.code) as unknown as ProcedimientoRow;
  return toProcedimiento(row);
}

export function deleteProcedimiento(db: Db, code: string): Procedimiento {
  const current = getProcedimiento(db, code);
  db.prepare('DELETE FROM trabajo_procedimientos WHERE code = ?').run(current.code);
  return current;
}

// --- Clientes -------------------------------------------------------------------

interface ClienteRow {
  id: number;
  code: string;
  nombre: string;
  apellido: string | null;
  direccion: string | null;
  telefono: string | null;
  nota: string | null;
  trabajos: number;
  ultimo: string | null;
  created_at: string;
  updated_at: string;
}

/** Cada cliente con cuántos trabajos tiene y la fecha del último. */
const CLIENTE_SELECT = `
  SELECT c.id, c.code, c.nombre, c.apellido, c.direccion, c.telefono, c.nota, c.created_at, c.updated_at,
         COUNT(h.id) AS trabajos, MAX(h.fecha) AS ultimo
    FROM trabajo_clientes c
    LEFT JOIN trabajo_historial h ON h.cliente_id = c.id`;

const toCliente = (row: ClienteRow): Cliente => ({
  code: row.code,
  nombre: row.nombre,
  apellido: row.apellido,
  direccion: row.direccion,
  telefono: row.telefono,
  nota: row.nota,
  trabajos: row.trabajos,
  ultimoTrabajo: row.ultimo,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

function clienteRow(db: Db, code: string): ClienteRow | undefined {
  return db.prepare(`${CLIENTE_SELECT} WHERE c.code = ? GROUP BY c.id`).get(code) as ClienteRow | undefined;
}

export function createCliente(db: Db, input: ClienteInput, now: Date = new Date()): Cliente {
  const values = validate(CAMPOS_CLIENTE, input, 'create');
  const timestamp = now.toISOString();
  return transaction(db, () => {
    const code = nextCode(db, PREFIX);
    db.prepare(
      `INSERT INTO trabajo_clientes (code, nombre, apellido, direccion, telefono, nota, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(code, values.nombre!, values.apellido ?? null, values.direccion ?? null, values.telefono ?? null, values.nota ?? null, timestamp, timestamp);
    return toCliente(clienteRow(db, code)!);
  });
}

export function findCliente(db: Db, code: string): Cliente | null {
  const normalized = normalizeCode(code);
  const row = normalized ? clienteRow(db, normalized) : undefined;
  return row ? toCliente(row) : null;
}

export function getCliente(db: Db, code: string): Cliente {
  const found = findCliente(db, code);
  if (!found) throw new NotFoundError(`No existe el cliente ${shownCode(code)}`);
  return found;
}

/** Los clientes por apellido y nombre. Con `buscar`, solo los que lo tienen en el nombre, el apellido, la dirección o el teléfono. */
export function listClientes(db: Db, buscar?: string): Cliente[] {
  const rows = db.prepare(`${CLIENTE_SELECT} GROUP BY c.id`).all() as unknown as ClienteRow[];
  return rows
    .map(toCliente)
    .filter((cliente) => coincideCliente(cliente, buscar ?? ''))
    .sort(compararClientes);
}

/** El cliente y sus trabajos, del más nuevo al más viejo. */
export function getClienteDetalle(db: Db, code: string): ClienteDetalleResponse {
  const cliente = getCliente(db, code);
  return { cliente, trabajos: listTrabajos(db, { cliente: cliente.code }) };
}

const COLUMNAS_CLIENTE = { nombre: 'nombre', apellido: 'apellido', direccion: 'direccion', telefono: 'telefono', nota: 'nota' };

export function updateCliente(db: Db, code: string, patch: Partial<ClienteInput>, now: Date = new Date()): Cliente {
  const values = validate(CAMPOS_CLIENTE, patch, 'update');
  const current = getCliente(db, code);
  const update = updateSql('trabajo_clientes', COLUMNAS_CLIENTE, values);
  if (!update) return current;
  db.prepare(update.sql).run(...update.params, now.toISOString(), current.code);
  return getCliente(db, current.code);
}

/** Borra el cliente y lo devuelve. Sus trabajos quedan en el historial, sin cliente. */
export function deleteCliente(db: Db, code: string): Cliente {
  const current = getCliente(db, code);
  db.prepare('DELETE FROM trabajo_clientes WHERE code = ?').run(current.code);
  return current;
}

/**
 * El cliente que se escribió para un trabajo (el bot y la PC escriben lo
 * mismo): su código (`T3` o `Juan Gómez (T3)`), su nombre entero, su
 * apellido o su nombre. Si dos coinciden, hay que escribir el código. Si no
 * coincide ninguno, se anota un cliente nuevo (`nuevo: true`): la primera
 * palabra es el nombre y el resto, el apellido.
 */
export function resolverCliente(db: Db, text: string, now: Date = new Date()): { cliente: Cliente; nuevo: boolean } {
  const code = codigoEnTexto(text);
  if (code) {
    const cliente = findCliente(db, code);
    if (cliente) return { cliente, nuevo: false };
    const existe = Boolean(findHerramienta(db, code) ?? findProcedimiento(db, code) ?? findTrabajo(db, code));
    const deTrabajo = normalizeCode(code) !== null;
    throw new ValidationError({ cliente: existe || !deTrabajo ? `${code} no es un cliente` : `no existe el cliente ${code}` });
  }

  const wanted = clave(text);
  const todos = listClientes(db);
  const candidatos = [
    todos.filter((c) => clave(nombreCliente(c)) === wanted),
    todos.filter((c) => c.apellido !== null && clave(c.apellido) === wanted),
    todos.filter((c) => clave(c.nombre) === wanted),
  ].find((lista) => lista.length > 0);

  if (candidatos?.length === 1) return { cliente: candidatos[0]!, nuevo: false };
  if (candidatos && candidatos.length > 1) {
    const opciones = candidatos.map((c) => `${c.code} ${nombreCliente(c)}`);
    throw new ValidationError({ cliente: `hay ${candidatos.length} clientes «${text.trim()}»: ${opciones.join(', ')}. Escribí el código` });
  }
  return { cliente: createCliente(db, clienteDesdeTexto(text), now), nuevo: true };
}

// --- Historial ------------------------------------------------------------------

interface TrabajoRow {
  code: string;
  fecha: string;
  trabajo: string;
  comentarios: string | null;
  cliente_code: string | null;
  cliente_nombre: string | null;
  cliente_apellido: string | null;
  created_at: string;
  updated_at: string;
}

const TRABAJO_SELECT = `
  SELECT h.code, h.fecha, h.trabajo, h.comentarios, h.created_at, h.updated_at,
         c.code AS cliente_code, c.nombre AS cliente_nombre, c.apellido AS cliente_apellido
    FROM trabajo_historial h
    LEFT JOIN trabajo_clientes c ON c.id = h.cliente_id`;

/** Del más nuevo al más viejo (a igual fecha, el último anotado primero). */
const TRABAJO_ORDER = 'ORDER BY h.fecha DESC, h.id DESC';

function toTrabajo(db: Db, row: TrabajoRow): Trabajo {
  const cliente =
    row.cliente_code !== null ? etiquetaCliente({ code: row.cliente_code, nombre: row.cliente_nombre!, apellido: row.cliente_apellido }) : null;
  return {
    code: row.code,
    fecha: row.fecha,
    trabajo: row.trabajo,
    cliente,
    clienteCode: row.cliente_code,
    comentarios: row.comentarios,
    fotos: listAttachments(db, row.code).map(toFoto),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Lo que dejó guardar un trabajo: el trabajo y, si se anotó uno, el cliente nuevo. */
export interface TrabajoGuardado {
  trabajo: Trabajo;
  clienteNuevo?: Cliente;
}

/** El id del cliente escrito (o `null` sin cliente), y el cliente si es nuevo. */
function clienteDelTrabajo(db: Db, text: string | null, now: Date): { id: number | null; nuevo?: Cliente } {
  if (text === null) return { id: null };
  const { cliente, nuevo } = resolverCliente(db, text, now);
  const { id } = db.prepare('SELECT id FROM trabajo_clientes WHERE code = ?').get(cliente.code) as { id: number };
  return nuevo ? { id, nuevo: cliente } : { id };
}

export function createTrabajo(db: Db, input: TrabajoInput, now: Date = new Date()): TrabajoGuardado {
  const values = applyDefaults(CAMPOS_TRABAJO, validate(CAMPOS_TRABAJO, input, 'create'), now);
  const timestamp = now.toISOString();
  return transaction(db, () => {
    // El cliente nuevo, si hay, se anota antes: su código va antes que el del trabajo.
    const cliente = clienteDelTrabajo(db, (values.cliente as string | null) ?? null, now);
    const code = nextCode(db, PREFIX);
    db.prepare(
      `INSERT INTO trabajo_historial (code, fecha, trabajo, cliente_id, comentarios, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(code, values.fecha!, values.trabajo!, cliente.id, values.comentarios ?? null, timestamp, timestamp);
    return { trabajo: getTrabajo(db, code), ...(cliente.nuevo ? { clienteNuevo: cliente.nuevo } : {}) };
  });
}

export function findTrabajo(db: Db, code: string): Trabajo | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  const row = db.prepare(`${TRABAJO_SELECT} WHERE h.code = ?`).get(normalized) as TrabajoRow | undefined;
  return row ? toTrabajo(db, row) : null;
}

export function getTrabajo(db: Db, code: string): Trabajo {
  const found = findTrabajo(db, code);
  if (!found) throw new NotFoundError(`No existe el trabajo ${shownCode(code)}`);
  return found;
}

const isoDate = z.string().refine(isValidISODate, 'tiene que ser una fecha AAAA-MM-DD');
const filtrosSchema = z.object({
  cliente: z.string().trim().min(1).optional(),
  buscar: z.string().trim().max(100).optional(),
  desde: isoDate.optional(),
  hasta: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

/**
 * Los trabajos, del más nuevo al más viejo. Filtros: de un cliente (código),
 * entre dos fechas, y `buscar`: un texto que aparece en el trabajo, los
 * comentarios o el nombre del cliente (sin mayúsculas ni tildes).
 */
export function listTrabajos(db: Db, filtros: FiltrosTrabajos = {}): Trabajo[] {
  const parsed = filtrosSchema.safeParse(filtros);
  if (!parsed.success) {
    throw new ValidationError(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), issue.message])));
  }
  const { cliente, buscar, desde, hasta, limit } = parsed.data;

  const clauses: string[] = [];
  const params: string[] = [];
  if (cliente !== undefined) {
    clauses.push('c.code = ?');
    params.push(normalizeCode(cliente) ?? cliente);
  }
  if (desde !== undefined) {
    clauses.push('h.fecha >= ?');
    params.push(desde);
  }
  if (hasta !== undefined) {
    clauses.push('h.fecha <= ?');
    params.push(hasta);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`${TRABAJO_SELECT} ${where} ${TRABAJO_ORDER}`).all(...params) as unknown as TrabajoRow[];

  const wanted = clave(buscar ?? '');
  const matching =
    wanted === ''
      ? rows
      : rows.filter((row) =>
          clave([row.trabajo, row.comentarios, row.cliente_nombre, row.cliente_apellido].filter(Boolean).join(' · ')).includes(wanted),
        );
  return matching.slice(0, limit).map((row) => toTrabajo(db, row));
}

const COLUMNAS_TRABAJO = { fecha: 'fecha', trabajo: 'trabajo', comentarios: 'comentarios' };

/** Cambia uno o más campos. `cliente: null` lo deja sin cliente; un nombre que no existe anota un cliente nuevo. */
export function updateTrabajo(db: Db, code: string, patch: Partial<TrabajoInput>, now: Date = new Date()): TrabajoGuardado {
  const values = validate(CAMPOS_TRABAJO, patch, 'update');
  const current = getTrabajo(db, code);
  return transaction(db, () => {
    const timestamp = now.toISOString();
    let clienteNuevo: Cliente | undefined;
    if (values.cliente !== undefined) {
      const cliente = clienteDelTrabajo(db, values.cliente as string | null, now);
      clienteNuevo = cliente.nuevo;
      db.prepare('UPDATE trabajo_historial SET cliente_id = ?, updated_at = ? WHERE code = ?').run(cliente.id, timestamp, current.code);
    }
    const update = updateSql('trabajo_historial', COLUMNAS_TRABAJO, values);
    if (update) db.prepare(update.sql).run(...update.params, timestamp, current.code);
    return { trabajo: getTrabajo(db, current.code), ...(clienteNuevo ? { clienteNuevo } : {}) };
  });
}

/** Borra el trabajo y lo devuelve (sus fotos y videos los borra quien llama, con `removeWithAttachments`). */
export function deleteTrabajo(db: Db, code: string): Trabajo {
  const current = getTrabajo(db, code);
  db.prepare('DELETE FROM trabajo_historial WHERE code = ?').run(current.code);
  return current;
}
