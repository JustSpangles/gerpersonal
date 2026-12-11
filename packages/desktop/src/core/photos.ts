import { MAX_PHOTO_BYTES, PHOTO_EXTENSIONS, VIDEO_EXTENSIONS } from '@ger/shared';

/**
 * Qué tiene de malo un archivo para subirlo como foto, o `null` si sirve.
 * Se chequea antes de mandarlo (y antes de crear un registro para él), con
 * las mismas reglas que el núcleo: JPG, PNG o WebP de hasta 15 MB. Para fotos
 * o videos (lo que aceptan los registros en general), `mediaProblem` de shared.
 */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!Object.hasOwn(PHOTO_EXTENSIONS, file.type)) return 'Tiene que ser una foto JPG, PNG o WebP.';
  if (file.size > MAX_PHOTO_BYTES) return `La foto pasa de ${MAX_PHOTO_BYTES / 1024 / 1024} MB.`;
  return null;
}

/** Lo que muestra el selector de archivos para un registro: fotos y videos MP4. */
export const MEDIA_ACCEPT = [...Object.keys(PHOTO_EXTENSIONS), ...Object.keys(VIDEO_EXTENSIONS)].join(',');
