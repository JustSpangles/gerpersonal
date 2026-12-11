import { useState, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import styles from './ConfirmDelete.module.css';

interface ConfirmDeleteProps {
  /** Qué se borra: `Gasto de <strong>$ 1.500 · comida</strong>.` */
  description: ReactNode;
  onConfirm(): Promise<void>;
  onCancel(): void;
}

/** Contenido del diálogo "¿Borrar F14?": qué se borra, que no se puede deshacer y los botones. */
export function ConfirmDelete({ description, onConfirm, onCancel }: ConfirmDeleteProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <p>
        {description} Se borran también sus fotos y videos. No se puede deshacer y el código no se vuelve a usar.
      </p>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.buttons}>
        <Button onClick={onCancel}>Cancelar</Button>
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            onConfirm().catch((reason: unknown) => {
              setError(reason instanceof Error ? reason.message : String(reason));
              setBusy(false);
            });
          }}
        >
          Borrar
        </Button>
      </div>
    </>
  );
}
