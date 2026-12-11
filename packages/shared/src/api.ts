import type { AreaDefinition } from './area.ts';

/** Contratos de la API HTTP del núcleo, compartidos con el programa de PC. */

export interface HealthResponse {
  ok: true;
  name: string;
  version: string;
  /** Hora del núcleo, ISO 8601 (UTC). */
  time: string;
}

export interface AreasResponse {
  areas: AreaDefinition[];
}

export interface AreaResponse {
  area: AreaDefinition;
}

/**
 * Foto (o video) de un registro, tal como la ve la PC (el archivo se pide a
 * `GET /fotos/:id`). Los videos van por el mismo camino que las fotos: el
 * nombre quedó de cuando solo había fotos.
 */
export interface Foto {
  id: number;
  /** Código del registro: F14, G3… */
  recordCode: string;
  /** `image/jpeg`, `image/png`, `image/webp` o `video/mp4` (ver `isVideo`). */
  mime: string;
  /** ISO 8601 (UTC) */
  createdAt: string;
}

/** `GET /registros/:code/fotos` */
export interface FotosResponse {
  fotos: Foto[];
}

/** `POST /registros/:code/fotos` */
export interface FotoResponse {
  foto: Foto;
}

/** Lo más que puede pesar una foto que se sube desde la PC. */
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

/** Tipos de foto que guarda el núcleo → extensión del archivo. */
export const PHOTO_EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Lo más que puede pesar un video (de la PC o de WhatsApp). */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

/** Tipos de video que guarda el núcleo → extensión. MP4: lo que graban los celulares y manda WhatsApp. */
export const VIDEO_EXTENSIONS: Readonly<Record<string, string>> = {
  'video/mp4': 'mp4',
};

/** Todo lo que se puede adjuntar a un registro (fotos y videos) → extensión del archivo. */
export const MEDIA_EXTENSIONS: Readonly<Record<string, string>> = { ...PHOTO_EXTENSIONS, ...VIDEO_EXTENSIONS };

/** Un adjunto de ese tipo es un video (si no, es una foto). */
export const isVideo = (mime: string): boolean => Object.hasOwn(VIDEO_EXTENSIONS, mime);

const MB = 1024 * 1024;

/**
 * Qué tiene de malo un archivo para adjuntarlo a un registro, o `null` si
 * sirve: fotos JPG, PNG o WebP de hasta 15 MB y videos MP4 de hasta 100 MB.
 * Lo usan el núcleo (al guardar, venga de la PC o del bot) y la PC (antes de mandarlo).
 */
export function mediaProblem(file: { type: string; size: number }): string | null {
  if (isVideo(file.type)) return file.size > MAX_VIDEO_BYTES ? `El video pasa de ${MAX_VIDEO_BYTES / MB} MB.` : null;
  if (!Object.hasOwn(PHOTO_EXTENSIONS, file.type)) return 'Tiene que ser una foto JPG, PNG o WebP, o un video MP4.';
  return file.size > MAX_PHOTO_BYTES ? `La foto pasa de ${MAX_PHOTO_BYTES / MB} MB.` : null;
}

/**
 * `GET /backup`: lo que hay para respaldar.
 *
 * La copia de la base se pide a `GET /backup/app.db` **antes** que esta
 * lista: así cada foto que nombra la base ya está en la lista. Cada foto se
 * pide a `GET /backup/media/<archivo>`. Nunca incluye la sesión de WhatsApp
 * (`data/whatsapp/`) ni `config.json`.
 */
export interface BackupResponse {
  /** Versión del núcleo. */
  version: string;
  /** Todos los archivos de `data/media/`. */
  fotos: BackupFile[];
}

export interface BackupFile {
  /** Ruta dentro de `data/media/`, siempre con `/`: `2026-11/F14_2026-11-19_13-30.jpg`. */
  archivo: string;
  bytes: number;
}

export interface ApiErrorBody {
  error: string;
  /** Errores por campo cuando los datos no son válidos: `{ monto: 'falta' }`. */
  campos?: Record<string, string>;
}
