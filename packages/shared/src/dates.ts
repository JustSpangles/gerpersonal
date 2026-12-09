import { TIMEZONE } from './constants.ts';
import { normalizeText } from './text.ts';

/**
 * Fechas y horas. En la base van en ISO (`2026-11-16`, `13:30`); se muestran
 * en formato argentino (`16/11`, 24 h). "Hoy" y "ahora" son siempre los de
 * la zona horaria del sistema, aunque el núcleo corra en otro lado.
 */

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;
const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

function zonedParts(now: Date, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** Fecha de hoy (`AAAA-MM-DD`) en la zona horaria del sistema. */
export function todayISO(now: Date = new Date(), timeZone: string = TIMEZONE): string {
  const p = zonedParts(now, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Hora actual (`HH:MM`) en la zona horaria del sistema. */
export function nowTime(now: Date = new Date(), timeZone: string = TIMEZONE): string {
  const p = zonedParts(now, timeZone);
  return `${p.hour}:${p.minute}`;
}

export function isValidISODate(text: string): boolean {
  const match = ISO_DATE.exec(text);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isValidTime(text: string): boolean {
  return HH_MM.test(text);
}

export function isValidMonth(text: string): boolean {
  const match = ISO_MONTH.exec(text);
  return Boolean(match) && Number(match![2]) >= 1 && Number(match![2]) <= 12;
}

function toISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Suma (o resta) días a una fecha ISO. */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return toISO(new Date(Date.UTC(y, m - 1, d + days)));
}

const RELATIVE_DAYS: Record<string, number> = {
  hoy: 0,
  ayer: -1,
  anteayer: -2,
  manana: 1,
  'pasado manana': 2,
};

/**
 * Interpreta una fecha escrita a mano. Acepta `hoy`, `ayer`, `anteayer`,
 * `mañana`, `16/11`, `16/11/26`, `16/11/2026` y `2026-11-16`.
 * Sin año, toma el año actual. Devuelve `null` si no es una fecha válida.
 */
export function parseDateInput(text: string, now: Date = new Date(), options: { future?: boolean } = {}): string | null {
  const s = normalizeText(text);
  const today = todayISO(now);
  const relative = RELATIVE_DAYS[s];
  if (relative !== undefined) return addDays(today, relative);

  if (ISO_DATE.test(s)) return isValidISODate(s) ? s : null;

  const match = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(s);
  if (!match) return null;
  const [, d, m, y] = match;
  const year = y === undefined ? today.slice(0, 4) : y.length === 2 ? `20${y}` : y;
  const iso = `${year}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`;
  if (!isValidISODate(iso)) return null;
  // Para algo que se agenda: sin año, una fecha que ya pasó es la del año que viene (en diciembre, `5/1` es enero próximo).
  if (options.future && y === undefined && iso < today) {
    const next = `${Number(year) + 1}${iso.slice(4)}`;
    return isValidISODate(next) ? next : null;
  }
  return iso;
}

/** Interpreta una hora: `13:30`, `13.30`, `13`, `9hs`, `ahora`. Devuelve `HH:MM` o `null`. */
export function parseTimeInput(text: string, now: Date = new Date()): string | null {
  const s = normalizeText(text);
  if (s === 'ahora') return nowTime(now);
  const match = /^(\d{1,2})(?:[:.](\d{2}))?\s*(?:hs?)?$/.exec(s);
  if (!match) return null;
  const time = `${match[1]!.padStart(2, '0')}:${match[2] ?? '00'}`;
  return isValidTime(time) ? time : null;
}

/** `2026-11-16` → `16/11` (o `16/11/2026` con `year`). */
export function formatDate(iso: string, options: { year?: boolean } = {}): string {
  const [y, m, d] = iso.split('-');
  return options.year ? `${d}/${m}/${y}` : `${d}/${m}`;
}

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;

/** Día de la semana de una fecha ISO: `2026-12-19` → `sábado`. */
export function weekday(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return DIAS_SEMANA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

/** Días de una fecha ISO a otra (negativo si la segunda es antes). */
export function daysBetween(from: string, to: string): number {
  const toUTC = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUTC(to) - toUTC(from)) / 86_400_000);
}

/** Mes (`AAAA-MM`) de una fecha ISO. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** Suma (o resta) meses a un mes `AAAA-MM`. */
export function addMonths(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return toISO(new Date(Date.UTC(y, m - 1 + months, 1))).slice(0, 7);
}

/** Primer y último día de un mes `AAAA-MM`. */
export function monthRange(month: string): { desde: string; hasta: string } {
  const desde = `${month}-01`;
  return { desde, hasta: addDays(`${addMonths(month, 1)}-01`, -1) };
}

/** `2026-11` → `noviembre 2026`. */
export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${MESES[m - 1]} ${y}`;
}

/** `2026-11` → `nov` (para ejes de gráficos). */
export function formatMonthShort(month: string): string {
  return MESES[Number(month.slice(5, 7)) - 1]!.slice(0, 3);
}

/**
 * Para ordenar cosas con fecha límite opcional (tareas, objetivos): las que
 * tienen fecha primero, de la más vieja a la más nueva (así las vencidas
 * quedan arriba), y después las que no. A igual fecha, por el número del
 * código: el orden en que se anotaron.
 */
export function compareDeadlines(a: { code: string; limite: string | null }, b: { code: string; limite: string | null }): number {
  const numero = (code: string) => Number(code.slice(1));
  if (a.limite !== b.limite) {
    if (a.limite === null) return 1;
    if (b.limite === null) return -1;
    return a.limite.localeCompare(b.limite);
  }
  return numero(a.code) - numero(b.code);
}

/**
 * Cuándo vence, en palabras: `venció el 05/12`, `vence hoy`, `vence mañana`,
 * `vence el viernes 18/12` (en la semana) o `vence el 24/12`. `null` si no tiene fecha.
 */
export function textoVence(limite: string | null, hoy: string): string | null {
  if (!limite) return null;
  const dias = daysBetween(hoy, limite);
  if (dias < 0) return dias === -1 ? 'venció ayer' : `venció el ${formatDate(limite)}`;
  if (dias === 0) return 'vence hoy';
  if (dias === 1) return 'vence mañana';
  if (dias < 7) return `vence el ${weekday(limite)} ${formatDate(limite)}`;
  return `vence el ${formatDate(limite)}`;
}
