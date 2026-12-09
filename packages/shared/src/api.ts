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

/** Foto de un registro, tal como la ve la PC (el archivo se pide a `GET /fotos/:id`). */
export interface Foto {
  id: number;
  /** Código del registro: F14, G3… */
  recordCode: string;
  /** `image/jpeg`, `image/png` o `image/webp`. */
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
