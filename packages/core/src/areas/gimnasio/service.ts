import {
  applyDefaults,
  fieldLabel,
  formatCode,
  isValidISODate,
  normalizeText,
  parseCode,
  parseNumberList,
  validateValues,
  type FieldDefinition,
  type FieldValues,
} from '@ger/shared';
import gimnasio from '@ger/shared/areas/gimnasio/definition.ts';
import {
  CAMPOS_EJERCICIO,
  CAMPOS_PESO,
  CAMPOS_PROGRESO,
  POSES,
  type DiaEjercicio,
  type Ejercicio,
  type EjercicioInput,
  type FiltrosEjercicios,
  type FiltrosPesos,
  type FiltrosProgreso,
  type NuevoRecord,
  type PesoCorporal,
  type PesoInput,
  type Pose,
  type Progreso,
  type ProgresoInput,
  type RecordEjercicio,
  type ResumenPeso,
  type Serie,
} from '@ger/shared/areas/gimnasio/registros.ts';
import { z } from 'zod';
import { transaction, type Db } from '../../db/database.ts';
import { nextCode } from '../../records/codes.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import { listAttachments, toFoto } from '../../records/service.ts';

/**
 * Gimnasio: toda la lógica de los ejercicios, el peso corporal y las fotos
 * de progreso. El bot y la API solo llaman a estas funciones, que validan
 * lo que reciben. Sigue el patrón de Finanzas.
 *
 * Los tres registros comparten el prefijo G: un código es de una sola tabla.
 */

const PREFIX = gimnasio.prefix;

const labelsOf = (fields: readonly FieldDefinition[]) => Object.fromEntries(fields.map((field) => [field.key, fieldLabel(field)]));
const LABELS_EJERCICIO = labelsOf(CAMPOS_EJERCICIO);

function validate(fields: readonly FieldDefinition[], input: unknown, mode: 'create' | 'update'): FieldValues {
  const result = validateValues(fields, input, mode);
  if (!result.ok) throw new ValidationError(result.errors, labelsOf(fields));
  return result.values;
}

/** `g12` → `G12`; cualquier otra cosa (u otro prefijo) no existe. */
function normalizeCode(code: string): string | null {
  const parsed = parseCode(code);
  return parsed && parsed.prefix === PREFIX ? formatCode(parsed.prefix, parsed.number) : null;
}

const isoDate = z.string().refine(isValidISODate, 'tiene que ser una fecha AAAA-MM-DD');
const limit = z.coerce.number().int().min(1).max(5000).default(1000);

/** Valida los filtros de una lista; los errores, por campo como los de los registros. */
function parseFiltros<T extends z.ZodType>(schema: T, filtros: unknown): z.output<T> {
  const parsed = schema.safeParse(filtros);
  if (!parsed.success) {
    throw new ValidationError(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), issue.message])));
  }
  return parsed.data;
}

/** Condiciones de un `WHERE` que se suman solo si el filtro vino. */
class Where {
  private readonly clauses: string[] = [];
  readonly params: (string | number)[] = [];

  add(clause: string, value: string | number | undefined): void {
    if (value === undefined) return;
    this.clauses.push(clause);
    this.params.push(value);
  }

  get sql(): string {
    return this.clauses.length > 0 ? `WHERE ${this.clauses.join(' AND ')}` : '';
  }
}

// --- Ejercicios -----------------------------------------------------------------

interface EjercicioRow {
  id: number;
  code: string;
  ejercicio: string;
  dificultad: number | null;
  fecha: string;
  nota: string | null;
  created_at: string;
  updated_at: string;
}

const EJERCICIO_COLUMNS = 'id, code, ejercicio, dificultad, fecha, nota, created_at, updated_at';

/** Orden de las series para los récords: más peso, más repeticiones y, si empatan, la primera vez. */
const RECORD_ORDER = 'COALESCE(s.peso, -1) DESC, s.repeticiones DESC, e.fecha ASC, e.id ASC';

/** Peso canónico: uno solo si todas las series tienen el mismo; `null` si son sin peso. */
function pesoCanonico(detalle: readonly Serie[]): string | null {
  const first = detalle[0]?.peso ?? null;
  if (first === null) return null;
  return detalle.every((serie) => serie.peso === first) ? String(first) : detalle.map((serie) => serie.peso).join('/');
}

