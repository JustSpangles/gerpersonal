import { claveConcepto, type ColoresResponse } from '@ger/shared/areas/finanzas/movimientos.ts';
import { palettes } from '../../theme/index.ts';

/**
 * Colores de los conceptos en los gráficos: el que eligió Ger o, si no
 * eligió, uno automático de la paleta del tema. El automático sale del nombre
 * del concepto, así un concepto no cambia de color cuando aparecen otros.
 */

/**
 * El color automático: el del lugar del concepto en `orden` (el orden de su
 * primer uso), así los primeros 8 no se repiten. Si no está en la lista
 * (todavía no se usó), uno que sale de su nombre.
 */
export function colorAutomatico(concepto: string, orden: readonly string[] = []): string {
  const clave = claveConcepto(concepto);
  const index = orden.findIndex((c) => claveConcepto(c) === clave);
  if (index >= 0) return palettes.concepts[index % palettes.concepts.length]!;
  let hash = 0;
  for (const char of clave) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return palettes.concepts[hash % palettes.concepts.length]!;
}

export function colorDeConcepto(concepto: string, datos: ColoresResponse | undefined): string {
  return datos?.colores[claveConcepto(concepto)] ?? colorAutomatico(concepto, datos?.orden);
}
