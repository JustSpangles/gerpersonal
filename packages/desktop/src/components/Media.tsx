import { isVideo, type Foto } from '@ger/shared';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import styles from './Media.module.css';
import { Photo } from './Photo.tsx';
import { Video } from './Video.tsx';

/**
 * Fotos y videos de un registro: la miniatura (una foto, o un cuadro con ▶
 * para un video, que no se baja hasta abrirlo) y el visor en grande, con
 * anterior y siguiente.
 */

/** `Foto 2 de T14` o `Video 1 de T14`. */
export const mediaLabel = (foto: Foto, index: number) => `${isVideo(foto.mime) ? 'Video' : 'Foto'} ${index + 1} de ${foto.recordCode}`;

interface MediaThumbProps {
  foto: Foto;
  /** Lugar en la lista (para el texto que lee el lector de pantalla). */
  index: number;
  onOpen(): void;
  className?: string;
}

export function MediaThumb({ foto, index, onOpen, className }: MediaThumbProps) {
  const label = mediaLabel(foto, index);
  return (
    <button type="button" className={[styles.thumb, className].filter(Boolean).join(' ')} onClick={onOpen} aria-label={`Ver ${isVideo(foto.mime) ? 'el video' : 'la foto'} ${index + 1} de ${foto.recordCode}`}>
      {isVideo(foto.mime) ? (
        <span className={styles.videoTile} role="img" aria-label={label}>
          <span className={styles.play} aria-hidden="true">
            ▶
          </span>
          Video
        </span>
      ) : (
        <Photo id={foto.id} alt={label} />
      )}
    </button>
  );
}

interface MediaViewerProps {
  fotos: readonly Foto[];
  /** La que se está viendo, o `null` (cerrado). */
  index: number | null;
  onIndex(index: number | null): void;
}

export function MediaViewer({ fotos, index, onIndex }: MediaViewerProps) {
  const foto = index !== null ? fotos[index] : undefined;
  const label = foto && index !== null ? mediaLabel(foto, index) : '';
  return (
    <Dialog open={foto !== undefined} title={label} size="lg" onClose={() => onIndex(null)}>
      {foto && index !== null && (
        <>
          {isVideo(foto.mime) ? (
            <Video key={foto.id} id={foto.id} label={label} className={styles.large} />
          ) : (
            <Photo key={foto.id} id={foto.id} alt={label} className={styles.large} />
          )}
          <div className={styles.buttons}>
            {fotos.length > 1 && (
              <>
                <Button onClick={() => onIndex((index - 1 + fotos.length) % fotos.length)}>← Anterior</Button>
                <span className={styles.position}>
                  {index + 1} de {fotos.length}
                </span>
                <Button onClick={() => onIndex((index + 1) % fotos.length)}>Siguiente →</Button>
              </>
            )}
            <Button variant="primary" className={styles.close} onClick={() => onIndex(null)}>
              Cerrar
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
