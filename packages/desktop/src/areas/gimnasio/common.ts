import { formatDate, formatFieldValue, type FieldDefinition } from '@ger/shared';
import { useEffect, useState } from 'react';

/** Lo que comparten las pestañas de Gimnasio. */

export const BASE = '/areas/gimnasio';

/** Los valores en una línea, como la confirmación del bot: `press banca · 3 × 10 · 60 kg · 19/11`. */
export function resumen(fields: readonly FieldDefinition[], values: object): string {
  const record = values as Record<string, unknown>;
  return fields
    .map((field) => formatFieldValue(field, record[field.key]))
    .filter((text) => text !== '')
    .join(' · ');
}

const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'long', timeZone: 'UTC' });

/** `2026-11-30` → `Lunes 30/11`. */
export function diaLargo(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const name = weekday.format(new Date(Date.UTC(y, m - 1, d)));
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${formatDate(iso)}`;
}

export const errorMessage = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

/** Un aviso que se borra solo a los pocos segundos (`✅ G7 guardado: …`). */
export function useAviso(ms = 6000): [string | null, (text: string | null) => void] {
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => setAviso(null), ms);
    return () => clearTimeout(timer);
  }, [aviso, ms]);
  return [aviso, setAviso];
}
