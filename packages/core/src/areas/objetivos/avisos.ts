import objetivos from '@ger/shared/areas/objetivos/definition.ts';
import { textoProgreso } from '@ger/shared/areas/objetivos/objetivos.ts';
import type { Db } from '../../db/database.ts';
import { defineAvisos } from '../../scheduler.ts';
import { objetivosQueVencen } from './service.ts';

/**
 * Objetivos en el resumen de la mañana: los en curso cuya fecha límite es
 * hoy (los de plata, con cuánto llevás).
 */
export function resumenObjetivos(db: Db, hoy: string): string[] {
  const deHoy = objetivosQueVencen(db, hoy);
  if (deHoy.length === 0) return [];
  return [
    `${objetivos.emoji} ${deHoy.length === 1 ? 'Objetivo con fecha límite hoy' : 'Objetivos con fecha límite hoy'}:`,
    ...deHoy.map((o) => `• ${o.code} ${o.titulo}${o.meta === null ? '' : ` · ${textoProgreso(o)}`}`),
  ];
}

export default defineAvisos({ resumen: resumenObjetivos });
