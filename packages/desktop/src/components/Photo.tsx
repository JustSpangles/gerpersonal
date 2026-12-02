import { useEffect, useRef, useState } from 'react';
import { useCore } from '../core/CoreProvider.tsx';
import styles from './Photo.module.css';

interface PhotoProps {
  /** Id de la foto (`GET /fotos/:id`). */
  id: number;
  alt: string;
  className?: string;
}

type State = { url: string } | { error: string } | null;

/**
 * Una foto guardada en el núcleo. Se pide con el token (un `<img src>` no
 * puede mandarlo, y el token no va en la URL) y se muestra desde memoria
 * con una URL `blob:`, que se libera al cambiar de foto o al salir.
 * Recién la pide cuando está por verse (en una galería larga no baja todas).
 */
export function Photo({ id, alt, className }: PhotoProps) {
  const { api } = useCore();
  const [state, setState] = useState<State>(null);
  const placeholder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const element = placeholder.current;
    if (visible || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setVisible(true);
        observer.disconnect();
      },
      { rootMargin: '300px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let current = true;
    let url: string | undefined;
    setState(null);
    api
      .getBlob(`/fotos/${id}`)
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
  }, [api, id, visible]);

  const classes = [styles.photo, className].filter(Boolean).join(' ');
  if (state && 'url' in state) return <img src={state.url} alt={alt} className={classes} />;
  return (
    <div ref={placeholder} className={`${classes} ${styles.placeholder}`} role="img" aria-label={alt}>
      {state ? `⚠️ ${state.error}` : 'Cargando…'}
    </div>
  );
}
