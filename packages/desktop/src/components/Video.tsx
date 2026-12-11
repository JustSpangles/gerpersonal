import { useEffect, useState } from 'react';
import { useCore } from '../core/CoreProvider.tsx';
import styles from './Photo.module.css';

interface VideoProps {
  /** Id del video (`GET /fotos/:id`: los videos van por el mismo camino que las fotos). */
  id: number;
  label: string;
  className?: string;
}

type State = { url: string } | { error: string } | null;

/**
 * Un video guardado en el núcleo, para verlo. Como las fotos, se pide con el
 * token (no va en la URL) y se reproduce desde memoria con una URL `blob:`.
 * Lo baja entero al mostrarse: por eso solo se usa al abrir un video, nunca
 * en las miniaturas.
 */
export function Video({ id, label, className }: VideoProps) {
  const { api } = useCore();
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    let current = true;
    let url: string | undefined;
    setState(null);
    api
      .getBlob(`/fotos/${id}`, { video: true })
      .then((blob) => {
        if (!current) return;
        url = URL.createObjectURL(blob);
        setState({ url });
      })
      .catch((reason: unknown) => {
        if (current) setState({ error: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [api, id]);

  const classes = [styles.photo, styles.video, className].filter(Boolean).join(' ');
  if (state && 'url' in state) return <video src={state.url} className={classes} controls autoPlay aria-label={label} />;
  return (
    <div className={`${classes} ${styles.placeholder}`} role="img" aria-label={label}>
      {state ? `⚠️ ${state.error}` : 'Cargando el video…'}
    </div>
  );
}
