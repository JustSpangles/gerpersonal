import tareas from '@ger/shared/areas/tareas/definition.ts';
import type { Db } from '../../db/database.ts';
import { defineAvisos } from '../../scheduler.ts';
import { tareasQueVencen } from './service.ts';

/**
 * Tareas en el resumen de la mañana: las pendientes que vencen hoy, con su
 * código (para contestar `hecha A3`). Las vencidas de antes no se repiten
 * cada día: se ven con `tareas`.
 */
export function resumenTareas(db: Db, hoy: string): string[] {
  const deHoy = tareasQueVencen(db, hoy);
  if (deHoy.length === 0) return [];
  return [`${tareas.emoji} ${deHoy.length === 1 ? 'Tarea que vence hoy' : 'Tareas que vencen hoy'}:`, ...deHoy.map((t) => `• ${t.code} ${t.titulo}`)];
}

export default defineAvisos({ resumen: resumenTareas });
