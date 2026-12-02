import { normalizeText } from '@ger/shared';
import type { RecordEjercicio } from '@ger/shared/areas/gimnasio/registros.ts';

/**
 * El ejercicio del gráfico de evolución: el elegido (de la ruta) si todavía
 * existe, escrito como está guardado; si no (no se eligió, se borró o se
 * renombró), el del récord más reciente. Así el selector siempre muestra una
 * opción que existe.
 * @param nombres los ejercicios que hay, o `undefined` si todavía no llegaron.
 */
export function ejercicioDelGrafico(
  elegido: string | undefined,
  nombres: readonly string[] | undefined,
  records: readonly RecordEjercicio[],
): string {
  if (nombres === undefined) return elegido ?? '';
  const wanted = elegido ? normalizeText(elegido) : undefined;
  const found = wanted === undefined ? undefined : nombres.find((nombre) => normalizeText(nombre) === wanted);
  if (found) return found;
  return [...records].sort((a, b) => b.fecha.localeCompare(a.fecha))[0]?.ejercicio ?? '';
}
