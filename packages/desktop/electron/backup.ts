import { createWriteStream } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { pipeline } from 'node:stream/promises';
import { todayISO, type BackupResponse } from '@ger/shared';
import { KEEP_BACKUPS, type BackupStatus, type DesktopConfig } from './bridge.ts';

/**
 * Respaldo diario del núcleo en la PC (CLAUDE.md §2). Lo hace el proceso
 * principal de Electron al abrir el programa, una vez por día:
 *
 *   backups/
 *     2026-12-04/app.db          copia de la base de ese día
 *     2026-12-04/respaldo.json   se escribe al final: si falta, ese día no terminó
 *     media/2026-11/F14_….jpg    las fotos, una sola vez para todos los días
 *
 * Las fotos van todas juntas porque nunca cambian (el nombre lleva el código
 * y la hora): así no se bajan ni se guardan 30 veces, y la carpeta sirve
 * igual si está en OneDrive. Una foto se borra recién cuando ya no la nombra
 * ningún respaldo guardado.
 *
 * Restaurar = el `app.db` de un día + la carpeta `media` → `data/` de un núcleo.
 * El núcleo nunca manda la sesión de WhatsApp ni su `config.json`.
 */

/** Lo que se anota al terminar cada respaldo, en `AAAA-MM-DD/respaldo.json`. */
export interface BackupManifest {
  fecha: string;
  /** ISO 8601 (UTC). */
  creado: string;
  /** Versión del núcleo. */
  version: string;
  /** Las fotos de `media/` que tenía el núcleo ese día. */
  fotos: string[];
  /** Cuántas hubo que bajar (las demás ya estaban). */
  fotosNuevas: number;
}

const MANIFEST = 'respaldo.json';
const MEDIA = 'media';
const PARTIAL = '.parcial';
const DAY_FOLDER = /^\d{4}-\d{2}-\d{2}$/;

const LIST_TIMEOUT_MS = 30_000;
/** La base y cada foto pueden tardar si viajan por Tailscale. */
const FILE_TIMEOUT_MS = 5 * 60_000;
/** Fotos que se bajan a la vez. */
const PARALLEL_DOWNLOADS = 4;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

// ── Qué conservar (sin tocar el disco) ───────────────────────────────────────

/**
 * Carpetas de días que sobran: los respaldos terminados más viejos que los
 * últimos `keep`, y los que no terminaron, salvo el de hoy (se está haciendo
 * o se va a reintentar).
 */
export function foldersToDelete(days: { name: string; complete: boolean }[], today: string, keep = KEEP_BACKUPS): string[] {
  const complete = days.filter((day) => day.complete).map((day) => day.name).sort();
  const old = complete.slice(0, Math.max(0, complete.length - keep));
  const unfinished = days.filter((day) => !day.complete && day.name !== today).map((day) => day.name);
  return [...old, ...unfinished].sort();
}

/**
 * Fotos de `media/` que ya no nombra ningún respaldo guardado, más las que
 * quedaron a medio bajar. Sin ningún respaldo guardado no borra nada.
 */
export function photosToPrune(files: string[], kept: string[][]): string[] {
  if (kept.length === 0) return [];
  const named = new Set(kept.flat());
  return files.filter((file) => file.endsWith(PARTIAL) || !named.has(file));
}

/**
 * Una ruta dentro de `media/` que mandó el núcleo, o null si no es segura:
 * partes con letras, números, `.`, `_` y `-`, separadas por `/`.
 */
