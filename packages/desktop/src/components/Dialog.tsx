import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Dialog.module.css';

interface DialogProps {
  open: boolean;
  title: string;
  onClose(): void;
  children: ReactNode;
  /** `lg` para fotos o contenido ancho. */
  size?: 'md' | 'lg';
}

/**
 * Ventana modal. Usa `<dialog>` del navegador: atrapa el foco y se cierra
 * con Esc. También se cierra tocando afuera.
 */
export function Dialog({ open, title, onClose, children, size = 'md' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`${styles.dialog} ${size === 'lg' ? styles.lg : ''}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        // Con un diálogo adentro de otro (una foto en grande sobre el de editar),
        // Esc cierra solo el de arriba: React haría subir el evento al de afuera.
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className={styles.content}>
          <h2 className={styles.title}>{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}
