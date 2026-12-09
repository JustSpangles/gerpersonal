import { importAreaModules } from './areaModules.ts';
import type { Db } from './db/database.ts';

/**
 * Mensajes automáticos del bot (avisos, resumen de la mañana).
 *
 * Cada área que avisa algo tiene `src/areas/<area>/avisos.ts`, que exporta
 * por defecto `defineAvisos(...)`: una función que, dada la hora, devuelve lo
 * que hay que mandar ahora. Se descubren por carpeta, como las rutas.
 * El planificador pregunta cada minuto y manda lo que haya, en orden. Lo que
 * se manda se marca como enviado; si WhatsApp no está conectado, se reintenta
 * al minuto siguiente (así, si el núcleo estuvo apagado, avisa apenas vuelve).
 */

export interface AvisoPendiente {
  texto: string;
  /** Lo marca como enviado (después de mandarlo). */
  marcar(): void;
}

/** Lo que tiene que mandar un área ahora. Si algo no hace falta mandarlo, lo marca y no lo devuelve. */
export type Avisos = (db: Db, now: Date) => AvisoPendiente[];

/** Solo da tipos a `avisos.ts`. */
export function defineAvisos(avisos: Avisos): Avisos {
  return avisos;
}

export async function loadAvisos(areasDir?: URL): Promise<Map<string, Avisos>> {
  const result = new Map<string, Avisos>();
  for (const [area, avisos] of await importAreaModules('avisos.ts', areasDir)) {
    if (typeof avisos !== 'function') throw new Error(`areas/${area}/avisos.ts tiene que exportar por defecto defineAvisos(...)`);
    result.set(area, avisos as Avisos);
  }
  return result;
}

export interface SchedulerOptions {
  db: Db;
  avisos: ReadonlyMap<string, Avisos>;
  /** Manda un mensaje a Ger. Si tira error (WhatsApp desconectado), se reintenta en la próxima vuelta. */
  notify(texto: string): Promise<void>;
  now?: () => Date;
  intervalMs?: number;
  onError?: (error: unknown) => void;
}

/** Una vuelta: manda lo pendiente de todas las áreas. Para en el primer error (se reintenta después). */
export async function runAvisos(options: Pick<SchedulerOptions, 'db' | 'avisos' | 'notify'> & { now: Date }): Promise<number> {
  let sent = 0;
  for (const avisos of options.avisos.values()) {
    for (const aviso of avisos(options.db, options.now)) {
      await options.notify(aviso.texto);
      aviso.marcar();
      sent++;
    }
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