function safeMediaPath(text: string): string[] | null {
  const parts = text.split('/');
  return parts.every((part) => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..') ? parts : null;
}

// ── Pedidos al núcleo ────────────────────────────────────────────────────────

class NotFound extends Error {}

async function request(fetchImpl: Fetch, config: DesktopConfig, path: string, timeoutMs: number): Promise<Response> {
  let response: Response;
  try {
    response = await fetchImpl(`${config.coreUrl}${path}`, {
      headers: { Authorization: `Bearer ${config.apiToken}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new Error(`No se pudo conectar con el núcleo en ${config.coreUrl}`);
  }
  if (response.status === 401) throw new Error('El token no coincide con el del núcleo');
  if (response.status === 404) throw new NotFound(path);
  if (!response.ok) throw new Error(`El núcleo respondió ${response.status}`);
  return response;
}

/**
 * Baja la respuesta a `<file>.parcial` y, si `check` la acepta, la pone en
 * su lugar. Así nunca queda un archivo cortado con el nombre bueno.
 */
async function download(response: Response, file: string, check: (partial: string) => Promise<boolean>, what: string): Promise<void> {
  if (!response.body) throw new Error(`El núcleo no mandó ${what}`);
  await mkdir(dirname(file), { recursive: true });
  const partial = file + PARTIAL;
  try {
    await pipeline(Readable.fromWeb(response.body as WebReadableStream<Uint8Array>), createWriteStream(partial));
  } catch {
    await rm(partial, { force: true });
    throw new Error(`Se cortó la conexión con el núcleo mientras bajaba ${what}`);
  }
  if (!(await check(partial))) {
    await rm(partial, { force: true });
    throw new Error(`La copia de ${what} que mandó el núcleo no es válida`);
  }
  await rename(partial, file);
}

/** ¿Empieza como un archivo de SQLite? */
async function isSqlite(file: string): Promise<boolean> {
  const handle = await open(file, 'r');
  try {
    const header = Buffer.alloc(16);
    await handle.read(header, 0, 16, 0);
    return header.toString('latin1') === 'SQLite format 3\0';
  } finally {
    await handle.close();
  }
}

async function sizeOf(file: string): Promise<number | null> {
  try {
    return (await stat(file)).size;
  } catch {
    return null;
  }
}

/** Corre `fn` con cada elemento, de a `limit` a la vez. Si uno falla, no empieza más y tira ese error. */
async function eachLimit<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const item = items[next++]!;
      try {
        await fn(item);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// ── El respaldo ──────────────────────────────────────────────────────────────

export interface BackupOptions {
  /** Carpeta de los respaldos. */
  dir: string;
  config: DesktopConfig;
  now?: Date;
  /** Hacerlo aunque ya esté el de hoy ("Hacer respaldo ahora"). */
  force?: boolean;
  fetch?: Fetch;
}

export type BackupResult = { hecho: false } | { hecho: true; manifest: BackupManifest };

/**
 * Hace el respaldo de hoy (fecha de Argentina) si todavía no está. Si algo
 * falla, tira un error con un mensaje para leer y el día queda sin terminar:
 * el próximo intento sigue desde ahí (las fotos que ya bajó no se vuelven a pedir).
 */
export async function runBackup({ dir, config, now = new Date(), force = false, fetch: fetchImpl = fetch }: BackupOptions): Promise<BackupResult> {
  const fecha = todayISO(now);
  const dayDir = join(dir, fecha);
  const manifestFile = join(dayDir, MANIFEST);
  if (!force && (await sizeOf(manifestFile)) !== null) return { hecho: false };

  await mkdir(dayDir, { recursive: true });
  // Si se rehace, deja de contar como terminado hasta que termine de nuevo.
  await rm(manifestFile, { force: true });

  // 1. La base, antes que la lista: así la lista tiene toda foto que nombra la base.
  const db = await request(fetchImpl, config, '/backup/app.db', FILE_TIMEOUT_MS);
  await download(db, join(dayDir, 'app.db'), isSqlite, 'la base');

  // 2. Qué fotos hay.
  const list = (await (await request(fetchImpl, config, '/backup', LIST_TIMEOUT_MS)).json()) as BackupResponse;

  // 3. Las fotos que faltan (o que cambiaron de tamaño).
  const fotos: string[] = [];
  let fotosNuevas = 0;
  const pending: { archivo: string; parts: string[]; bytes: number }[] = [];
  for (const { archivo, bytes } of list.fotos) {
    const parts = safeMediaPath(archivo);
    if (!parts) continue;
    fotos.push(archivo);
    if ((await sizeOf(join(dir, MEDIA, ...parts))) !== bytes) pending.push({ archivo, parts, bytes });
  }

  const vanished = new Set<string>();
  await eachLimit(pending, PARALLEL_DOWNLOADS, async ({ archivo, parts, bytes }) => {
    try {
      const response = await request(fetchImpl, config, `/backup/media/${parts.map(encodeURIComponent).join('/')}`, FILE_TIMEOUT_MS);
      await download(response, join(dir, MEDIA, ...parts), async (partial) => (await sizeOf(partial)) === bytes, `la foto ${archivo}`);
      fotosNuevas++;
    } catch (error) {
      // Se borró en el núcleo entre la lista y el pedido: ya no hay que guardarla.
      if (error instanceof NotFound) vanished.add(archivo);
      else throw error;
    }
  });

  // 4. Terminado: se anota.
  const manifest: BackupManifest = {
    fecha,
    creado: now.toISOString(),
    version: list.version,
    fotos: fotos.filter((archivo) => !vanished.has(archivo)),
    fotosNuevas,
  };
  await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

  // 5. Lo que sobra.
  await cleanUp(dir, fecha);
  return { hecho: true, manifest };
}

interface SavedBackups {
  /** Los terminados, del más viejo al más nuevo. */
  manifests: BackupManifest[];
  /** false si alguno no se pudo leer (entonces no se borran fotos, por las dudas). */
  readable: boolean;
}

/** Las carpetas de días que hay y cuáles terminaron. */
async function listDays(dir: string): Promise<{ name: string; complete: boolean }[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const days = entries.filter((entry) => entry.isDirectory() && DAY_FOLDER.test(entry.name));
  return Promise.all(days.map(async ({ name }) => ({ name, complete: (await sizeOf(join(dir, name, MANIFEST))) !== null })));
}

async function readSaved(dir: string): Promise<SavedBackups> {
  const complete = (await listDays(dir)).filter((day) => day.complete).map((day) => day.name).sort();
  let readable = true;
  const manifests: BackupManifest[] = [];
  for (const name of complete) {
    try {
      const manifest = JSON.parse(await readFile(join(dir, name, MANIFEST), 'utf8')) as BackupManifest;
      if (!Array.isArray(manifest.fotos)) throw new Error('sin fotos');
      manifests.push(manifest);
    } catch {
      readable = false;
    }
  }
  return { manifests, readable };
}

/** El último respaldo terminado y cuántos hay (lee un solo respaldo.json: Ajustes lo pide seguido). */
async function readLatest(dir: string): Promise<Pick<BackupStatus, 'ultimo' | 'copias'>> {
  const complete = (await listDays(dir)).filter((day) => day.complete).map((day) => day.name).sort();
  for (const name of complete.toReversed()) {
    try {
      const manifest = JSON.parse(await readFile(join(dir, name, MANIFEST), 'utf8')) as BackupManifest;
      return { ultimo: { fecha: manifest.fecha, creado: manifest.creado, fotos: manifest.fotos.length }, copias: complete.length };
    } catch {
      // Ilegible: se mira el anterior.
    }
  }
  return { ultimo: null, copias: complete.length };
}

/** Archivos dentro de `media/`, con `/`. */
async function listMedia(root: string): Promise<string[]> {
  const files: string[] = [];
  const walk = async (relative: string) => {
    let entries;
    try {
      entries = await readdir(join(root, relative), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const file = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) files.push(file);
    }
  };
  await walk('');
  return files;
}

/**
 * Borra los respaldos que sobran y las fotos que ya nadie nombra. Si algo no
 * se puede borrar (OneDrive lo tiene ocupado, por ejemplo), queda para la próxima.
 */
async function cleanUp(dir: string, today: string): Promise<void> {
  for (const name of foldersToDelete(await listDays(dir), today)) {
    await rm(join(dir, name), { recursive: true, force: true }).catch(() => {});
  }

  const saved = await readSaved(dir);
  if (!saved.readable) return;
  const mediaDir = join(dir, MEDIA);
  const prune = photosToPrune(await listMedia(mediaDir), saved.manifests.map((manifest) => manifest.fotos));
  for (const file of prune) await rm(join(mediaDir, ...file.split('/')), { force: true }).catch(() => {});
  // Las carpetas de meses que quedaron vacías.
  for (const folder of new Set(prune.map((file) => file.split('/').slice(0, -1).join('/')).filter(Boolean))) {
    await rmdir(join(mediaDir, ...folder.split('/'))).catch(() => {});
  }
}

// ── Cuándo hacerlo y cómo va (para el proceso principal y Ajustes) ───────────

export interface BackupSchedulerOptions {
  dir: string;
  /** La configuración del programa (URL del núcleo y token), leída cada vez. */
  getConfig(): Promise<DesktopConfig>;
  fetch?: Fetch;
  now?: () => Date;
  /** Para avisar por consola qué pasó. */
  log?: (message: string) => void;
}

export interface BackupScheduler {
  /** Hace el de hoy si falta. Si ya se está haciendo, espera ese. */
  ensure(): Promise<BackupStatus>;
  /** Lo hace ahora aunque ya esté el de hoy. Si ya se está haciendo, espera ese. */
  runNow(): Promise<BackupStatus>;
  status(): Promise<BackupStatus>;
}

export function createBackupScheduler({ dir, getConfig, fetch: fetchImpl, now = () => new Date(), log }: BackupSchedulerOptions): BackupScheduler {
  let running: Promise<void> | null = null;
  let lastError: string | undefined;

  function attempt(force: boolean): Promise<void> {
    running ??= (async () => {
      const config = await getConfig();
      if (!config.apiToken) return;
      try {
        const result = await runBackup({ dir, config, now: now(), force, ...(fetchImpl && { fetch: fetchImpl }) });
        lastError = undefined;
        if (result.hecho) {
          const { fecha, fotos, fotosNuevas } = result.manifest;
          log?.(`Respaldo ${fecha} listo en ${dir}: ${fotos.length} fotos (${fotosNuevas} nuevas).`);
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        log?.(`No se pudo hacer el respaldo: ${lastError}`);
      }
    })().finally(() => {
      running = null;
    });
    return running;
  }

  async function status(): Promise<BackupStatus> {
    const [config, { ultimo, copias }] = await Promise.all([getConfig(), readLatest(dir)]);

    let estado: BackupStatus['estado'];
    if (running) estado = 'haciendo';
    else if (lastError) estado = 'error';
    else if (ultimo?.fecha === todayISO(now())) estado = 'listo';
    else if (!config.apiToken) estado = 'sin-configurar';
    else estado = 'pendiente';

    return { dir, ultimo, copias, estado, ...(estado === 'error' && { error: lastError }) };
  }

  return {
    async ensure() {
      await attempt(false);
      return status();
    },
    async runNow() {
      await attempt(true);
      return status();
    },
    status,
  };
}
