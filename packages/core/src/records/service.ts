import { formatCode, mediaProblem, parseCode, type AreaDefinition, type FieldValues, type Foto } from '@ger/shared';
import { transaction, type Db } from '../db/database.ts';
import type { RecordsRegistry, RecordView } from './areaRecords.ts';
import { NotFoundError, ValidationError } from './errors.ts';
import type { MediaStore } from './media.ts';

/**
 * Servicio genérico de registros: lo que se puede hacer con cualquier código
 * sin saber de qué área es (buscar, editar, borrar, adjuntar fotos). Cada
 * operación va al servicio del área a través de su `records.ts`.
 */

export interface RecordsContext {
  db: Db;
  records: RecordsRegistry;
  media: MediaStore;
}

export interface FoundRecord {
  area: AreaDefinition;
  record: RecordView;
}

/** Foto o video de un registro. Tabla `attachments` (001_init.sql). */
export interface Attachment {
  id: number;
  recordCode: string;
  /** Relativa a `data/media/`. */
  filePath: string;
  mime: string;
  /** ISO 8601 (UTC) */
  createdAt: string;
}

/** Una foto o un video para guardar. */
export interface Photo {
  data: Uint8Array;
  /** `image/jpeg`, `image/png`, `image/webp` o `video/mp4`. */
  mime: string;
}

/** `f14` → `F14`, o `null` si no es un código. */
export function normalizeCode(code: string): string | null {
  const parsed = parseCode(code);
  return parsed ? formatCode(parsed.prefix, parsed.number) : null;
}

const notFound = (code: string) => new NotFoundError(`No existe el registro ${normalizeCode(code) ?? code.trim()}`);

function target(ctx: RecordsContext, code: string) {
  const found = ctx.records.forCode(code);
  if (!found) throw notFound(code);
  return found;
}

// --- Registros -----------------------------------------------------------------

/** El registro con ese código, de cualquier área, o `null` si no existe. */
export function findRecord(ctx: RecordsContext, code: string): FoundRecord | null {
  const found = ctx.records.forCode(code);
  const record = found?.records.find(ctx.db, code);
  return found && record ? { area: found.area, record } : null;
}

export function getRecord(ctx: RecordsContext, code: string): FoundRecord {
  const found = findRecord(ctx, code);
  if (!found) throw notFound(code);
  return found;
}

/** Lo que dejó un comando: el registro que creó o marcó, o lo que contesta (`tareas`). */
export type CommandOutcome = FoundRecord | { area: AreaDefinition; answer: string };

/** Hace un comando de un área (los valores los valida el servicio del área). */
export function runCommand(
  ctx: RecordsContext,
  areaId: string,
  commandId: string,
  values: FieldValues,
  now: Date = new Date(),
): CommandOutcome {
  const found = ctx.records.forArea(areaId);
  const run = found?.records.commands[commandId];
  if (!found || !run) throw new Error(`El área "${areaId}" no tiene el comando "${commandId}"`);
  const result = run(ctx.db, values, now);
  return 'answer' in result ? { area: found.area, answer: result.answer } : { area: found.area, record: result };
}

/** Crea un registro con un comando de un área (los valores los valida el servicio del área). */
export function createRecord(
  ctx: RecordsContext,
  areaId: string,
  commandId: string,
  values: FieldValues,
  now: Date = new Date(),
): FoundRecord {
  const outcome = runCommand(ctx, areaId, commandId, values, now);
  if (!('record' in outcome)) throw new Error(`El comando "${commandId}" de "${areaId}" no crea un registro`);
  return outcome;
}

/** Cambia uno o más campos de un registro de cualquier área. */
export function updateRecord(ctx: RecordsContext, code: string, patch: FieldValues, now: Date = new Date()): FoundRecord {
  const { area, records } = target(ctx, code);
  return { area, record: records.update(ctx.db, code, patch, now) };
}

/** Borra un registro de cualquier área junto con sus fotos. Su código no se reutiliza. */
export function deleteRecord(ctx: RecordsContext, code: string): FoundRecord & { attachments: Attachment[] } {
  const { area, records } = target(ctx, code);
  const { removed, attachments } = removeWithAttachments(ctx.db, ctx.media, () => records.delete(ctx.db, code));
  return { area, record: removed, attachments };
}

