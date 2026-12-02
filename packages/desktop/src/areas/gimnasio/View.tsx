import { Segmented } from '../../components/index.ts';
import { areaRoute, navigate } from '../../router.ts';
import { AreaLayout } from '../AreaLayout.tsx';
import type { AreaViewProps } from '../types.ts';
import { EjerciciosTab } from './EjerciciosTab.tsx';
import { FotosTab } from './FotosTab.tsx';
import { PesoTab } from './PesoTab.tsx';
import styles from './View.module.css';

/**
 * Gimnasio: tres pestañas (`#/area/gimnasio?vista=peso`). Ejercicios (récords,
 * evolución e historial por mes), Peso corporal y Fotos de progreso (comparador
 * y galería). Copia el patrón de pantalla de Finanzas.
 */

const VISTAS = [
  { value: 'ejercicios', label: 'Ejercicios' },
  { value: 'peso', label: 'Peso' },
  { value: 'fotos', label: 'Fotos' },
] as const;

type Vista = (typeof VISTAS)[number]['value'];

export default function GimnasioView({ area, query }: AreaViewProps) {
  const vista: Vista = VISTAS.some((v) => v.value === query.vista) ? (query.vista as Vista) : 'ejercicios';

  /** Cambia la ruta conservando la pestaña; `ejercicios` es la de entrada y no se escribe. */
  const setQuery = (next: Record<string, string>) =>
    navigate(areaRoute(area.id, Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== '' && !(key === 'vista' && value === 'ejercicios')))));

  return (
    <AreaLayout area={area} subtitle={`Ejercicios, peso y fotos de progreso · códigos ${area.prefix}1, ${area.prefix}2…`}>
      <div className={styles.page}>
        <Segmented label="Sección" value={vista} options={VISTAS} onChange={(value) => setQuery({ vista: value })} />
        {vista === 'ejercicios' && <EjerciciosTab query={query} setQuery={(next) => setQuery({ ...next, vista })} />}
        {vista === 'peso' && <PesoTab />}
        {vista === 'fotos' && <FotosTab />}
      </div>
    </AreaLayout>
  );
}
