import {
  addDays,
  applyDefaults,
  fieldLabel,
  formatCode,
  isValidISODate,
  parseCode,
  validateValues,
  type FieldValues,
} from '@ger/shared';
import calendario from '@ger/shared/areas/calendario/definition.ts';
import {
  CAMPOS_EVENTO,
  type AgendarCuotasInput,
  type AgendarCuotasResponse,
  type Aviso,
  type Evento,
  type EventoInput,
  type FiltrosEventos,
} from '@ger/shared/areas/calendario/eventos.ts';
import { TIPOS_MOVIMIENTO, type TipoMovimiento } from '@ger/shared/areas/finanzas/movimientos.ts';
import { z } from 'zod';
import { transaction, type Db } from '../../db/database.ts';
import { nextCode } from '../../records/codes.ts';
import { NotFoundError, ValidationError } from '../../records/errors.ts';
import { cuotaAnotada, planActivo } from '../finanzas/service.ts';

/**
 * Calendario: toda la lógica de los eventos. El bot, la API y los avisos
 * solo llaman a estas funciones. Sigue el patrón de Finanzas.
 */

const PREFIX = calendario.prefix;
const LABELS = Object.fromEntries(CAMPOS_EVENTO.map((field) => [field.key, fieldLabel(field)]));
/** Para saber si una cuota agendada ya se pagó: se busca desde un mes y medio antes de la fecha agendada. */
const DIAS_ANTES_PAGO = 45;

interface Row {
  id: number;
  code: string;
  fecha: string;
  hora: string | null;
  titulo: string;
  mensaje: string | null;
  aviso: Aviso;
  cuota_tipo: TipoMovimiento | null;
  cuota_concepto: string | null;
  cuota_numero: number | null;
  cuota_total: number | null;
  cuota_monto: number | null;
  created_at: string;
  updated_at: string;
}

const COLUMNS =
  'id, code, fecha, hora, titulo, mensaje, aviso, cuota_tipo, cuota_concepto, cuota_numero, cuota_total, cuota_monto, created_at, updated_at';

