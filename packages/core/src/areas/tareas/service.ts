import { applyDefaults, fieldLabel, formatCode, parseCode, todayISO, validateValues, type FieldValues } from '@ger/shared';
import tareas from '@ger/shared/areas/tareas/definition.ts';
import { CAMPOS_REGISTRO_TAREA, ordenarPendientes, type Tarea, type TareaInput, type TareasResponse } from '@ger/shared/areas/tareas/tareas.ts';
import { transaction, type Db } from '../../db/database.ts';
import { nextCode } from '../../records/codes.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';

/**
 * Tareas: toda la lógica. El bot, la API y el resumen de la mañana solo
 * llaman a estas funciones. Sigue el patrón de Finanzas.
 */

const PREFIX = tareas.prefix;
const LABELS = Object.fromEntries(CAMPOS_REGISTRO_TAREA.map((field) => [field.key, fieldLabel(field)]));

interface Row {
  code: string;
  titulo: string;
  nota: string | null;
  limite: string | null;
  hecha: string | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'code, titulo, nota, limite, hecha, created_at, updated_at';

const toTarea = (row: Row): Tarea => ({
  code: row.code,
  titulo: row.titulo,
  nota: row.nota,
  limite: row.limite,
  hecha: row.hecha,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

function validate(input: unknown, mode: 'create' | 'update'): FieldValues {
  const result = validateValues(CAMPOS_REGISTRO_TAREA, input, mode);
  if (!result.ok) throw new ValidationError(result.errors, LABELS);
  return result.values;
}

/**
 * `a3` → `A3`. En los comandos del bot también vale el número solo (`hecha 3`).
 * Cualquier otra cosa (u otro prefijo) no existe.
 */
export function normalizeCode(code: string): string | null {
  const text = code.trim();
  if (/^\d+$/.test(text)) return Number(text) >= 1 && Number.isSafeInteger(Number(text)) ? formatCode(PREFIX, Number(text)) : null;
  const parsed = parseCode(text);
  return parsed && parsed.prefix === PREFIX ? formatCode(parsed.prefix, parsed.number) : null;
}

const notFound = (code: string) => new NotFoundError(`No existe la tarea ${normalizeCode(code) ?? code.trim().toUpperCase()}`);

// --- Tareas ---------------------------------------------------------------------

export function createTarea(db: Db, input: TareaInput, now: Date = new Date()): Tarea {
  const values = applyDefaults(CAMPOS_REGISTRO_TAREA, validate(input, 'create'), now);
  const timestamp = now.toISOString();
  return transaction(db, () => {
    const row = db
      .prepare(
        `INSERT INTO tareas (code, titulo, nota, limite, hecha, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
      )
      .get(nextCode(db, PREFIX), values.titulo!, values.nota ?? null, values.limite ?? null, values.hecha ?? null, timestamp, timestamp) as unknown as Row;
    return toTarea(row);
  });
}

/** La tarea con ese código, o `null` si no existe. */
export function findTarea(db: Db, code: string): Tarea | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  const row = db.prepare(`SELECT ${COLUMNS} FROM tareas WHERE code = ?`).get(normalized) as Row | undefined;
  return row ? toTarea(row) : null;
}

export function getTarea(db: Db, code: string): Tarea {
  const tarea = findTarea(db, code);
  if (!tarea) throw notFound(code);
  return tarea;
}

/** Las pendientes (vencidas arriba, después por fecha y las que no tienen al final) y las hechas (la más reciente primero). */
export function listTareas(db: Db): TareasResponse {
  const pendientes = (db.prepare(`SELECT ${COLUMNS} FROM tareas WHERE hecha IS NULL`).all() as unknown as Row[]).map(toTarea);
  const hechas = db
    .prepare(`SELECT ${COLUMNS} FROM tareas WHERE hecha IS NOT NULL ORDER BY hecha DESC, updated_at DESC, id DESC`)
    .all() as unknown as Row[];
  return { pendientes: ordenarPendientes(pendientes), hechas: hechas.map(toTarea) };
}

/** Las pendientes que vencen ese día (para el resumen de la mañana). */
export function tareasQueVencen(db: Db, fecha: string): Tarea[] {
  const rows = db.prepare(`SELECT ${COLUMNS} FROM tareas WHERE hecha IS NULL AND limite = ? ORDER BY id`).all(fecha) as unknown as Row[];
  return rows.map(toTarea);
}

/** Cambia uno o más campos. Lo que no viene queda como estaba. `hecha: null` la vuelve a pendiente. */
export function updateTarea(db: Db, code: string, patch: Partial<TareaInput>, now: Date = new Date()): Tarea {
  const values = validate(patch, 'update');
  const current = getTarea(db, code);
  const keys = ['titulo', 'nota', 'limite', 'hecha'].filter((key) => values[key] !== undefined);
  if (keys.length === 0) return current;
  const row = db
    .prepare(`UPDATE tareas SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ? WHERE code = ? RETURNING ${COLUMNS}`)
    .get(...keys.map((key) => values[key] ?? null), now.toISOString(), current.code) as unknown as Row;
  return toTarea(row);
}

/**
 * La marca hecha hoy. Si ya estaba hecha, queda como estaba (con su fecha):
 * `yaEstaba` lo dice.
 */
export function marcarHecha(db: Db, code: string, now: Date = new Date()): { tarea: Tarea; yaEstaba: boolean } {
  const current = getTarea(db, code);
  if (current.hecha) return { tarea: current, yaEstaba: true };
  return { tarea: updateTarea(db, current.code, { hecha: todayISO(now) }, now), yaEstaba: false };
}

/** Borra la tarea y la devuelve. Su código no se reutiliza. */
export function deleteTarea(db: Db, code: string): Tarea {
  const current = getTarea(db, code);
  db.prepare('DELETE FROM tareas WHERE code = ?').run(current.code);
  return current;
}