function toEjercicio(row: EjercicioRow, detalle: Serie[]): Ejercicio {
  return {
    code: row.code,
    ejercicio: row.ejercicio,
    series: detalle.map((serie) => serie.repeticiones).join('/'),
    peso: pesoCanonico(detalle),
    detalle,
    dificultad: row.dificultad,
    fecha: row.fecha,
    nota: row.nota,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Las series de varios ejercicios, por id del ejercicio. */
function loadSeries(db: Db, ids: readonly number[]): Map<number, Serie[]> {
  const result = new Map<number, Serie[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return result;
  const rows = db
    .prepare(
      `SELECT ejercicio_id, repeticiones, peso FROM gimnasio_series
       WHERE ejercicio_id IN (SELECT value FROM json_each(?)) ORDER BY ejercicio_id, numero`,
    )
    .all(JSON.stringify(ids)) as { ejercicio_id: number; repeticiones: number; peso: number | null }[];
  for (const row of rows) result.get(row.ejercicio_id)?.push({ repeticiones: row.repeticiones, peso: row.peso });
  return result;
}

function withSeries(db: Db, rows: EjercicioRow[]): Ejercicio[] {
  const series = loadSeries(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toEjercicio(row, series.get(row.id) ?? []));
}

/**
 * Arma las series desde lo escrito: `series` = repeticiones de cada una y
 * `peso` = uno para todas o uno por serie.
 */
function buildDetalle(series: string, peso: string | null): Serie[] {
  const repeticiones = parseNumberList(series);
  const pesos = peso === null ? null : parseNumberList(peso);
  if (pesos && pesos.length !== 1 && pesos.length !== repeticiones.length) {
    throw new ValidationError(
      { peso: `tiene que ser uno para todas las series o uno por serie (${repeticiones.length})` },
      LABELS_EJERCICIO,
    );
  }
  return repeticiones.map((reps, i) => ({ repeticiones: reps, peso: pesos ? (pesos.length === 1 ? pesos[0]! : pesos[i]!) : null }));
}

function insertSeries(db: Db, ejercicioId: number, detalle: readonly Serie[]): void {
  const insert = db.prepare('INSERT INTO gimnasio_series (ejercicio_id, numero, repeticiones, peso) VALUES (?, ?, ?, ?)');
  detalle.forEach((serie, i) => insert.run(ejercicioId, i + 1, serie.repeticiones, serie.peso));
}

/** El nombre ya guardado que se escribe igual salvo mayúsculas o tildes, si hay. */
function findNombre(db: Db, nombre: string, exceptCode?: string): string | undefined {
  const wanted = normalizeText(nombre);
  const rows = db
    .prepare('SELECT DISTINCT ejercicio FROM gimnasio_ejercicios WHERE code <> ?')
    .all(exceptCode ?? '') as { ejercicio: string }[];
  return rows.find((row) => normalizeText(row.ejercicio) === wanted)?.ejercicio;
}

/** Como las categorías de Finanzas: `Press Banca` = `press banca`, así no se parten los récords ni los gráficos. */
function resolveNombre(db: Db, nombre: string, exceptCode?: string): string {
  return findNombre(db, nombre, exceptCode) ?? nombre.trim().replace(/\s+/g, ' ');
}

function findEjercicioRow(db: Db, code: string): EjercicioRow | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  return (db.prepare(`SELECT ${EJERCICIO_COLUMNS} FROM gimnasio_ejercicios WHERE code = ?`).get(normalized) as EjercicioRow | undefined) ?? null;
}

function getEjercicioRow(db: Db, code: string): EjercicioRow {
  const row = findEjercicioRow(db, code);
  if (!row) throw new NotFoundError(`No existe el ejercicio ${code.trim().toUpperCase()}`);
  return row;
}

/** La mejor serie de un ejercicio ya guardado (o `null` si no hay ninguno con ese nombre). */
function recordDe(db: Db, nombre: string): RecordEjercicio | null {
  return (
    (db
      .prepare(
        `SELECT e.ejercicio, e.code, e.fecha, s.repeticiones, s.peso
         FROM gimnasio_series s JOIN gimnasio_ejercicios e ON e.id = s.ejercicio_id
         WHERE e.ejercicio = ? ORDER BY ${RECORD_ORDER} LIMIT 1`,
      )
      .get(nombre) as RecordEjercicio | undefined) ?? null
  );
}

/** `a` es mejor que `b`: más peso o, con el mismo peso, más repeticiones. */
function supera(a: RecordEjercicio, b: RecordEjercicio): boolean {
  const pesoA = a.peso ?? -1;
  const pesoB = b.peso ?? -1;
  return pesoA > pesoB || (pesoA === pesoB && a.repeticiones > b.repeticiones);
}

function mejorSerie(ejercicio: Ejercicio): RecordEjercicio {
  const base = { ejercicio: ejercicio.ejercicio, code: ejercicio.code, fecha: ejercicio.fecha };
  return ejercicio.detalle
    .map((serie) => ({ ...base, ...serie }))
    .reduce((best, serie) => (supera(serie, best) ? serie : best));
}

/**
 * Anota un ejercicio. Si supera el récord que había de ese ejercicio, lo
 * devuelve en `nuevoRecord` (la primera vez que se anota no cuenta).
 */
export function createEjercicio(
  db: Db,
  input: EjercicioInput,
  now: Date = new Date(),
): { ejercicio: Ejercicio; nuevoRecord: NuevoRecord | null } {
  const values = applyDefaults(CAMPOS_EJERCICIO, validate(CAMPOS_EJERCICIO, input, 'create'), now);
  const detalle = buildDetalle(String(values.series), values.peso === null ? null : String(values.peso));
  const timestamp = now.toISOString();

  return transaction(db, () => {
    const nombre = resolveNombre(db, String(values.ejercicio));
    const anterior = recordDe(db, nombre);
    const row = db
      .prepare(
        `INSERT INTO gimnasio_ejercicios (code, ejercicio, dificultad, fecha, nota, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${EJERCICIO_COLUMNS}`,
      )
      .get(
        nextCode(db, PREFIX),
        nombre,
        values.dificultad ?? null,
        values.fecha!,
        values.nota ?? null,
        timestamp,
        timestamp,
      ) as unknown as EjercicioRow;
    insertSeries(db, row.id, detalle);

    const ejercicio = toEjercicio(row, detalle);
    const actual = mejorSerie(ejercicio);
    return { ejercicio, nuevoRecord: anterior && supera(actual, anterior) ? { actual, anterior } : null };
  });
}

/** El ejercicio con ese código, o `null` si no existe (o el código es de otro registro). */
export function findEjercicio(db: Db, code: string): Ejercicio | null {
  const row = findEjercicioRow(db, code);
  return row ? withSeries(db, [row])[0]! : null;
}

export function getEjercicio(db: Db, code: string): Ejercicio {
  return withSeries(db, [getEjercicioRow(db, code)])[0]!;
}

const filtrosEjerciciosSchema = z.strictObject({
  desde: isoDate.optional(),
  hasta: isoDate.optional(),
  ejercicio: z.string().trim().min(1).optional(),
  limit,
});

/** Ejercicios filtrados, del más nuevo al más viejo. */
export function listEjercicios(db: Db, filtros: FiltrosEjercicios = {}): Ejercicio[] {
  const { desde, hasta, ejercicio, limit } = parseFiltros(filtrosEjerciciosSchema, filtros);
  const nombre = ejercicio === undefined ? undefined : findNombre(db, ejercicio);
  if (ejercicio !== undefined && nombre === undefined) return [];

  const where = new Where();
  where.add('fecha >= ?', desde);
  where.add('fecha <= ?', hasta);
  where.add('ejercicio = ?', nombre);
  const rows = db
    .prepare(`SELECT ${EJERCICIO_COLUMNS} FROM gimnasio_ejercicios ${where.sql} ORDER BY fecha DESC, id DESC LIMIT ?`)
    .all(...where.params, limit) as unknown as EjercicioRow[];
  return withSeries(db, rows);
}

/**
 * Cambia uno o más campos. Si cambian las series o el peso, se rearman las
 * series; el peso que no viene es el que ya tenía (y tiene que seguir encajando).
 */
export function updateEjercicio(db: Db, code: string, patch: Partial<EjercicioInput>, now: Date = new Date()): Ejercicio {
  const values = validate(CAMPOS_EJERCICIO, patch, 'update');
  const row = getEjercicioRow(db, code);
  const current = getEjercicio(db, row.code);

  let detalle: Serie[] | undefined;
  if (values.series !== undefined || values.peso !== undefined) {
    const series = values.series !== undefined ? String(values.series) : current.series;
    const peso = values.peso !== undefined ? (values.peso === null ? null : String(values.peso)) : current.peso;
    detalle = buildDetalle(series, peso);
  }
  if (typeof values.ejercicio === 'string') values.ejercicio = resolveNombre(db, values.ejercicio, row.code);

  const keys = ['ejercicio', 'dificultad', 'fecha', 'nota'].filter((key) => values[key] !== undefined);
  if (keys.length === 0 && !detalle) return current;

  return transaction(db, () => {
    const updated = db
      .prepare(
        `UPDATE gimnasio_ejercicios SET ${[...keys.map((key) => `${key} = ?`), 'updated_at = ?'].join(', ')}
         WHERE id = ? RETURNING ${EJERCICIO_COLUMNS}`,
      )
      .get(...keys.map((key) => values[key] ?? null), now.toISOString(), row.id) as unknown as EjercicioRow;
    if (detalle) {
      db.prepare('DELETE FROM gimnasio_series WHERE ejercicio_id = ?').run(row.id);
      insertSeries(db, row.id, detalle);
    }
    return toEjercicio(updated, detalle ?? current.detalle);
  });
}

/** Borra el ejercicio (y sus series) y lo devuelve. Su código no se reutiliza. */
export function deleteEjercicio(db: Db, code: string): Ejercicio {
  const current = getEjercicio(db, code);
  db.prepare('DELETE FROM gimnasio_ejercicios WHERE code = ?').run(current.code);
  return current;
}

/** Nombres de los ejercicios, del más usado al menos (para sugerirlos). */
export function listNombresEjercicios(db: Db): string[] {
  const rows = db
    .prepare('SELECT ejercicio FROM gimnasio_ejercicios GROUP BY ejercicio ORDER BY COUNT(*) DESC, MAX(fecha) DESC, ejercicio')
    .all() as { ejercicio: string }[];
  return rows.map((row) => row.ejercicio);
}

/** El récord de cada ejercicio, ordenados por nombre. */
export function getRecords(db: Db): RecordEjercicio[] {
  const rows = db
    .prepare(
      `SELECT ejercicio, code, fecha, repeticiones, peso FROM (
         SELECT e.ejercicio, e.code, e.fecha, s.repeticiones, s.peso,
                ROW_NUMBER() OVER (PARTITION BY e.ejercicio ORDER BY ${RECORD_ORDER}) AS puesto
         FROM gimnasio_series s JOIN gimnasio_ejercicios e ON e.id = s.ejercicio_id
       ) WHERE puesto = 1`,
    )
    .all() as unknown as RecordEjercicio[];
  return rows
    .map((row) => ({ ejercicio: row.ejercicio, code: row.code, fecha: row.fecha, repeticiones: row.repeticiones, peso: row.peso }))
    .sort((a, b) => normalizeText(a.ejercicio).localeCompare(normalizeText(b.ejercicio), 'es'));
}

const redondear = (value: number) => Math.round(value * 100) / 100;

/** Cómo le fue a un ejercicio día por día, del más viejo al más nuevo (para el gráfico). */
/** @param ejercicio el nombre, como llega de la API (si el parámetro viene repetido, llega una lista). */
export function getEvolucion(db: Db, ejercicio: unknown): { ejercicio: string; dias: DiaEjercicio[] } {
  if (Array.isArray(ejercicio)) throw new ValidationError({ ejercicio: 'tiene que ser un solo nombre' });
  const wanted = typeof ejercicio === 'string' ? ejercicio.trim() : '';
  if (wanted === '') throw new ValidationError({ ejercicio: 'falta' });
  const nombre = findNombre(db, wanted);
  if (nombre === undefined) return { ejercicio: wanted, dias: [] };

  const rows = db
    .prepare(
      `SELECT e.fecha, s.repeticiones, s.peso
       FROM gimnasio_series s JOIN gimnasio_ejercicios e ON e.id = s.ejercicio_id
       WHERE e.ejercicio = ? ORDER BY e.fecha, e.id, s.numero`,
    )
    .all(nombre) as { fecha: string; repeticiones: number; peso: number | null }[];

  const porDia = new Map<string, Serie[]>();
  for (const row of rows) {
    const series = porDia.get(row.fecha) ?? [];
    series.push({ repeticiones: row.repeticiones, peso: row.peso });
    porDia.set(row.fecha, series);
  }

  const dias = [...porDia].map(([fecha, series]): DiaEjercicio => {
    const pesos = series.map((serie) => serie.peso).filter((peso): peso is number => peso !== null);
    const pesoMax = pesos.length > 0 ? Math.max(...pesos) : null;
    const repeticiones = Math.max(...series.filter((serie) => serie.peso === pesoMax).map((serie) => serie.repeticiones));
    return {
      fecha,
      pesoMax,
      repeticiones,
      series: series.length,
      totalRepeticiones: series.reduce((sum, serie) => sum + serie.repeticiones, 0),
      volumen: redondear(series.reduce((sum, serie) => sum + serie.repeticiones * (serie.peso ?? 0), 0)),
    };
  });
  return { ejercicio: nombre, dias };
}

// --- Peso corporal y fotos de progreso ------------------------------------------
// Las dos son tablas simples (los campos son las columnas): las arma `simpleTable`.

interface SimpleRow {
  id: number;
  code: string;
  fecha: string;
  nota: string | null;
  created_at: string;
  updated_at: string;
  [column: string]: unknown;
}

interface SimpleTableSpec<R> {
  table: string;
  /** Los campos del registro; sus claves son las columnas de la tabla. */
  fields: readonly FieldDefinition[];
  /** Para los errores: `el peso` → `No existe el peso G7`. */
  nombre: string;
  toRecord(db: Db, row: SimpleRow): R;
}

function simpleTable<R>({ table, fields, nombre, toRecord }: SimpleTableSpec<R>) {
  const columns = fields.map((field) => field.key);
  const select = `id, code, ${columns.join(', ')}, created_at, updated_at`;

  const find = (db: Db, code: string): R | null => {
    const normalized = normalizeCode(code);
    if (!normalized) return null;
    const row = db.prepare(`SELECT ${select} FROM ${table} WHERE code = ?`).get(normalized) as SimpleRow | undefined;
    return row ? toRecord(db, row) : null;
  };

  const getRow = (db: Db, code: string): SimpleRow => {
    const normalized = normalizeCode(code);
    const row = normalized && (db.prepare(`SELECT ${select} FROM ${table} WHERE code = ?`).get(normalized) as SimpleRow | undefined);
    if (!row) throw new NotFoundError(`No existe ${nombre} ${code.trim().toUpperCase()}`);
    return row;
  };

  return {
    find,
    get: (db: Db, code: string): R => toRecord(db, getRow(db, code)),

    create(db: Db, input: unknown, now: Date): R {
      const values = applyDefaults(fields, validate(fields, input, 'create'), now);
      const timestamp = now.toISOString();
      return transaction(db, () => {
        const row = db
          .prepare(
            `INSERT INTO ${table} (code, ${columns.join(', ')}, created_at, updated_at)
             VALUES (${['?', ...columns.map(() => '?'), '?', '?'].join(', ')}) RETURNING ${select}`,
          )
          .get(nextCode(db, PREFIX), ...columns.map((column) => values[column] ?? null), timestamp, timestamp) as unknown as SimpleRow;
        return toRecord(db, row);
      });
    },

    update(db: Db, code: string, patch: unknown, now: Date): R {
      const values = validate(fields, patch, 'update');
      const current = getRow(db, code);
      const keys = columns.filter((column) => values[column] !== undefined);
      if (keys.length === 0) return toRecord(db, current);
      const row = db
        .prepare(`UPDATE ${table} SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ? WHERE id = ? RETURNING ${select}`)
        .get(...keys.map((key) => values[key] ?? null), now.toISOString(), current.id) as unknown as SimpleRow;
      return toRecord(db, row);
    },

    delete(db: Db, code: string): R {
      const current = getRow(db, code);
      const record = toRecord(db, current);
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(current.id);
      return record;
    },

    /** Del más nuevo al más viejo. */
    list(db: Db, where: Where, limit: number): R[] {
      const rows = db
        .prepare(`SELECT ${select} FROM ${table} ${where.sql} ORDER BY fecha DESC, id DESC LIMIT ?`)
        .all(...where.params, limit) as unknown as SimpleRow[];
      return rows.map((row) => toRecord(db, row));
    },
  };
}

const pesos = simpleTable<PesoCorporal>({
  table: 'gimnasio_pesos',
  fields: CAMPOS_PESO,
  nombre: 'el peso',
  toRecord: (_db, row) => ({
    code: row.code,
    peso: row.peso as number,
    fecha: row.fecha,
    nota: row.nota,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }),
});

export const createPeso = (db: Db, input: PesoInput, now: Date = new Date()): PesoCorporal => pesos.create(db, input, now);
export const findPeso = (db: Db, code: string): PesoCorporal | null => pesos.find(db, code);
export const getPeso = (db: Db, code: string): PesoCorporal => pesos.get(db, code);
export const updatePeso = (db: Db, code: string, patch: Partial<PesoInput>, now: Date = new Date()): PesoCorporal =>
  pesos.update(db, code, patch, now);
/** Borra el peso y lo devuelve. Su código no se reutiliza. */
export const deletePeso = (db: Db, code: string): PesoCorporal => pesos.delete(db, code);

const filtrosPesosSchema = z.strictObject({ desde: isoDate.optional(), hasta: isoDate.optional(), limit });

/** Pesos filtrados por fecha, del más nuevo al más viejo. */
export function listPesos(db: Db, filtros: FiltrosPesos = {}): PesoCorporal[] {
  const { desde, hasta, limit } = parseFiltros(filtrosPesosSchema, filtros);
  const where = new Where();
  where.add('fecha >= ?', desde);
  where.add('fecha <= ?', hasta);
  return pesos.list(db, where, limit);
}

/**
 * El primero y el último peso de todos (no solo de una lista con límite) y
 * cuántos hay: para "cuánto cambió desde el principio".
 */
export function getResumenPeso(db: Db): ResumenPeso {
  const code = (order: 'ASC' | 'DESC') =>
    (db.prepare(`SELECT code FROM gimnasio_pesos ORDER BY fecha ${order}, id ${order} LIMIT 1`).get() as { code: string } | undefined)?.code;
  const primero = code('ASC');
  const ultimo = code('DESC');
  const { cantidad } = db.prepare('SELECT COUNT(*) AS cantidad FROM gimnasio_pesos').get() as { cantidad: number };
  return { primero: primero ? getPeso(db, primero) : null, ultimo: ultimo ? getPeso(db, ultimo) : null, cantidad };
}

const progresos = simpleTable<Progreso>({
  table: 'gimnasio_progreso',
  fields: CAMPOS_PROGRESO,
  nombre: 'la foto de progreso',
  toRecord: (db, row) => ({
    code: row.code,
    pose: row.pose as Pose,
    fecha: row.fecha,
    nota: row.nota,
    // La foto en sí está en `attachments` (la guarda el bot o la PC).
    fotos: listAttachments(db, row.code).map(toFoto),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }),
});

export const createProgreso = (db: Db, input: ProgresoInput, now: Date = new Date()): Progreso => progresos.create(db, input, now);
export const findProgreso = (db: Db, code: string): Progreso | null => progresos.find(db, code);
export const getProgreso = (db: Db, code: string): Progreso => progresos.get(db, code);
export const updateProgreso = (db: Db, code: string, patch: Partial<ProgresoInput>, now: Date = new Date()): Progreso =>
  progresos.update(db, code, patch, now);
/** Borra la foto de progreso (el registro) y la devuelve. Sus fotos las borra quien llama (`removeWithAttachments`). */
export const deleteProgreso = (db: Db, code: string): Progreso => progresos.delete(db, code);

const filtrosProgresoSchema = z.strictObject({
  pose: z.enum(POSES, { error: 'tiene que ser frente, perfil o espalda' }).optional(),
  limit,
});

/** Fotos de progreso (con sus fotos), de la más nueva a la más vieja. */
export function listProgreso(db: Db, filtros: FiltrosProgreso = {}): Progreso[] {
  const { pose, limit } = parseFiltros(filtrosProgresoSchema, filtros);
  const where = new Where();
  where.add('pose = ?', pose);
  return progresos.list(db, where, limit);
}
