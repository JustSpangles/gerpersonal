import {
  addMonths,
  applyDefaults,
  fieldLabel,
  formatCode,
  isValidISODate,
  isValidMonth,
  monthRange,
  normalizeText,
  monthOf,
  parseCode,
  todayISO,
  validateValues,
  type FieldValue,
  type FieldValues,
} from '@ger/shared';
import finanzas from '@ger/shared/areas/finanzas/definition.ts';
import {
  CAMPOS_REGISTRO_MOVIMIENTO,
  TIPOS_MOVIMIENTO,
  claveConcepto,
  extraerCuota,
  isColorValido,
  parseCuota,
  type ColoresResponse,
  type ColorInput,
  type Cuota,
  type CuotasResponse,
  type FiltrosMovimientos,
  type PlanCuotas,
  type Movimiento,
  type MovimientoInput,
  type ResumenFinanzas,
  type ResumenMes,
  type TipoMovimiento,
  type TotalCategoria,
} from '@ger/shared/areas/finanzas/movimientos.ts';
import { z } from 'zod';
import { transaction, type Db } from '../../db/database.ts';
import { nextCode } from '../../records/codes.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';

/**
 * Finanzas: toda la lógica de los movimientos (ingresos y egresos).
 * El bot y la API solo llaman a estas funciones. Cada una valida lo que
 * recibe, así da igual de dónde vengan los datos.
 *
 * Es la plantilla para las demás áreas: crear, ver, listar, editar, borrar
 * y estadísticas, con el código del registro (F1, F2…) como identificador.
 */

const PREFIX = finanzas.prefix;
const LABELS = Object.fromEntries(CAMPOS_REGISTRO_MOVIMIENTO.map((field) => [field.key, fieldLabel(field)]));

