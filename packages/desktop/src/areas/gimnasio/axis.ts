/**
 * Eje Y con marcas redondas (de a 1, 2, 5, 10, 20, 50…) que abarcan los datos
 * con un margen. Recharts, con un dominio calculado, pone marcas como 45, 52, 59.
 * Los pasos son enteros: sirven igual para kg y para repeticiones.
 */
export function niceAxis(values: readonly number[], pad: number): { domain: [number, number]; ticks: number[] } {
  const min = Math.max(0, Math.min(...values) - pad);
  const max = Math.max(...values) + pad;
  const raw = (max - min) / 4;
  const magnitude = Math.max(1, 10 ** Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((candidate) => candidate >= raw)!;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  return { domain: [lo, hi], ticks };
}