/**
 * Borra un registro con `remove` (el borrado del servicio del área) y,
 * en la misma transacción, sus adjuntos. Los archivos se borran después de
 * confirmar la transacción: si alguno no se puede borrar, el registro igual
 * queda borrado (a lo sumo sobra un archivo en `data/media/`).
 */
export function removeWithAttachments<T extends { code: string }>(
  db: Db,
  media: MediaStore,
  remove: () => T,
): { removed: T; attachments: Attachment[] } {
  const result = transaction(db, () => {
    const removed = remove();
    const attachments = listAttachments(db, removed.code);
    db.prepare('DELETE FROM attachments WHERE record_code = ?').run(removed.code);
    return { removed, attachments };
  });
  for (const attachment of result.attachments) {
    try {
      media.remove(attachment.filePath);
    } catch {
      // Ver el comentario de arriba: no vale la pena fallar por esto.
    }
  }
  return result;
}

// --- Fotos ---------------------------------------------------------------------

interface AttachmentRow {
  id: number;
  record_code: string;
  file_path: string;
  mime: string;
  created_at: string;
}

const toAttachment = (row: AttachmentRow): Attachment => ({
  id: row.id,
  recordCode: row.record_code,
  filePath: row.file_path,
  mime: row.mime,
  createdAt: row.created_at,
});

/** Lo que se quiso guardar no es una foto ni un video que se pueda guardar. */
export const notAPhoto = () => new ValidationError({ foto: 'tiene que ser una foto JPG, PNG o WebP, o un video MP4' });

/** Por qué no se puede guardar ese archivo (tipo o tamaño), o `null` si se puede. */
export function photoProblem(photo: Photo): string | null {
  return mediaProblem({ type: photo.mime, size: photo.data.byteLength });
}

/** Una foto para la PC: sin la ruta del archivo (se pide con su id). */
export const toFoto = (attachment: Attachment): Foto => ({
  id: attachment.id,
  recordCode: attachment.recordCode,
  mime: attachment.mime,
  createdAt: attachment.createdAt,
});

/** Una foto por su id. */
export function getAttachment(db: Db, id: number): Attachment {
  const row = db
    .prepare('SELECT id, record_code, file_path, mime, created_at FROM attachments WHERE id = ?')
    .get(id) as AttachmentRow | undefined;
  if (!row) throw new NotFoundError(`No existe la foto ${id}`);
  return toAttachment(row);
}

/**
 * Borra una foto (el registro queda) y la devuelve. El archivo se borra
 * después de la fila: si no se puede, a lo sumo sobra en `data/media/`.
 */
export function deleteAttachment(db: Db, media: MediaStore, id: number): Attachment {
  const attachment = getAttachment(db, id);
  db.prepare('DELETE FROM attachments WHERE id = ?').run(id);
  try {
    media.remove(attachment.filePath);
  } catch {
    // Ver arriba.
  }
  return attachment;
}

/** Fotos y videos de un registro, del más viejo al más nuevo. */
export function listAttachments(db: Db, code: string): Attachment[] {
  const normalized = normalizeCode(code);
  if (!normalized) return [];
  const rows = db
    .prepare('SELECT id, record_code, file_path, mime, created_at FROM attachments WHERE record_code = ? ORDER BY id')
    .all(normalized) as unknown as AttachmentRow[];
  return rows.map(toAttachment);
}

/**
 * Guarda una foto o un video en `data/media/` y lo liga al registro. Valida
 * el tipo y el tamaño (fotos hasta 15 MB, videos hasta 100 MB).
 */
export function attachPhoto(ctx: RecordsContext, code: string, photo: Photo, now: Date = new Date()): Attachment {
  const problem = photoProblem(photo);
  if (problem) throw new ValidationError({ foto: problem.charAt(0).toLowerCase() + problem.slice(1).replace(/.$/, '') });
  const { record } = getRecord(ctx, code);

  const file = ctx.media.save(record.code, photo.data, photo.mime, now);
  try {
    const row = ctx.db
      .prepare(
        `INSERT INTO attachments (record_code, file_path, mime, created_at) VALUES (?, ?, ?, ?)
         RETURNING id, record_code, file_path, mime, created_at`,
      )
      .get(record.code, file, photo.mime, now.toISOString()) as unknown as AttachmentRow;
    return toAttachment(row);
  } catch (error) {
    ctx.media.remove(file);
    throw error;
  }
}