interface Row {
  code: string;
  tipo: TipoMovimiento;
  monto: number;
  categoria: string;
  nota: string | null;
  fecha: string;
  cuota: number | null;
  cuotas: number | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'code, tipo, monto, categoria, nota, fecha, cuota, cuotas, created_at, updated_at';

function toMovimiento(row: Row): Movimiento {
  return {
    code: row.code,
    tipo: row.tipo,
    monto: row.monto,
    categoria: row.categoria,
    nota: row.nota,
    fecha: row.fecha,
    cuota: row.cuota,
    cuotas: row.cuotas,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validate(input: unknown, mode: 'create' | 'update'): FieldValues {
  const result = validateValues(CAMPOS_REGISTRO_MOVIMIENTO, input, mode);
  if (!result.ok) throw new ValidationError(result.errors, LABELS);
  return result.values;
}

/** `f12` → `F12`; cualquier otra cosa (u otro prefijo) no existe. */
function normalizeCode(code: string): string | null {
  const parsed = parseCode(code);
  return parsed && parsed.prefix === PREFIX ? formatCode(parsed.prefix, parsed.number) : null;
}

/**
 * Si ya hay una categoría que se escribe igual salvo mayúsculas o tildes,
 * se usa esa (`Comida` → `comida`), así los gráficos no la parten en dos.
 */
function resolveCategoria(db: Db, categoria: string, exceptCode?: string): string {
  const wanted = normalizeText(categoria);
  const rows = db
    .prepare('SELECT DISTINCT categoria FROM finanzas_movimientos WHERE code <> ?')
    .all(exceptCode ?? '') as { categoria: string }[];
  return rows.find((row) => normalizeText(row.categoria) === wanted)?.categoria ?? categoria.replace(/\s+/g, ' ');
}

// --- Cuotas -----------------------------------------------------------------------

/** Valida lo escrito como cuota (`2 de 12`); el error va al campo donde se escribió. */
function leerCuota(texto: string, campo: 'cuota' | 'categoria'): Cuota {
  const parsed = parseCuota(texto);
  if (!parsed.ok) throw new ValidationError({ [campo]: parsed.error }, LABELS);
  return parsed.value;
}

/**
 * Separa la cuota escrita al final del concepto (`mercado crédito cuota 2`).
 * Si además vino el campo `cuota`, gana el campo.
 */
function separarConcepto(texto: string, campoCuota: FieldValue | undefined): { concepto: string; cuota: Cuota | null } {
  const { concepto, cuota: alFinal } = extraerCuota(texto);
  if (concepto === '') {
    throw new ValidationError({ categoria: 'falta el concepto antes de «cuota»: por ejemplo, mercado crédito cuota 2' }, LABELS);
  }
  if (typeof campoCuota === 'string') return { concepto, cuota: leerCuota(campoCuota, 'cuota') };
  return { concepto, cuota: alFinal === null ? null : leerCuota(alFinal, 'categoria') };
}

/**
 * Si la cuota no dice de cuántas es, el total sale de la cuota anterior del
 * mismo plan (mismo concepto y tipo). Una cuota 1 empieza un plan nuevo.
 */
function totalDelPlan(db: Db, tipo: string, categoria: string, cuota: number, exceptCode = ''): number | null {
  if (cuota === 1) return null;
  const row = db
    .prepare(
      `SELECT cuotas FROM finanzas_movimientos
       WHERE tipo = ? AND categoria = ? AND cuota IS NOT NULL AND cuota < ? AND code <> ?
       ORDER BY fecha DESC, id DESC LIMIT 1`,
    )
    .get(tipo, categoria, cuota, exceptCode) as { cuotas: number | null } | undefined;
  return row?.cuotas != null && cuota <= row.cuotas ? row.cuotas : null;
}

// --- Registros -----------------------------------------------------------------

export function createMovimiento(db: Db, input: MovimientoInput, now: Date = new Date()): Movimiento {
  const values = applyDefaults(CAMPOS_REGISTRO_MOVIMIENTO, validate(input, 'create'), now);
  // Antes de la transacción: un error en los datos no gasta un código.
  const { concepto, cuota } = separarConcepto(String(values.categoria), values.cuota ?? undefined);
  const timestamp = now.toISOString();

  return transaction(db, () => {
    const categoria = resolveCategoria(db, concepto);
    const tipo = String(values.tipo);
    const total = cuota ? (cuota.cuotas ?? totalDelPlan(db, tipo, categoria, cuota.cuota)) : null;
    const code = nextCode(db, PREFIX);
    const row = db
      .prepare(
        `INSERT INTO finanzas_movimientos (code, tipo, monto, categoria, nota, fecha, cuota, cuotas, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
      )
      .get(
        code,
        tipo,
        values.monto!,
        categoria,
        values.nota ?? null,
        values.fecha!,
        cuota?.cuota ?? null,
        total,
        timestamp,
        timestamp,
      ) as unknown as Row;
    return toMovimiento(row);
  });
}

/** El movimiento con ese código, o `null` si no existe. */
export function findMovimiento(db: Db, code: string): Movimiento | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  const row = db.prepare(`SELECT ${COLUMNS} FROM finanzas_movimientos WHERE code = ?`).get(normalized) as Row | undefined;
  return row ? toMovimiento(row) : null;
}

export function getMovimiento(db: Db, code: string): Movimiento {
  const movimiento = findMovimiento(db, code);
  if (!movimiento) throw new NotFoundError(`No existe el movimiento ${code.trim().toUpperCase()}`);
  return movimiento;
}

const filtrosSchema = z.strictObject({
  desde: z.string().refine(isValidISODate, 'tiene que ser una fecha AAAA-MM-DD').optional(),
  hasta: z.string().refine(isValidISODate, 'tiene que ser una fecha AAAA-MM-DD').optional(),
  tipo: z.enum(TIPOS_MOVIMIENTO, { error: 'tiene que ser egreso o ingreso' }).optional(),
  categoria: z.string().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

/** Movimientos filtrados, del más nuevo al más viejo. */
export function listMovimientos(db: Db, filtros: FiltrosMovimientos = {}): Movimiento[] {
  const parsed = filtrosSchema.safeParse(filtros);
  if (!parsed.success) {
    const errors = Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), issue.message]));
    throw new ValidationError(errors);
  }
  const { desde, hasta, tipo, categoria, limit } = parsed.data;

  const where: string[] = [];
  const params: (string | number)[] = [];
  const filter = (clause: string, value: string | undefined) => {
    if (value === undefined) return;
    where.push(clause);
    params.push(value);
  };
  filter('fecha >= ?', desde);
  filter('fecha <= ?', hasta);
  filter('tipo = ?', tipo);
  filter('categoria = ?', categoria);

  const rows = db
    .prepare(
      `SELECT ${COLUMNS} FROM finanzas_movimientos
       ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY fecha DESC, id DESC LIMIT ?`,
    )
    .all(...params, limit) as unknown as Row[];
  return rows.map(toMovimiento);
}

/**
 * Cambia uno o más campos. Lo que no viene queda como estaba.
 * `cuota` vacía (`null`) saca la cuota; un concepto con `cuota N` al final también la cambia.
 */
export function updateMovimiento(db: Db, code: string, patch: Partial<MovimientoInput>, now: Date = new Date()): Movimiento {
  const values = validate(patch, 'update');
  const current = getMovimiento(db, code);

  const sets: Record<string, string | number | null> = {};
  for (const key of ['tipo', 'monto', 'nota', 'fecha'] as const) {
    if (values[key] !== undefined) sets[key] = values[key];
  }
  // undefined = la cuota no cambia; null = se saca.
  let cuota: Cuota | null | undefined;
  let categoria = current.categoria;
  if (typeof values.categoria === 'string') {
    const separado = separarConcepto(values.categoria, values.cuota ?? undefined);
    categoria = sets.categoria = resolveCategoria(db, separado.concepto, current.code);
    if (separado.cuota !== null) cuota = separado.cuota;
  }
  if (values.cuota !== undefined) cuota = values.cuota === null ? null : leerCuota(String(values.cuota), 'cuota');
  if (cuota !== undefined) {
    sets.cuota = cuota?.cuota ?? null;
    // Sin total escrito: se queda el que tenía (si sigue sirviendo) o el del plan.
    const tipo = String(sets.tipo ?? current.tipo);
    sets.cuotas = cuota
      ? (cuota.cuotas ??
        (current.cuotas !== null && cuota.cuota <= current.cuotas ? current.cuotas : totalDelPlan(db, tipo, categoria, cuota.cuota, current.code)))
      : null;
  }

  const keys = Object.keys(sets);
  if (keys.length === 0) return current;

  const row = db
    .prepare(
      `UPDATE finanzas_movimientos SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ?
       WHERE code = ? RETURNING ${COLUMNS}`,
    )
    .get(...keys.map((key) => sets[key] ?? null), now.toISOString(), current.code) as unknown as Row;
  return toMovimiento(row);
}

/** Borra el movimiento y lo devuelve (para confirmar qué se borró). Su código no se reutiliza. */
export function deleteMovimiento(db: Db, code: string): Movimiento {
  const current = getMovimiento(db, code);
  db.prepare('DELETE FROM finanzas_movimientos WHERE code = ?').run(current.code);
  return current;
}

// --- Consultas y estadísticas ---------------------------------------------------

/** Categorías usadas (opcionalmente de un tipo), de la más usada a la menos. */
export function listCategorias(db: Db, tipo?: TipoMovimiento): string[] {
  if (tipo !== undefined && !TIPOS_MOVIMIENTO.includes(tipo)) {
    throw new ValidationError({ tipo: 'tiene que ser egreso o ingreso' });
  }
  const rows = db
    .prepare(
      `SELECT categoria FROM finanzas_movimientos
       ${tipo ? 'WHERE tipo = ?' : ''}
       GROUP BY categoria ORDER BY COUNT(*) DESC, MAX(fecha) DESC, categoria`,
    )
    .all(...(tipo ? [tipo] : [])) as { categoria: string }[];
  return rows.map((row) => row.categoria);
}

export interface OpcionesResumen {
  /** Mes a resumir, AAAA-MM. Por defecto, el actual. */
  mes?: string;
  /** Cuántos meses mostrar en la evolución (contando el pedido). Por defecto, 12. */
  meses?: number;
}

const SIGNED = "CASE tipo WHEN 'ingreso' THEN monto ELSE -monto END";

/** Totales del mes, por categoría y la evolución de los últimos meses. */
export function getResumen(db: Db, opciones: OpcionesResumen = {}, now: Date = new Date()): ResumenFinanzas {
  const mes = opciones.mes ?? monthOf(todayISO(now));
  const cantidad = opciones.meses ?? 12;
  const errors: Record<string, string> = {};
  if (!isValidMonth(mes)) errors.mes = 'tiene que ser un mes AAAA-MM';
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 120) errors.meses = 'tiene que ser un número entre 1 y 120';
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);

  const primero = addMonths(mes, -(cantidad - 1));
  const desde = monthRange(primero).desde;
  const hasta = monthRange(mes).hasta;

  // Saldo de todo lo anterior al primer mes, para arrancar el acumulado.
  const anterior = db.prepare(`SELECT COALESCE(SUM(${SIGNED}), 0) AS saldo FROM finanzas_movimientos WHERE fecha < ?`).get(desde) as {
    saldo: number;
  };

  const porMes = new Map(
    (
      db
        .prepare(
          `SELECT substr(fecha, 1, 7) AS mes,
                  COALESCE(SUM(CASE tipo WHEN 'ingreso' THEN monto END), 0) AS ingresos,
                  COALESCE(SUM(CASE tipo WHEN 'egreso' THEN monto END), 0) AS egresos
           FROM finanzas_movimientos WHERE fecha BETWEEN ? AND ? GROUP BY 1`,
        )
        .all(desde, hasta) as { mes: string; ingresos: number; egresos: number }[]
    ).map((row) => [row.mes, row]),
  );

  const meses: ResumenMes[] = [];
  let acumulado = anterior.saldo;
  for (let i = 0; i < cantidad; i++) {
    const m = addMonths(primero, i);
    const row = porMes.get(m);
    const ingresos = row?.ingresos ?? 0;
    const egresos = row?.egresos ?? 0;
    acumulado += ingresos - egresos;
    meses.push({ mes: m, ingresos, egresos, saldo: ingresos - egresos, saldoAcumulado: acumulado });
  }

  const delMes = monthRange(mes);
  const categorias = db
    .prepare(
      `SELECT tipo, categoria, SUM(monto) AS total FROM finanzas_movimientos
       WHERE fecha BETWEEN ? AND ? GROUP BY tipo, categoria ORDER BY total DESC, categoria`,
    )
    .all(delMes.desde, delMes.hasta) as { tipo: TipoMovimiento; categoria: string; total: number }[];
  const porCategoria: Record<TipoMovimiento, TotalCategoria[]> = { egreso: [], ingreso: [] };
  for (const row of categorias) porCategoria[row.tipo].push({ categoria: row.categoria, total: row.total });

  const ultimo = meses.at(-1)!;
  return {
    mes,
    totales: { ingresos: ultimo.ingresos, egresos: ultimo.egresos, saldo: ultimo.saldo },
    porCategoria,
    meses,
  };
}

// --- Planes de cuotas -------------------------------------------------------------

/** El mismo día del mes siguiente (o el último, si ese mes es más corto): 31/01 → 28/02. */
function unMesDespues(fecha: string): string {
  const mes = addMonths(monthOf(fecha), 1);
  const ultimoDia = monthRange(mes).hasta;
  const dia = fecha.slice(8, 10);
  return dia > ultimoDia.slice(8, 10) ? ultimoDia : `${mes}-${dia}`;
}

function armarPlan(rows: readonly Row[]): PlanCuotas {
  const masNueva = rows.at(-1)!;
  const ultima = Math.max(...rows.map((row) => row.cuota!));
  const total = rows.findLast((row) => row.cuotas !== null)?.cuotas ?? null;
  const terminado = total !== null && ultima >= total;
  const faltan = total === null ? null : Math.max(total - ultima, 0);
  return {
    tipo: masNueva.tipo,
    concepto: masNueva.categoria,
    ultima,
    total,
    anotadas: new Set(rows.map((row) => row.cuota)).size,
    montoCuota: masNueva.monto,
    pagado: rows.reduce((sum, row) => sum + row.monto, 0),
    faltan,
    falta: faltan === null ? null : faltan * masNueva.monto,
    fechaUltima: masNueva.fecha,
    proxima: terminado ? null : unMesDespues(masNueva.fecha),
    terminado,
    movimientos: rows.map((row) => row.code),
  };
}

function todosLosPlanes(db: Db): PlanCuotas[] {
  const rows = db
    .prepare(`SELECT ${COLUMNS} FROM finanzas_movimientos WHERE cuota IS NOT NULL ORDER BY tipo, categoria, fecha, id`)
    .all() as unknown as Row[];
  const planes: PlanCuotas[] = [];
  let actual: Row[] = [];
  for (const row of rows) {
    const mismoPlan = actual.length > 0 && actual[0]!.tipo === row.tipo && actual[0]!.categoria === row.categoria;
    // Otra cuota 1 del mismo concepto es un plan nuevo (p. ej. otro préstamo después de terminar el primero).
    if (actual.length > 0 && (!mismoPlan || row.cuota === 1)) {
      planes.push(armarPlan(actual));
      actual = [];
    }
    actual.push(row);
  }
  if (actual.length > 0) planes.push(armarPlan(actual));
  return planes;
}

/**
 * Los planes de cuotas: los que siguen (por fecha de la próxima cuota) y
 * los terminados (del más reciente al más viejo).
 */
export function listPlanesCuotas(db: Db): CuotasResponse {
  const planes = todosLosPlanes(db);
  return {
    activos: planes.filter((plan) => !plan.terminado).sort((a, b) => a.proxima!.localeCompare(b.proxima!)),
    terminados: planes.filter((plan) => plan.terminado).sort((a, b) => b.fechaUltima.localeCompare(a.fechaUltima)),
  };
}

/** El plan de cuotas al que pertenece un movimiento, o `null` si no es una cuota. */
export function planDeMovimiento(db: Db, code: string): PlanCuotas | null {
  const normalized = normalizeCode(code);
  return (normalized && todosLosPlanes(db).find((plan) => plan.movimientos.includes(normalized))) || null;
}

// --- Colores de los conceptos -------------------------------------------------------

/** Los colores elegidos a mano, por clave del concepto. Los que no están usan el automático. */
export function listColores(db: Db): ColoresResponse {
  const rows = db.prepare('SELECT clave, color FROM finanzas_colores ORDER BY clave').all() as { clave: string; color: string }[];
  const orden = db.prepare('SELECT categoria FROM finanzas_movimientos GROUP BY categoria ORDER BY MIN(id)').all() as { categoria: string }[];
  return { colores: Object.fromEntries(rows.map((row) => [row.clave, row.color])), orden: orden.map((row) => row.categoria) };
}

const colorSchema = z.strictObject({
  concepto: z.string({ error: 'falta' }).trim().min(1, 'falta'),
  color: z
    .string({ error: 'tiene que ser un color #rrggbb' })
    .transform((color) => color.toLowerCase())
    .refine(isColorValido, 'tiene que ser un color #rrggbb')
    .nullable(),
});

/** Elige el color de un concepto (`null` vuelve al automático). Devuelve todos los colores. */
export function setColor(db: Db, input: ColorInput): ColoresResponse {
  const parsed = colorSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), issue.message])));
  }
  const clave = claveConcepto(parsed.data.concepto);
  if (parsed.data.color === null) db.prepare('DELETE FROM finanzas_colores WHERE clave = ?').run(clave);
  else {
    db.prepare('INSERT INTO finanzas_colores (clave, color) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET color = excluded.color').run(
      clave,
      parsed.data.color,
    );
  }
  return listColores(db);
}

// --- Para el Calendario --------------------------------------------------------------

/** El plan de cuotas en curso de un concepto (sin importar mayúsculas ni tildes), o `null`. */
export function planActivo(db: Db, tipo: TipoMovimiento, concepto: string): PlanCuotas | null {
  const clave = claveConcepto(concepto);
  return listPlanesCuotas(db).activos.find((plan) => plan.tipo === tipo && claveConcepto(plan.concepto) === clave) ?? null;
}

/**
 * Si ya se anotó la cuota N de un concepto, desde una fecha (así no se
 * confunde con la misma cuota de un plan viejo del mismo concepto).
 */
export function cuotaAnotada(db: Db, cuota: { tipo: TipoMovimiento; concepto: string; numero: number; desde: string }): boolean {
  const row = db
    .prepare('SELECT 1 FROM finanzas_movimientos WHERE tipo = ? AND categoria = ? AND cuota = ? AND fecha >= ? LIMIT 1')
    .get(cuota.tipo, cuota.concepto, cuota.numero, cuota.desde);
  return row !== undefined;
}

