import { claveConcepto, type ColoresResponse } from '@ger/shared/areas/finanzas/movimientos.ts';
import { useState } from 'react';
import { Button, Dialog } from '../../components/index.ts';
import { useCore } from '../../core/CoreProvider.tsx';
import { palettes } from '../../theme/index.ts';
import { colorAutomatico } from './colores.ts';
import styles from './ColorDialog.module.css';

interface ColorDialogProps {
  /** El concepto al que se le elige color, o `null` (cerrado). */
  concepto: string | null;
  colores: ColoresResponse | undefined;
  onClose(): void;
  onSaved(colores: ColoresResponse): void;
}

/** Elegir el color de un concepto: uno de la paleta, uno a mano o el automático. */
export function ColorDialog({ concepto, colores, onClose, onSaved }: ColorDialogProps) {
  return (
    <Dialog open={concepto !== null} title={concepto ? `Color de «${concepto}»` : 'Color'} onClose={onClose}>
      {concepto && <ColorPicker key={concepto} concepto={concepto} colores={colores} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function ColorPicker({ concepto, colores, onClose, onSaved }: Omit<ColorDialogProps, 'concepto'> & { concepto: string }) {
  const { api } = useCore();
  const elegido = colores?.colores[claveConcepto(concepto)] ?? null;
  const automatico = colorAutomatico(concepto, colores?.orden);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(color: string | null) {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.put<ColoresResponse>('/areas/finanzas/colores', { concepto, color }));
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  }

  return (
    <div className={styles.picker}>
      <p className={styles.muted}>Se usa en la torta y en las barras de gastos por concepto.</p>
      <div className={styles.swatches} role="group" aria-label="Colores">
        {palettes.conceptChoices.map((color) => (
          <button
            key={color}
            type="button"
            className={styles.swatch}
            style={{ background: color }}
            aria-pressed={elegido === color}
            aria-label={color}
            disabled={busy}
            onClick={() => void guardar(color)}
          />
        ))}
      </div>
      <div className={styles.row}>
        <label className={styles.custom}>
          Otro:
          <input
            type="color"
            defaultValue={elegido ?? automatico}
            disabled={busy}
            onChange={(event) => void guardar(event.target.value)}
          />
        </label>
        <Button size="sm" disabled={busy || elegido === null} onClick={() => void guardar(null)}>
          <span className={styles.dot} style={{ background: automatico }} aria-hidden="true" />
          Automático
        </Button>
      </div>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.buttons}>
        <Button onClick={onClose}>Cerrar</Button>
      </div>
    </div>
  );
}
