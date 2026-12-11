import { formatDate, normalizeText, weekday } from '@ger/shared';
import { useEffect, useState } from 'react';

/** Lo que comparten las pestañas de Trabajo. */

export const BASE = '/areas/trabajo';

export const errorMessage = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/** Un aviso que se borra solo a los pocos segundos (`✅ T7 guardado: …`). */
export function useAviso(ms = 6000): [string | null, (text: string | null) => void] {
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => setAviso(null), ms);
    return () => clearTimeout(timer);
  }, [aviso, ms]);
  return [aviso, setAviso];
}

/** `2026-11-30` → `Lunes 30/11` (con el año si no es el de `hoy`). */
export function diaLargo(iso: string, hoy: string): string {
  const name = weekday(iso);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${formatDate(iso, { year: iso.slice(0, 4) !== hoy.slice(0, 4) })}`;
}

/** Si algún texto tiene lo buscado, sin mayúsculas ni tildes (vacío = todos). */
export function contiene(buscado: string, ...textos: (string | null | undefined)[]): boolean {
  const wanted = normalizeText(buscado.trim());
  return wanted === '' || textos.some((texto) => texto && normalizeText(texto).includes(wanted));
}

/** `1 trabajo`, `3 trabajos`. */
export const cantidad = (n: number, singular: string, plural = `${singular}s`) => `${n} ${n === 1 ? singular : plural}`;
