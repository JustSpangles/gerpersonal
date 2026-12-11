import type { ApiErrorBody, AreasResponse, HealthResponse } from '@ger/shared';
import type { DesktopConfig } from '../../electron/bridge.ts';

/** Cliente de la API del núcleo. El programa de PC no tiene base propia. */

export class ApiError extends Error {
  override name = 'ApiError';
  /** Código HTTP, o 0 si no hubo respuesta (núcleo apagado, sin red…). */
  readonly status: number;
  /** Errores por campo cuando los datos no son válidos (400). */
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export interface ApiClient {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  put<T>(path: string, body: unknown): Promise<T>;
  delete(path: string): Promise<void>;
  /** Un archivo (una foto o un video). El token va en el encabezado, nunca en la URL. `video`: espera más. */
  getBlob(path: string, options?: { video?: boolean }): Promise<Blob>;
  /** Sube un archivo tal cual, con su tipo (`image/jpeg`, `video/mp4`…), y devuelve el JSON de la respuesta. */
  upload<T>(path: string, data: Blob): Promise<T>;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8000;
/** Las fotos pueden pesar varios MB y viajar por Tailscale. */
const FILE_TIMEOUT_MS = 60_000;
/** Un video puede pesar hasta 100 MB: por Tailscale, unos minutos. */
const VIDEO_TIMEOUT_MS = 15 * 60_000;

interface SendOptions {
  body?: BodyInit;
  contentType?: string;
  timeoutMs?: number;
}

export function createApiClient(config: DesktopConfig, fetchImpl: Fetch = fetch): ApiClient {
  async function send(method: string, path: string, { body, contentType, timeoutMs = TIMEOUT_MS }: SendOptions = {}): Promise<Response> {
    const headers: Record<string, string> = { Authorization: `Bearer ${config.apiToken}` };
    // Sin cuerpo no se manda Content-Type: el núcleo rechaza un JSON vacío.
    if (contentType !== undefined) headers['Content-Type'] = contentType;

    let response: Response;
    try {
      response = await fetchImpl(`${config.coreUrl}${path}`, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new ApiError(0, `No se pudo conectar con el núcleo en ${config.coreUrl}`);
    }
    if (!response.ok) {
      const error = (await response.json().catch(() => null)) as Partial<ApiErrorBody> | null;
      throw new ApiError(response.status, error?.error ?? `El núcleo respondió ${response.status}`, error?.campos);
    }
    return response;
  }

  async function json<T>(response: Response): Promise<T> {
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  // Sin cuerpo no va Content-Type: el núcleo rechaza un JSON vacío.
  const sendJson = async <T>(method: string, path: string, body: unknown) =>
    json<T>(await send(method, path, body === undefined ? {} : { body: JSON.stringify(body), contentType: 'application/json' }));

  return {
    get: async (path) => json(await send('GET', path)),
    post: (path, body) => sendJson('POST', path, body),
    patch: (path, body) => sendJson('PATCH', path, body),
    put: (path, body) => sendJson('PUT', path, body),
    delete: async (path) => json(await send('DELETE', path)),
    getBlob: async (path, options = {}) => (await send('GET', path, { timeoutMs: options.video ? VIDEO_TIMEOUT_MS : FILE_TIMEOUT_MS })).blob(),
    upload: async (path, data) => {
      const timeoutMs = data.type.startsWith('video/') ? VIDEO_TIMEOUT_MS : FILE_TIMEOUT_MS;
      return json(await send('POST', path, { body: data, contentType: data.type || 'application/octet-stream', timeoutMs }));
    },
  };
}

export type ConnectionStatus =
  | { state: 'checking' }
  | { state: 'ok'; version: string }
  | { state: 'unauthorized' }
  | { state: 'offline'; message: string };

/** Prueba la conexión: primero que el núcleo responda, después que el token sirva. */
export async function checkConnection(config: DesktopConfig, fetchImpl: Fetch = fetch): Promise<ConnectionStatus> {
  const api = createApiClient(config, fetchImpl);
  try {
    const health = await api.get<HealthResponse>('/health');
    await api.get<AreasResponse>('/areas');
    return { state: 'ok', version: health.version };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return { state: 'unauthorized' };
    return { state: 'offline', message: error instanceof Error ? error.message : String(error) };
  }
}
