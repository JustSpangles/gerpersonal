import type { FieldDefinition } from '../../area.ts';
import { formatMoney } from '../../money.ts';
import { normalizeText } from '../../text.ts';

/**
 * Finanzas: un movimiento es un ingreso o un egreso.
 * Campos, tipos y contratos de la API, compartidos por el núcleo y la PC.
 */

export const TIPOS_MOVIMIENTO = ['egreso', 'ingreso'] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

/**
 * Campos que se escriben en el bot (`gasté monto - concepto - nota - fecha`), en orden.
 * Si lo último que se escribió en el lugar de la nota es una fecha, va a la
 * fecha (`skipIfNextFits`): `gasté 1500 - super - ayer`.
 */
export const CAMPOS_MOVIMIENTO: FieldDefinition[] = [
  {
    key: 'tipo',
    label: 'Tipo',
    type: 'enum',
    options: [...TIPOS_MOVIMIENTO],
    optionLabels: { egreso: 'Gasto', ingreso: 'Ingreso' },
    required: true,
  },
  { key: 'monto', label: 'Monto', type: 'money', required: true, hint: 'En pesos. Ej.: 1.500 o 1500,50' },
  // La clave sigue siendo `categoria` (base, API y filtros); se muestra como "Concepto".
  {
    key: 'categoria',
    label: 'Concepto',
    type: 'text',
    required: true,
    hint: 'Ej.: supermercado, nafta, sueldo. Si es una cuota: mercado crédito cuota 2 de 12',
  },
  { key: 'nota', label: 'Nota', type: 'text', skipIfNextFits: true },
  { key: 'fecha', label: 'Fecha', type: 'date', default: 'today' },
];

/**
 * La cuota de un movimiento: `2 de 12`, `2/12` o `2` (si no se sabe de cuántas).
 * En el bot no se escribe aparte: va al final del concepto (`mercado crédito cuota 2`).
 */
export const CAMPO_CUOTA: FieldDefinition = {
  key: 'cuota',
  label: 'Cuota',
  type: 'text',
  hint: 'Ej.: 2 de 12. Si no sabés de cuántas, 2',
  summaryWithLabel: true,
};

/** Todos los campos de un movimiento: los del bot más la cuota (ver, editar, formulario de la PC). */
export const CAMPOS_REGISTRO_MOVIMIENTO: FieldDefinition[] = [...CAMPOS_MOVIMIENTO, CAMPO_CUOTA];

/** Hasta cuántas cuotas se acepta (30 años de cuotas mensuales). */
export const MAX_CUOTAS = 360;

export interface Cuota {
  /** Número de esta cuota (1, 2, 3…). */
  cuota: number;
  /** De cuántas cuotas es el plan, o `null` si no se sabe. */
  cuotas: number | null;
}

export type CuotaResult = { ok: true; value: Cuota } | { ok: false; error: string };

const CUOTA_TEXTO = /^(?:cuota\s+)?(\d{1,3})(?:\s*(?:de|\/)\s*(\d{1,3}))?(?:\s+cuotas)?$/i;

/** Interpreta lo escrito en el campo cuota: `2 de 12`, `2/12`, `cuota 2`, `2`. */
export function parseCuota(text: string): CuotaResult {
  const match = CUOTA_TEXTO.exec(text.trim().replace(/\s+/g, ' '));
  if (!match) return { ok: false, error: 'tiene que ser el número de cuota, por ejemplo 2 de 12 (o 2 si no sabés de cuántas)' };
  const cuota = Number(match[1]);
  const cuotas = match[2] === undefined ? null : Number(match[2]);
  if (cuota < 1) return { ok: false, error: 'la primera cuota es la 1' };
  if (cuotas !== null && (cuotas < 1 || cuotas > MAX_CUOTAS)) return { ok: false, error: `el total de cuotas va del 1 al ${MAX_CUOTAS}` };
  if (cuota > (cuotas ?? MAX_CUOTAS)) return { ok: false, error: `la cuota ${cuota} no puede pasar del total (${cuotas ?? MAX_CUOTAS})` };
  return { ok: true, value: { cuota, cuotas } };
}

const CUOTA_AL_FINAL = /^(.*?)[\s,·-]*\bcuota\s+(\d{1,3}(?:\s*(?:de|\/)\s*\d{1,3})?)\s*$/i;

/**
 * Separa la cuota escrita al final del concepto: `mercado crédito cuota 2 de 12`
 * → concepto `mercado crédito` y cuota `2 de 12`. Sin cuota, devuelve el concepto tal cual.
 */
export function extraerCuota(concepto: string): { concepto: string; cuota: string | null } {
  const match = CUOTA_AL_FINAL.exec(concepto.trim());
  return match ? { concepto: match[1]!.trim(), cuota: match[2]! } : { concepto: concepto.trim(), cuota: null };
}

/** `2 de 12`, o `2` si no se sabe el total. */
export function formatCuota(cuota: number, cuotas: number | null): string {
  return cuotas === null ? String(cuota) : `${cuota} de ${cuotas}`;
}

export interface Movimiento {
  /** Código del registro: F1, F2… */
  code: string;
  tipo: TipoMovimiento;
  /** En centavos, siempre positivo (el signo lo da el tipo). */
  monto: number;
  categoria: string;
  nota: string | null;
  /** AAAA-MM-DD */
  fecha: string;
  /** Número de cuota, si es una cuota. */
  cuota: number | null;
  /** De cuántas cuotas es el plan, si se sabe. */
  cuotas: number | null;
  /** ISO 8601 (UTC) */
  createdAt: string;
  updatedAt: string;
}

