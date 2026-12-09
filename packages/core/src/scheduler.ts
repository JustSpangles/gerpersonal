import { formatDate, nowTime, todayISO, weekday } from '@ger/shared';
import { loadAreaRegistry } from '@ger/shared/node';
import { importAreaModules } from './areaModules.ts';
import type { Db } from './db/database.ts';

/**
 * Mensajes automáticos del bot (resumen de la mañana, avisos).
 *
 * Cada área que avisa algo tiene `src/areas/<area>/avisos.ts`, que exporta
 * por defecto `defineAvisos({ pendientes, resumen })`. Se descubren por
 * carpeta, como las rutas. El planificador pregunta cada minuto y manda lo
 * que haya, en orden:
 * - **Resumen de la mañana**, desde las 07:00, una vez por día: lo de hoy de
 *   cada área (`resumen`), en el orden del menú, en un solo mensaje. Solo si
 *   alguna tiene algo.
 * - **Avisos** de cada área (`pendientes`): lo que haya que mandar ahora.
 * Lo que se manda se marca como enviado; si WhatsApp no está conectado, se
 * reintenta al minuto siguiente (así, si el núcleo estuvo apagado, avisa
 * apenas vuelve).
 */

export const HORA_RESUMEN = '07:00';

export interface AvisoPendiente {
  texto: string;
  /** Lo marca como enviado (después de mandarlo). */
  marcar(): void;
}

export interface Avisos {
  /** Lo que tiene que mandar el área ahora. Si algo ya no hace falta mandarlo, lo marca y no lo devuelve. */
  pendientes?(db: Db, now: Date): AvisoPendiente[];
  /**
   * Su parte del resumen de la mañana: las líneas de lo que hay hoy, o `[]`
   * si no hay nada. Cada parte va separada de las otras por un renglón.
   */
  resumen?(db: Db, hoy: string, now: Date): string[];
}

/** Solo da tipos a `avisos.ts`. */
export function defineAvisos(avisos: Avisos): Avisos {
  return avisos;
}

function isAvisos(value: unknown): value is Avisos {
  const a = value as Avisos | null;
  return (
    typeof a === 'object' &&
    a !== null &&
    (a.pendientes === undefined || typeof a.pendientes === 'function') &&
    (a.resumen === undefined || typeof a.resumen === 'function')
  );
}

/** Los `avisos.ts` de las áreas, en el orden del menú (así queda el resumen de la mañana). */
export async function loadAvisos(areasDir?: URL): Promise<Map<string, Avisos>> {
  const areas = await loadAreaRegistry();
  const orden = (id: string) => areas.get(id)?.order ?? Number.MAX_SAFE_INTEGER;
  const found: [string, Avisos][] = [];
  for (const [area, avisos] of await importAreaModules('avisos.ts', areasDir)) {
    if (!isAvisos(avisos)) throw new Error(`areas/${area}/avisos.ts tiene que exportar por defecto defineAvisos({ pendientes, resumen })`);
    found.push([area, avisos]);
  }
  return new Map(found.sort(([a], [b]) => orden(a) - orden(b) || a.localeCompare(b)));
}

// --- Resumen de la mañana -----------------------------------------------------

/** `☀️ ¡Buen día! Hoy, sábado 19/12:` y la parte de cada área, separadas por un renglón. */
export function textoResumen(hoy: string, partes: readonly (readonly string[])[]): string {
  return [`☀️ ¡Buen día! Hoy, ${weekday(hoy)} ${formatDate(hoy)}:`, partes.map((parte) => parte.join('\n')).join('\n\n')].join('\n');
}

export function resumenEnviado(db: Db, fecha: string): boolean {
  return db.prepare('SELECT 1 FROM resumenes_enviados WHERE fecha = ?').get(fecha) !== undefined;
}

export function marcarResumenEnviado(db: Db, fecha: string, now: Date): void {
  db.prepare('INSERT OR IGNORE INTO resumenes_enviados (fecha, enviado_at) VALUES (?, ?)').run(fecha, now.toISOString());
}

/** El resumen de hoy si ya toca y no se mandó. Si hoy no hay nada en ningún área, lo da por mandado. */
export function resumenPendiente(db: Db, avisos: ReadonlyMap<string, Avisos>, now: Date): AvisoPendiente | null {
  const hoy = todayISO(now);
  if (nowTime(now) < HORA_RESUMEN || resumenEnviado(db, hoy)) return null;
  const partes = [...avisos.values()].map((a) => a.resumen?.(db, hoy, now) ?? []).filter((parte) => parte.length > 0);
  if (partes.length === 0) {
    marcarResumenEnviado(db, hoy, now);
    return null;
  }
  return { texto: textoResumen(hoy, partes), marcar: () => marcarResumenEnviado(db, hoy, now) };
}

// --- Planificador ---------------------------------------------------------------

export interface SchedulerOptions {
  db: Db;
  avisos: ReadonlyMap<string, Avisos>;
  /** Manda un mensaje a Ger. Si tira error (WhatsApp desconectado), se reintenta en la próxima vuelta. */
  notify(texto: string): Promise<void>;
  now?: () => Date;
  intervalMs?: number;
  onError?: (error: unknown) => void;
}

/** Lo que hay que mandar ahora: el resumen de la mañana (si toca) y los avisos de cada área. */
export function pendientes(db: Db, avisos: ReadonlyMap<string, Avisos>, now: Date): AvisoPendiente[] {
  const resumen = resumenPendiente(db, avisos, now);
  return [...(resumen ? [resumen] : []), ...[...avisos.values()].flatMap((a) => a.pendientes?.(db, now) ?? [])];
}

/** Una vuelta: manda lo pendiente. Para en el primer error (se reintenta después). */
export async function runAvisos(options: Pick<SchedulerOptions, 'db' | 'avisos' | 'notify'> & { now: Date }): Promise<number> {
  let sent = 0;
  for (const aviso of pendientes(options.db, options.avisos, options.now)) {
    await options.notify(aviso.texto);
    aviso.marcar();
    sent++;
  }
  return sent;
}

export function startScheduler(options: SchedulerOptions): { stop(): void } {
  const now = options.now ?? (() => new Date());
  const onError = options.onError ?? ((error: unknown) => console.error('Avisos:', error));
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runAvisos({ ...options, now: now() });
    } catch (error) {
      onError(error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), options.intervalMs ?? 60_000);
  void tick();
  return { stop: () => clearInterval(timer) };
}
