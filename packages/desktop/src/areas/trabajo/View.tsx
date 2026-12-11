import { Segmented } from '../../components/index.ts';
import { areaRoute, navigate } from '../../router.ts';
import { AreaLayout } from '../AreaLayout.tsx';
import type { AreaViewProps } from '../types.ts';
import { ClientesTab } from './ClientesTab.tsx';
import { HerramientasTab } from './HerramientasTab.tsx';
import { HistorialTab } from './HistorialTab.tsx';
import { ProcedimientosTab } from './ProcedimientosTab.tsx';
import styles from './View.module.css';

/**
 * Trabajo (gasista): cuatro pestañas (`#/area/trabajo?vista=clientes&c=T3`).
 * Historial (la de entrada: es lo que más se usa), Clientes (con la ficha de
 * cada uno y sus trabajos), Herramientas (las que tiene y las que le faltan) y
 * Procedimientos (el paso a paso). Copia el patrón de Gimnasio.
 */

const VISTAS = [
  { value: 'historial', label: 'Historial' },
  { value: 'clientes', label: 'Clientes' },
  { value: 'herramientas', label: 'Herramientas' },
  { value: 'procedimientos', label: 'Procedimientos' },
] as const;

type Vista = (typeof VISTAS)[number]['value'];

export default function TrabajoView({ area, query }: AreaViewProps) {
  const vista: Vista = VISTAS.some((v) => v.value === query.vista) ? (query.vista as Vista) : 'historial';

  /** Cambia la ruta; `historial` es la de entrada y no se escribe. Lo vacío tampoco. */
  const setQuery = (next: Record<string, string>) =>
    navigate(areaRoute(area.id, Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== '' && !(key === 'vista' && value === 'historial')))));

  return (
    <AreaLayout area={area} subtitle={`Historial, clientes, herramientas y procedimientos · códigos ${area.prefix}1, ${area.prefix}2…`}>
      <div className={styles.page}>
        <Segmented label="Sección" value={vista} options={VISTAS} onChange={(value) => setQuery({ vista: value })} />
        {vista === 'historial' && <HistorialTab onCliente={(c) => setQuery({ vista: 'clientes', c })} />}
        {vista === 'clientes' && <ClientesTab elegido={query.c ?? ''} onElegir={(c) => setQuery({ vista, c })} />}
        {vista === 'herramientas' && <HerramientasTab />}
        {vista === 'procedimientos' && <ProcedimientosTab elegido={query.p ?? ''} onElegir={(p) => setQuery({ vista, p })} />}
      </div>
    </AreaLayout>
  );
}