function toEvento(db: Db, row: Row): Evento {
  const esCuota = row.cuota_tipo !== null && row.cuota_concepto !== null && row.cuota_numero !== null;
  return {
    code: row.code,
    fecha: row.fecha,
    hora: row.hora,
    titulo: row.titulo,
    mensaje: row.mensaje,
    aviso: row.aviso,
    cuota: esCuota
      ? {
          tipo: row.cuota_tipo!,
          concepto: row.cuota_concepto!,
          numero: row.cuota_numero!,
          total: row.cuota_total,
          monto: row.cuota_monto ?? 0,
          pagada: cuotaAnotada(db, {
            tipo: row.cuota_tipo!,
            concepto: row.cuota_concepto!,
            numero: row.cuota_numero!,
            desde: addDays(row.fecha, -DIAS_ANTES_PAGO),
          }),
        }
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validate(input: unknown, mode: 'create' | 'update'): FieldValues {
  const result = validateValues(CAMPOS_EVENTO, input, mode);
  if (!result.ok) throw new ValidationError(result.errors, LABELS);
  return result.values;
}

/** `e12` → `E12`; cualquier otra cosa (u otro prefijo) no existe. */
function normalizeCode(code: string): string | null {
  const parsed = parseCode(code);
  return parsed && parsed.prefix === PREFIX ? formatCode(parsed.prefix, parsed.number) : null;
}

// --- Eventos --------------------------------------------------------------------

export function createEvento(db: Db, input: EventoInput, now: Date = new Date()): Evento {
  const values = applyDefaults(CAMPOS_EVENTO, validate(input, 'create'), now);
  const timestamp = now.toISOString();
  return transaction(db, () => {
    const row = db
      .prepare(
        `INSERT INTO calendario_eventos (code, fecha, hora, titulo, mensaje, aviso, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${COLUMNS}`,
      )
      .get(
        nextCode(db, PREFIX),
        values.fecha!,
        values.hora ?? null,
        values.titulo!,
        values.mensaje ?? null,
        values.aviso ?? 'no',
        timestamp,
        timestamp,
      ) as unknown as Row;
    return toEvento(db, row);
  });
}

function findRow(db: Db, code: string): Row | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  return (db.prepare(`SELECT ${COLUMNS} FROM calendario_eventos WHERE code = ?`).get(normalized) as Row | undefined) ?? null;
}

/** El evento con ese código, o `null` si no existe. */
export function findEvento(db: Db, code: string): Evento | null {
  const row = findRow(db, code);
  return row ? toEvento(db, row) : null;
}

export function getEvento(db: Db, code: string): Evento {
  const evento = findEvento(db, code);
  if (!evento) throw new NotFoundError(`No existe el evento ${code.trim().toUpperCase()}`);
  return evento;
}

const filtrosSchema = z.strictObject({
  desde: z.string().refine(isValidISODate, 'tiene que ser una fecha AAAA-MM-DD').optional(),
  hasta: z.string().refine(isValidISODate, 'tiene que ser una fecha AAAA-MM-DD').optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(1000),
});

/** Eventos filtrados, por fecha y hora (los de todo el día primero). */
export function listEventos(db: Db, filtros: FiltrosEventos = {}): Evento[] {
  const parsed = filtrosSchema.safeParse(filtros);
  if (!parsed.success) {
    throw new ValidationError(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), issue.message])));
  }
  const { desde, hasta, limit } = parsed.data;
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (desde) {
    where.push('fecha >= ?');
    params.push(desde);
  }
  if (hasta) {
    where.push('fecha <= ?');
    params.push(hasta);
  }
  const rows = db
    .prepare(
      `SELECT ${COLUMNS} FROM calendario_eventos ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY fecha, COALESCE(hora, ''), id LIMIT ?`,
    )
    .all(...params, limit) as unknown as Row[];
  return rows.map((row) => toEvento(db, row));
}

/** Cambia uno o más campos. Lo que no viene queda como estaba. */
export function updateEvento(db: Db, code: string, patch: Partial<EventoInput>, now: Date = new Date()): Evento {
  const values = validate(patch, 'update');
  const current = getEvento(db, code);
  const keys = ['fecha', 'hora', 'titulo', 'mensaje', 'aviso'].filter((key) => values[key] !== undefined);
  if (keys.length === 0) return current;

  return transaction(db, () => {
    const row = db
      .prepare(
        `UPDATE calendario_eventos SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ?
         WHERE code = ? RETURNING ${COLUMNS}`,
      )
      .get(...keys.map((key) => values[key] ?? null), now.toISOString(), current.code) as unknown as Row;
    // Si cambia la fecha o el aviso, los avisos ya mandados de antes no cuentan para la fecha nueva.
    if (values.fecha !== undefined && values.fecha !== current.fecha) {
      db.prepare('DELETE FROM calendario_avisos_enviados WHERE evento_id = ?').run(row.id);
    }
    return toEvento(db, row);
  });
}

/** Borra el evento y lo devuelve. Su código no se reutiliza. */
export function deleteEvento(db: Db, code: string): Evento {
  const current = getEvento(db, code);
  db.prepare('DELETE FROM calendario_eventos WHERE code = ?').run(current.code);
  return current;
}

// --- Pagos de cuotas ------------------------------------------------------------

const agendarCuotasSchema = z.strictObject({
  tipo: z.enum(TIPOS_MOVIMIENTO, { error: 'tiene que ser egreso o ingreso' }),
  concepto: z.string({ error: 'falta' }).trim().min(1, 'falta'),
});

