import styles from './Meter.module.css';

interface MeterProps {
  value: number;
  max: number;
  /** Para lectores de pantalla: qué mide (`Cuotas de celular`). */
  label: string;
  /** `done`: llegó al máximo (se pinta con el color de "bien"). */
  tone?: 'accent' | 'done';
}

/** Barra de progreso: cuánto va de cuánto (cuotas pagadas, plata juntada…). Pasado el máximo, queda llena. */
export function Meter({ value, max, label, tone = 'accent' }: MeterProps) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className={styles.track} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}>
      <span className={[styles.bar, tone === 'done' && styles.done].filter(Boolean).join(' ')} style={{ width: `${percent}%` }} />
    </div>
  );
}