/**
 * Valores para crear un movimiento (`fecha`, `nota` y `cuota` son opcionales).
 * La cuota también puede venir al final del concepto: `mercado crédito cuota 2`.
 */
export interface MovimientoInput {
  tipo: TipoMovimiento;
  monto: number;
  categoria: string;
  nota?: string | null;
  fecha?: string | null;
  /** `2 de 12`, `2/12` o `2`; vacío o `null` saca la cuota. */
  cuota?: string | null;
}

/**
 * Un plan de cuotas: los movimientos con cuota del mismo concepto y tipo.
 * Una `cuota 1` nueva empieza otro plan (el anterior queda en el historial).
 */
export interface PlanCuotas {
  tipo: TipoMovimiento;
  concepto: string;
  /** La cuota más alta anotada. */
  ultima: number;
  /** De cuántas cuotas es, o `null` si nunca se dijo. */
  total: number | null;
  /** Cuántas cuotas distintas están anotadas. */
  anotadas: number;
  /** Monto de la última cuota anotada, en centavos. */
  montoCuota: number;
  /** Lo pagado entre todas las cuotas anotadas, en centavos. */
  pagado: number;
  /** Cuántas faltan, o `null` si no se sabe el total. */
  faltan: number | null;
  /** Lo que falta pagar (faltan × monto de la última), o `null`. */
  falta: number | null;
  /** Fecha de la última cuota anotada (AAAA-MM-DD). */
  fechaUltima: string;
  /** Cuándo toca la próxima (un mes después de la última), o `null` si ya terminó. */
  proxima: string | null;
  terminado: boolean;
  /** Códigos de los movimientos del plan, del más viejo al más nuevo. */
  movimientos: string[];
}

/** Aviso del bot y la PC al anotar una cuota: cuántas faltan y cuánto. */
export function textoCuota(plan: PlanCuotas, codigo: string): string {
  const concepto = plan.concepto.charAt(0).toUpperCase() + plan.concepto.slice(1);
  if (plan.total === null) {
    return `💳 ${concepto}: cuota ${plan.ultima}. ¿De cuántas cuotas es? Decímelo así: editar ${codigo} cuota - ${plan.ultima} de 12`;
  }
  if (plan.terminado) return `💳 ${concepto}: ¡última cuota! Terminaste de pagarlo 🎉`;
  return `💳 ${concepto}: cuota ${plan.ultima} de ${plan.total} · faltan ${plan.faltan} (${formatMoney(plan.falta!)})`;
}

export interface FiltrosMovimientos {
  /** Desde esta fecha (incluida), AAAA-MM-DD. */
  desde?: string;
  /** Hasta esta fecha (incluida), AAAA-MM-DD. */
  hasta?: string;
  tipo?: TipoMovimiento;
  categoria?: string;
  limit?: number;
}

export interface TotalesFinanzas {
  ingresos: number;
  egresos: number;
  /** ingresos − egresos */
  saldo: number;
}

export interface TotalCategoria {
  categoria: string;
  total: number;
}

export interface ResumenMes extends TotalesFinanzas {
  /** AAAA-MM */
  mes: string;
  /** Saldo de todos los movimientos hasta el último día del mes. */
  saldoAcumulado: number;
}

export interface ResumenFinanzas {
  /** Mes consultado, AAAA-MM. */
  mes: string;
  totales: TotalesFinanzas;
  /** Totales del mes por categoría, de mayor a menor. */
  porCategoria: Record<TipoMovimiento, TotalCategoria[]>;
  /** Los últimos meses hasta el consultado (incluido), del más viejo al más nuevo. */
  meses: ResumenMes[];
}

// Respuestas de la API (`/areas/finanzas/...`).
export interface MovimientosResponse {
  movimientos: Movimiento[];
}
export interface MovimientoResponse {
  movimiento: Movimiento;
}
export interface CategoriasResponse {
  categorias: string[];
}
export interface CuotasResponse {
  /** Planes que siguen (o de los que no se sabe el total), por fecha de la próxima cuota. */
  activos: PlanCuotas[];
  /** Planes terminados, del más reciente al más viejo. */
  terminados: PlanCuotas[];
}

// --- Colores de los conceptos -------------------------------------------------------
// La paleta y el color automático son del tema (programa de PC); acá va solo lo que se guarda.

const COLOR_HEX = /^#[0-9a-f]{6}$/;

/** Un color guardado: `#rrggbb` en minúsculas. */
export function isColorValido(color: string): boolean {
  return COLOR_HEX.test(color);
}

/** La clave con la que se guarda el color de un concepto: sin mayúsculas ni tildes. */
export function claveConcepto(concepto: string): string {
  return normalizeText(concepto);
}

export interface ColoresResponse {
  /** Colores elegidos a mano, por clave del concepto (`claveConcepto`). */
  colores: Record<string, string>;
  /**
   * Los conceptos en el orden en que se usaron por primera vez: el color
   * automático de cada uno sale de su lugar acá, así no se repiten entre los
   * primeros y no cambian cuando aparecen conceptos nuevos.
   */
  orden: string[];
}

export interface ColorInput {
  concepto: string;
  /** `#rrggbb`, o `null` para volver al automático. */
  color: string | null;
}
