import { isVideo, mediaProblem, type FotosResponse } from '@ger/shared';
import { useRef, useState } from 'react';
import { useCore } from '../core/CoreProvider.tsx';
import { MEDIA_ACCEPT } from '../core/photos.ts';
import { useApiQuery } from '../core/useApi.ts';
import { Button } from './Button.tsx';
import { MediaThumb, MediaViewer } from './Media.tsx';
import styles from './RecordPhotos.module.css';

interface RecordPhotosProps {
  /** Código del registro: F14, G3… */
  code: string;
  /** Se llama después de subir o borrar una foto o un video. */
  onChange?(): void;
}

/**
 * Las fotos y los videos de un registro de cualquier área: miniaturas, verlos
 * en grande (los videos se reproducen ahí), subir (uno o varios) y borrar de
 * a uno, con confirmación.
 */
export function RecordPhotos({ code, onChange }: RecordPhotosProps) {
  const { api } = useCore();
  const fotos = useApiQuery<FotosResponse>(`/registros/${code}/fotos`);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aBorrar, setABorrar] = useState<number | null>(null);
  const [abierta, setAbierta] = useState<number | null>(null);

  const list = fotos.data?.fotos ?? [];
  const fail = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason));

  async function subir(files: FileList | null) {
    if (!files || files.length === 0) return;
    // Si alguno no sirve, no se sube ninguno.
    const problema = [...files].map(mediaProblem).find((text) => text !== null);
    if (problema) {
      setError(problema);
      if (input.current) input.current.value = '';
      return;
    }
    const videos = [...files].some((file) => file.type.startsWith('video/'));
    setBusy(videos ? 'Subiendo… (un video tarda un poco)' : 'Subiendo…');
    setError(null);
    try {
      for (const file of files) await api.upload(`/registros/${code}/fotos`, file);
    } catch (reason) {
      fail(reason);
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
      fotos.reload();
      onChange?.();
    }
  }

  async function borrar(id: number) {
    setBusy('Un momento…');
    setError(null);
    try {
      await api.delete(`/fotos/${id}`);
      setABorrar(null);
      fotos.reload();
      onChange?.();
    } catch (reason) {
      fail(reason);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.photos}>
      <div className={styles.header}>
        <span className={styles.label}>Fotos y videos{list.length > 0 && ` (${list.length})`}</span>
        <Button size="sm" onClick={() => input.current?.click()} disabled={busy !== null}>
          {busy ?? 'Subir foto o video'}
        </Button>
        <input
          ref={input}
          type="file"
          accept={MEDIA_ACCEPT}
          multiple
          hidden
          onChange={(event) => void subir(event.target.files)}
          aria-label={`Subir fotos o videos a ${code}`}
        />
      </div>

      {(error ?? fotos.error) && (
        <p className={styles.error} role="alert">
          {error ?? fotos.error?.message}
        </p>
      )}

      {list.length === 0 ? (
        <p className={styles.muted}>{fotos.data ? 'Sin fotos ni videos.' : 'Cargando…'}</p>
      ) : (
        <ul className={styles.grid}>
          {list.map((foto, i) => (
            <li key={foto.id} className={styles.item}>
              <MediaThumb foto={foto} index={i} onOpen={() => setAbierta(i)} />
              {aBorrar === foto.id ? (
                <div className={styles.confirm}>
                  <span>¿Borrar?</span>
                  <Button size="sm" variant="danger" disabled={busy !== null} onClick={() => void borrar(foto.id)}>
                    Sí
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setABorrar(null)}>
                    No
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setABorrar(foto.id)} aria-label={`Borrar ${isVideo(foto.mime) ? 'el video' : 'la foto'} ${i + 1} de ${code}`}>
                  Borrar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <MediaViewer fotos={list} index={abierta} onIndex={setAbierta} />
    </div>
  );
}
