import { applyDefaults, fieldLabel, formatCode, parseCode, todayISO, validateValues, type FieldValues } from '@ger/shared';
import objetivos from '@ger/shared/areas/objetivos/definition.ts';
import {
  CAMPOS_OBJETIVO,
  CAMPOS_SUMAR,
  llegoALaMeta,
  ordenarEnCurso,
  type Objetivo,
  type ObjetivoInput,
  type ObjetivosResponse,
  type TipoObjetivo,
} from '@ger/shared/areas/objetivos/objetivos.ts';
import { transaction, type Db } from '../../db/database.ts';
import { nextCode } from '../../records/codes.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';

/**
 * Objetivos: toda la lógica. El bot, la API y el resumen de la mañana solo
 * llaman a estas funciones. Sigue el patrón de Finanzas.
 *
 * Los de plata llevan la meta y lo juntado (`progreso`, en centavos); los
 * personales, ninguna de las dos. Si un objetivo pasa de plata a personal,
 * se le borran.
 */

const PREFIX = objetivos.prefix;
const LABELS = Object.fromEntries([...CAMPOS_OBJETIVO, ...CAMPOS_SUMAR].map((field) => [field.key, fieldLabel(field)]));

interface Row {
  code: string;
  tipo: TipoObjetivo;
  titulo: string;
  nota: string | null;
  limite: string | null;
  meta: number | null;
  progreso: number;
  cumplido: string | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'code, tipo, titulo, nota, limite, meta, progreso, cumplido, created_at, updated_at';

const toObjetivo = (row: Row): Objetivo => ({
  code: row.code,
  tipo: row.tipo,
  titulo: row.titulo,
  nota: row.nota,
  limite: row.limite,
  meta: row.meta,
  progreso: row.progreso,
  cumplido: row.cumplido,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

function validate(input: unknown, mode: 'create' | 'update'): FieldValues {
  const result = validateValues(CAMPOS_OBJETIVO, input, mode);
  if (!result.ok) throw new ValidationError(result.errors, LABELS);
  return result.values;
}

/**
 * `o2` → `O2`. En los comandos del bot también vale el número solo (`cumplí 2`).
 * Cualquier otra cosa (u otro prefijo) no existe.
 */
export function normalizeCode(code: string): string | null {
  const text = code.trim();
  if (/^\d+$/.test(text)) return Number(text) >= 1 && Number.isSafeInteger(Number(text)) ? formatCode(PREFIX, Number(text)) : null;
  const parsed = parseCode(text);
  return parsed && parsed.prefix === PREFIX ? formatCode(parsed.prefix, parsed.number) : null;
}

const notFound = (code: string) => new NotFoundError(`No existe el objetivo ${normalizeCode(code) ?? code.trim().toUpperCase()}`);

/**
 * La meta y lo juntado según el tipo: los de plata tienen que tener meta; los
 * personales no tienen ninguna de las dos (si uno pasa de plata a personal,
 * se borran solas).
 * @param escrito lo que vino en el pedido: a uno personal no se le puede poner plata.
 */
function plataSegunTipo(
  tipo: TipoObjetivo,
  meta: number | null,
  progreso: number,
  escrito: FieldValues,
): { meta: number | null; progreso: number } {
  if (tipo === 'plata') {
    if (meta === null) throw new ValidationError({ meta: 'falta' }, LABELS);
    return { meta, progreso };
  }
  const errors: Record<string, string> = {};
  if (escrito.meta != null) errors.meta = 'los objetivos personales no llevan meta';
  if (escrito.progreso != null) errors.progreso = 'los objetivos personales no llevan plata';
  if (Object.keys(errors).length > 0) throw new ValidationError(errors, LABELS);
  return { meta: null, progreso: 0 };
}

// --- Objetivos ------------------------------------------------------------------

export function createObjetivo(db: Db, input: ObjetivoInput, now: Date = new Date()): Objetivo {
  const values = applyDefaults(CAMPOS_OBJETIVO, validate(input, 'create'), now);
  const tipo = values.tipo as TipoObjetivo;
  const plata = plataSegunTipo(tipo, (values.meta as number | null) ?? null, (values.progreso as number | null) ?? 0, values);
  const timestamp = now.toISOString();
  return transaction(db, () => {
    const row = db
      .prepare(
        `INSERT INTO objetivos (code, tipo, titulo, nota, limite, meta, progreso, cumplido, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
      )
      .get(
        nextCode(db, PREFIX),
        tipo,
        values.titulo!,
        values.nota ?? null,
        values.limite ?? null,
        plata.meta,
        plata.progreso,
        values.cumplido ?? null,
        timestamp,
        timestamp,
      ) as unknown as Row;
    return toObjetivo(row);
  });
}

/** El objetivo con ese código, o `null` si no existe. */
export function findObjetivo(db: Db, code: string): Objetivo | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  const row = db.prepare(`SELECT ${COLUMNS} FROM objetivos WHERE code = ?`).get(normalized) as Row | undefined;
  return row ? toObjetivo(row) : null;
}

export function getObjetivo(db: Db, code: string): Objetivo {
  const objetivo = findObjetivo(db, code);
  if (!objetivo) throw notFound(code);
  return objetivo;
}

/** Los en curso (por fecha límite, los que no tienen al final) y los cumplidos (el más reciente primero). */
export function listObjetivos(db: Db): ObjetivosResponse {
  const enCurso = (db.prepare(`SELECT ${COLUMNS} FROM objetivos WHERE cumplido IS NULL`).all() as unknown as Row[]).map(toObjetivo);
  const cumplidos = db
    .prepare(`SELECT ${COLUMNS} FROM objetivos WHERE cumplido IS NOT NULL ORDER BY cumplido DESC, updated_at DESC, id DESC`)
    .all() as unknown as Row[];
  return { enCurso: ordenarEnCurso(enCurso), cumplidos: cumplidos.map(toObjetivo) };
}

/** Los en curso cuya fecha límite es ese día (para el resumen de la mañana). */
export function objetivosQueVencen(db: Db, fecha: string): Objetivo[] {
  const rows = db.prepare(`SELECT ${COLUMNS} FROM objetivos WHERE cumplido IS NULL AND limite = ? ORDER BY id`).all(fecha) as unknown as Row[];
  return rows.map(toObjetivo);
}

/**
 * Cambia uno o más campos. Lo que no viene queda como estaba. `cumplido: null`
 * lo vuelve a poner en curso; `progreso: null`, en 0.
 */
export function updateObjetivo(db: Db, code: string, patch: Partial<ObjetivoInput>, now: Date = new Date()): Objetivo {
  const values = validate(patch, 'update');
  const current = getObjetivo(db, code);
  const keys = ['tipo', 'titulo', 'nota', 'limite', 'cumplido'].filter((key) => values[key] !== undefined);
  const tipo = (values.tipo as TipoObjetivo | undefined) ?? current.tipo;
  const meta = values.meta !== undefined ? (values.meta as number | null) : current.meta;
  const progreso = values.progreso !== undefined ? ((values.progreso as number | null) ?? 0) : current.progreso;
  const plata = plataSegunTipo(tipo, meta, progreso, values);
  if (keys.length === 0 && plata.meta === current.meta && plata.progreso === current.progreso) return current;

  const row = db
    .prepare(
      `UPDATE objetivos SET ${[...keys, 'meta', 'progreso'].map((key) => `${key} = ?`).join(', ')}, updated_at = ?
       WHERE code = ? RETURNING ${COLUMNS}`,
    )
    .get(...keys.map((key) => values[key] ?? null), plata.meta, plata.progreso, now.toISOString(), current.code) as unknown as Row;
  return toObjetivo(row);
}

/**
 * Suma plata a lo juntado de un objetivo de plata. Sin código, va al único de
 * plata en curso (si hay más de uno, pide cuál). `llego` dice si con esto
 * llegó a la meta (y antes no).
 */
export function sumarAObjetivo(
  db: Db,
  input: { monto: number; objetivo?: string | null },
  now: Date = new Date(),
): { objetivo: Objetivo; llego: boolean } {
  const result = validateValues(CAMPOS_SUMAR, input, 'create');
  if (!result.ok) throw new ValidationError(result.errors, LABELS);
  const monto = result.values.monto as number;
  const code = result.values.objetivo as string | null | undefined;

  const objetivo = code ? getObjetivo(db, code) : unicoDePlata(db);
  if (objetivo.tipo !== 'plata') {
    throw new ValidationError({ objetivo: `${objetivo.code} es un objetivo personal: no lleva plata` }, LABELS);
  }
  const progreso = objetivo.progreso + monto;
  if (!Number.isSafeInteger(progreso)) throw new ValidationError({ monto: 'es demasiado grande' }, LABELS);
  const actualizado = updateObjetivo(db, objetivo.code, { progreso }, now);
  return { objetivo: actualizado, llego: !llegoALaMeta(objetivo) && llegoALaMeta(actualizado) };
}

function unicoDePlata(db: Db): Objetivo {
  const dePlata = listObjetivos(db).enCurso.filter((o) => o.tipo === 'plata');
  if (dePlata.length === 1) return dePlata[0]!;
  if (dePlata.length === 0) throw new ValidationError({ objetivo: 'no tenés objetivos de plata en curso' }, LABELS);
  const cuales = dePlata.map((o) => `${o.code} ${o.titulo}`).join(', ');
  throw new ValidationError({ objetivo: `tenés más de uno de plata en curso (${cuales}): decime a cuál` }, LABELS);
}

/**
 * Lo marca cumplido hoy. Si ya estaba cumplido, queda como estaba (con su
 * fecha): `yaEstaba` lo dice.
 */
export function marcarCumplido(db: Db, code: string, now: Date = new Date()): { objetivo: Objetivo; yaEstaba: boolean } {
  const current = getObjetivo(db, code);
  if (current.cumplido) return { objetivo: current, yaEstaba: true };
  return { objetivo: updateObjetivo(db, current.code, { cumplido: todayISO(now) }, now), yaEstaba: false };
}

/** Borra el objetivo y lo devuelve. Su código no se reutiliza. */
export function deleteObjetivo(db: Db, code: string): Objetivo {
  const current = getObjetivo(db, code);
  db.prepare('DELETE FROM objetivos WHERE code = ?').run(current.code);
  return current;
}
