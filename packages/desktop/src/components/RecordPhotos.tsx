import type { Foto, FotosResponse } from '@ger/shared';
import { useRef, useState } from 'react';
import { useCore } from '../core/CoreProvider.tsx';
import { photoProblem } from '../core/photos.ts';
import { useApiQuery } from '../core/useApi.ts';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { Photo } from './Photo.tsx';
import styles from './RecordPhotos.module.css';

interface RecordPhotosProps {
  /** Código del registro: F14, G3… */
  code: string;
  /** Se llama después de subir o borrar una foto. */
  onChange?(): void;
}

/** Tipos que guarda el núcleo (JPG, PNG o WebP). */
const ACCEPT = 'image/jpeg,image/png,image/webp';

/**
 * Las fotos de un registro de cualquier área: miniaturas, verla en grande,
 * subir (una o varias) y borrar de a una, con confirmación.
 */
export function RecordPhotos({ code, onChange }: RecordPhotosProps) {
  const { api } = useCore();
  const fotos = useApiQuery<FotosResponse>(`/registros/${code}/fotos`);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aBorrar, setABorrar] = useState<number | null>(null);
  const [grande, setGrande] = useState<Foto | null>(null);

  const list = fotos.data?.fotos ?? [];
  const fail = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason));

  async function subir(files: FileList | null) {
    if (!files || files.length === 0) return;
    // Si alguna no sirve, no se sube ninguna.
    const problema = [...files].map(photoProblem).find((text) => text !== null);
    if (problema) {
      setError(problema);
      if (input.current) input.current.value = '';
      return;
    }
    setBusy(true);
    setError(null);
    try {
      for (const file of files) await api.upload(`/registros/${code}/fotos`, file);
    } catch (reason) {
      fail(reason);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
      fotos.reload();
      onChange?.();
    }
  }

  async function borrar(id: number) {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/fotos/${id}`);
      setABorrar(null);
      fotos.reload();
      onChange?.();
    } catch (reason) {
      fail(reason);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.photos}>
      <div className={styles.header}>
        <span className={styles.label}>Fotos{list.length > 0 && ` (${list.length})`}</span>
        <Button size="sm" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? 'Un momento…' : 'Subir foto'}
        </Button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(event) => void subir(event.target.files)}
          aria-label={`Subir fotos a ${code}`}
        />
      </div>

      {(error ?? fotos.error) && (
        <p className={styles.error} role="alert">
          {error ?? fotos.error?.message}
        </p>
      )}

      {list.length === 0 ? (
        <p className={styles.muted}>{fotos.data ? 'Sin fotos.' : 'Cargando…'}</p>
      ) : (
        <ul className={styles.grid}>
          {list.map((foto, i) => (
            <li key={foto.id} className={styles.item}>
              <button type="button" className={styles.thumb} onClick={() => setGrande(foto)} aria-label={`Ver la foto ${i + 1} de ${code}`}>
                <Photo id={foto.id} alt={`Foto ${i + 1} de ${code}`} />
              </button>
              {aBorrar === foto.id ? (
                <div className={styles.confirm}>
                  <span>¿Borrar?</span>
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => void borrar(foto.id)}>
                    Sí
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setABorrar(null)}>
                    No
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setABorrar(foto.id)} aria-label={`Borrar la foto ${i + 1} de ${code}`}>
                  Borrar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={grande !== null} title={`Foto de ${code}`} size="lg" onClose={() => setGrande(null)}>
        {grande && <Photo id={grande.id} alt={`Foto de ${code}`} className={styles.large} />}
        <div className={styles.buttons}>
          <Button onClick={() => setGrande(null)}>Cerrar</Button>
        </div>
      </Dialog>
    </div>
  );
}