/** El mismo día del mes siguiente (o el último, si ese mes es más corto). */
function mesSiguiente(fecha: string, meses: number): string {
  const [y, m, d] = fecha.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + meses, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

/**
 * Agenda en el calendario los pagos que faltan de un plan de cuotas de
 * Finanzas: uno por mes desde la próxima, con aviso 3 días antes. Si no se
 * sabe de cuántas cuotas es el plan, agenda solo la próxima. Las cuotas que
 * ya estaban agendadas no se repiten.
 */
export function agendarCuotas(db: Db, input: AgendarCuotasInput, now: Date = new Date()): AgendarCuotasResponse {
  const parsed = agendarCuotasSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0] ?? '_'), issue.message])));
  }
  const plan = planActivo(db, parsed.data.tipo, parsed.data.concepto);
  if (!plan || !plan.proxima) throw new NotFoundError(`No hay cuotas por pagar de ${parsed.data.concepto}`);

  const numeros: number[] = [];
  const ultima = plan.total ?? plan.ultima + 1;
  for (let n = plan.ultima + 1; n <= ultima; n++) numeros.push(n);

  const timestamp = now.toISOString();
  return transaction(db, () => {
    const agendados: Evento[] = [];
    let yaEstaban = 0;
    const insert = db.prepare(
      `INSERT INTO calendario_eventos
         (code, fecha, hora, titulo, mensaje, aviso, cuota_tipo, cuota_concepto, cuota_numero, cuota_total, cuota_monto, created_at, updated_at)
       VALUES (?, ?, NULL, ?, NULL, '3', ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`,
    );
    numeros.forEach((numero, i) => {
      const exists = db
        .prepare('SELECT 1 FROM calendario_eventos WHERE cuota_tipo = ? AND cuota_concepto = ? AND cuota_numero = ?')
        .get(plan.tipo, plan.concepto, numero);
      if (exists) {
        yaEstaban++;
        return;
      }
      const titulo = `${plan.concepto} cuota ${numero}${plan.total === null ? '' : ` de ${plan.total}`}`;
      const row = insert.get(
        nextCode(db, PREFIX),
        mesSiguiente(plan.fechaUltima, i + 1),
        titulo,
        plan.tipo,
        plan.concepto,
        numero,
        plan.total,
        plan.montoCuota,
        timestamp,
        timestamp,
      ) as unknown as Row | undefined;
      if (row) agendados.push(toEvento(db, row));
    });
    return { agendados, yaEstaban };
  });
}

// --- Avisos ---------------------------------------------------------------------

export interface EventoConId extends Evento {
  id: number;
}

/** Los eventos con aviso que todavía no pasaron (desde una fecha), con su id interno, para los avisos. */
export function eventosConAviso(db: Db, desde: string): EventoConId[] {
  const rows = db
    .prepare(`SELECT ${COLUMNS} FROM calendario_eventos WHERE aviso <> 'no' AND fecha >= ? ORDER BY fecha, COALESCE(hora, ''), id`)
    .all(desde) as unknown as Row[];
  return rows.map((row) => ({ ...toEvento(db, row), id: row.id }));
}

/** Si ya se mandó el aviso de N días antes de un evento. */
export function avisoEnviado(db: Db, eventoId: number, dias: number): boolean {
  return db.prepare('SELECT 1 FROM calendario_avisos_enviados WHERE evento_id = ? AND dias = ?').get(eventoId, dias) !== undefined;
}

export function marcarAvisoEnviado(db: Db, eventoId: number, dias: number, now: Date): void {
  db.prepare('INSERT OR IGNORE INTO calendario_avisos_enviados (evento_id, dias, enviado_at) VALUES (?, ?, ?)').run(
    eventoId,
    dias,
    now.toISOString(),
  );
}

export function resumenEnviado(db: Db, fecha: string): boolean {
  return db.prepare('SELECT 1 FROM calendario_resumenes WHERE fecha = ?').get(fecha) !== undefined;
}

export function marcarResumenEnviado(db: Db, fecha: string, now: Date): void {
  db.prepare('INSERT OR IGNORE INTO calendario_resumenes (fecha, enviado_at) VALUES (?, ?)').run(fecha, now.toISOString());
}
