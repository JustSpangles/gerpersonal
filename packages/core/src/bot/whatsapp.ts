import { readFile, rm } from 'node:fs/promises';
import { inspect } from 'node:util';
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestWaWebVersion,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  type AnyMessageContent,
  type AuthenticationState,
  type ConnectionState,
  type proto,
  type SignalDataSet,
  type SignalKeyStore,
  type SocketConfig,
  type WAMessage,
  type WASocket,
} from 'baileys';
import qrcode from 'qrcode-terminal';
import { normalizePhone } from './phone.ts';
import type { BotTransport } from './transport.ts';
import type { OutgoingMessage } from './types.ts';
import { toIncomingMessage, type WhatsAppContext, type WhatsAppIncoming } from './whatsappMessage.ts';

/**
 * Transporte de WhatsApp con Baileys: vincula el número del bot (QR o
 * código), guarda la sesión en `data/whatsapp/`, reconecta si se corta, y
 * traduce los mensajes (`whatsappMessage.ts`) y las respuestas.
 *
 * Si WhatsApp no está vinculado o se cae, el resto del núcleo sigue igual:
 * `start` no espera a que conecte y los errores solo se avisan por consola.
 */

/** Lo que usa el transporte de un socket de Baileys (así los tests usan uno de mentira). */
export type WhatsAppSocket = Pick<
  WASocket,
  'ev' | 'user' | 'sendMessage' | 'end' | 'requestPairingCode' | 'signalRepository' | 'updateMediaMessage'
>;

type Logger = SocketConfig['logger'];

export interface OpenSocketConfig {
  auth: AuthenticationState;
  logger: Logger;
  getMessage: SocketConfig['getMessage'];
}

export interface WhatsAppTransportOptions {
  /** Carpeta de la sesión de WhatsApp (`data/whatsapp`, fuera de git). */
  authDir: string;
  /** Número del bot (el del chip): si está, se vincula con un código en vez del QR. */
  pairingNumber?: string;
  /** La lista blanca del bot: solo para avisar si por error tiene el número del bot. */
  allowedNumbers?: readonly string[];
  /** Dónde escribir los avisos. Por defecto, la consola. */
  log?: (line: string) => void;
  /** Abre el socket. Por defecto, Baileys de verdad (los tests pasan uno de mentira). */
  openSocket?: (config: OpenSocketConfig) => Promise<WhatsAppSocket>;
  /** Cuánto esperar antes de cada reintento (para los tests). */
  reconnectDelay?: (attempt: number) => number;
}

export type DisconnectAction = 'reconnect-now' | 'reconnect' | 'logged-out' | 'replaced' | 'forbidden' | 'link-expired';

/**
 * Qué hacer cuando se corta la conexión. `linked`: el número ya está
 * vinculado; `linking`: se mostró un QR o un código en esta conexión.
 */
export function afterDisconnect(state: { statusCode: number | undefined; linked: boolean; linking: boolean }): DisconnectAction {
  switch (state.statusCode) {
    case DisconnectReason.restartRequired:
      return 'reconnect-now';
    case DisconnectReason.loggedOut:
      return 'logged-out';
    case DisconnectReason.connectionReplaced:
      return 'replaced';
    case DisconnectReason.forbidden:
      return 'forbidden';
  }
  // Sin vincular, mostrar QRs para siempre llenaría la consola (en el celular, nadie los mira).
  if (!state.linked && state.linking) return 'link-expired';
  return 'reconnect';
}

/** 2 s, 4 s, 8 s… hasta 5 minutos. */
export function reconnectDelay(attempt: number): number {
  return Math.min(300_000, 2_000 * 2 ** attempt);
}

/** Una respuesta del bot en el formato de Baileys. */
export async function outgoingContent(reply: OutgoingMessage): Promise<AnyMessageContent> {
  if (reply.type === 'text') return { text: reply.text };
  const caption = reply.caption ? { caption: reply.caption } : {};
  // Un video puede pesar mucho: Baileys lo lee del archivo de a partes.
  if (reply.type === 'video') return { video: { url: reply.path }, mimetype: reply.mime, ...caption };
  return { image: await readFile(reply.path), mimetype: reply.mime, ...caption };
}

export function createWhatsAppTransport(options: WhatsAppTransportOptions): BotTransport<WhatsAppIncoming> {
  const log = options.log ?? ((line: string) => console.log(`WhatsApp: ${line}`));
  const openSocket = options.openSocket ?? openBaileysSocket;
  const delayFor = options.reconnectDelay ?? reconnectDelay;
  const logger = createLogger(process.env.GER_WHATSAPP_LOG);

  /** Lo que mandó el bot: para reconocer las citas y para reenviarlo si WhatsApp lo pide. */
  const sent = new RecentMap<string, proto.IMessage | undefined>(500);
  /** Mensajes ya pasados al bot (WhatsApp a veces manda uno dos veces). */
  const seen = new RecentMap<string, true>(1_000);
  /** Último chat de cada número (con número o con LID): ahí van los avisos. */
  const chats = new Map<string, string>();

  let socket: WhatsAppSocket | undefined;
  let stopped = false;
  let attempt = 0;
  let timer: NodeJS.Timeout | undefined;
  let incoming = Promise.resolve();
  let deliver: (message: WhatsAppIncoming) => Promise<void> = async () => {};

  const fail = (error: unknown) => log(`error: ${error instanceof Error ? error.message : String(error)}`);

  function schedule(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      connect().catch((error: unknown) => {
        fail(error);
        if (!stopped) schedule(delayFor(attempt++));
      });
    }, ms);
  }

  async function connect(): Promise<void> {
    if (stopped) return;
    const { state, saveCreds } = await loadSession(options.authDir);
    const s = await openSocket({
      auth: state,
      logger,
      getMessage: async (key) => (key.id ? sent.get(key.id) : undefined),
    });
    if (stopped) return void (await s.end(undefined));
    socket = s;

    let linking = false;
    let pairingRequested = false;

    s.ev.on('creds.update', () => void saveCreds().catch(fail));

    s.ev.on('messages.upsert', ({ messages }) => {
      // En orden: importa para `borrar` → `sí`.
      for (const message of messages) incoming = incoming.then(() => receive(s, message)).catch(fail);
    });

    s.ev.on('connection.update', (update) => void onUpdate(update).catch(fail));

    async function onUpdate({ connection, lastDisconnect, qr }: Partial<ConnectionState>) {
      if (qr) {
        linking = true;
        if (!options.pairingNumber) log(qrText(qr));
        else if (!pairingRequested) {
          pairingRequested = true;
          log(pairingText(await s.requestPairingCode(options.pairingNumber)));
        }
      }

      if (connection === 'open') {
        attempt = 0;
        const me = normalizePhone(s.user?.id ?? '');
        log(`conectado como +${me}. El bot ya contesta.`);
        if (options.allowedNumbers?.some((number) => normalizePhone(number) === me)) {
          log('ojo: el número del bot está en "bot.allowedNumbers" de config.json. Ahí va tu número (el que le escribe al bot), no el del chip.');
        }
      }

      if (connection === 'close') {
        if (socket !== s || stopped) return;
        socket = undefined;
        const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        await onClose(afterDisconnect({ statusCode, linked: Boolean(state.creds.account), linking }), statusCode);
      }
    }
  }

  async function onClose(action: DisconnectAction, statusCode: number | undefined) {
    switch (action) {
      case 'reconnect-now':
        return schedule(0);
      case 'reconnect': {
        const ms = delayFor(attempt++);
        log(`se cortó la conexión (código ${statusCode ?? '?'}). Reintento en ${Math.round(ms / 1000)} s.`);
        return schedule(ms);
      }
      case 'logged-out':
        await rm(options.authDir, { recursive: true, force: true });
        return log('se cerró la sesión (se desvinculó desde el celular del bot) y la borré. Para vincularlo de nuevo, reiniciá el núcleo.');
      case 'replaced':
        return log('otra copia del núcleo se conectó con esta misma sesión. Esta deja de usar WhatsApp: reiniciala cuando la otra esté apagada.');
      case 'forbidden':
        return log('WhatsApp rechazó la conexión (403); puede ser un bloqueo del número. No reintento.');
      case 'link-expired':
        return log('no se vinculó (se venció el QR o el código, o se cortó). Para intentar de nuevo, reiniciá el núcleo.');
    }
  }

  async function receive(s: WhatsAppSocket, message: WAMessage) {
    const id = message.key.id;
    // Con GER_WHATSAPP_LOG=info: de qué chat viene (con número o LID) y el número que trae al lado.
    logger.info({ id, chat: message.key.remoteJid, alt: message.key.remoteJidAlt, fromMe: message.key.fromMe }, 'mensaje');
    if (id) {
      if (seen.has(id)) return;
      seen.set(id, true);
    }
    const converted = await toIncomingMessage(message, contextFor(s));
    if ('message' in converted) {
      chats.set(normalizePhone(converted.message.from), converted.message.chat);
      return void deliver(converted.message);
    }
    if (converted.warn) log(`ignoré un mensaje: ${converted.ignored}.`);
    else logger.debug({ id }, `ignorado: ${converted.ignored}`);
  }

  function contextFor(s: WhatsAppSocket): WhatsAppContext {
    return {
      me: s.user,
      sentByBot: (id) => sent.has(id),
      phoneForLid: (lid) => s.signalRepository.lidMapping.getPNForLID(lid),
      downloadMedia: (message) => downloadMediaMessage(message, 'buffer', {}, { logger, reuploadRequest: s.updateMediaMessage }),
    };
  }

  return {
    async start(onMessage) {
      deliver = onMessage;
      stopped = false;
      log('conectando…');
      schedule(0);
    },

    async send(to, reply) {
      if (!socket) throw new Error('WhatsApp no está conectado: no pude mandar la respuesta.');
      const result = await socket.sendMessage(to.chat, await outgoingContent(reply));
      if (result?.key.id) sent.set(result.key.id, result.message ?? undefined);
    },

    async notify(number, reply) {
      if (!socket) throw new Error('WhatsApp no está conectado: no pude mandar el aviso.');
      const phone = normalizePhone(number);
      // Al chat donde escribió Ger (puede ser con su LID); si todavía no escribió, a su número.
      const result = await socket.sendMessage(chats.get(phone) ?? `${phone}@s.whatsapp.net`, await outgoingContent(reply));
      if (result?.key.id) sent.set(result.key.id, result.message ?? undefined);
    },

    async stop() {
      stopped = true;
      clearTimeout(timer);
      const s = socket;
      socket = undefined;
      await s?.end(undefined);
    },
  };
}

/**
 * La sesión guardada. Si quedó un intento de vinculación a medias (un código
 * que no se usó), se empieza de cero: con eso WhatsApp no la acepta.
 */
async function loadSession(dir: string) {
  const session = await useMultiFileAuthState(dir);
  if (session.state.creds.account || !session.state.creds.me) return session;
  await rm(dir, { recursive: true, force: true });
  return useMultiFileAuthState(dir);
}

/**
 * La sesión de Baileys guarda un archivo por clave y los lee y escribe todos a
 * la vez. Al vincular un número con uso, WhatsApp manda la lista de contactos
 * (número → LID): miles juntas, y se pasa del máximo de archivos abiertos
 * (EMFILE). Esto las pasa de a tandas.
 */
export function limitKeyStore(store: SignalKeyStore, max = 100): SignalKeyStore {
  return {
    async get(type, ids) {
      const result: Awaited<ReturnType<typeof store.get<typeof type>>> = {};
      for (let i = 0; i < ids.length; i += max) Object.assign(result, await store.get(type, ids.slice(i, i + max)));
      return result;
    },
    async set(data) {
      let batch: Record<string, Record<string, unknown>> = {};
      let size = 0;
      for (const [type, values] of Object.entries(data)) {
        for (const [id, value] of Object.entries(values ?? {})) {
          (batch[type] ??= {})[id] = value;
          if (++size < max) continue;
          await store.set(batch as SignalDataSet);
          batch = {};
          size = 0;
        }
      }
      if (size > 0) await store.set(batch as SignalDataSet);
    },
    ...(store.clear ? { clear: () => store.clear!() } : {}),
  };
}

async function openBaileysSocket({ auth, logger, getMessage }: OpenSocketConfig): Promise<WhatsAppSocket> {
  // La versión de WhatsApp Web del momento (si falla, Baileys usa la suya).
  const { version } = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) });
  return makeWASocket({
    version,
    auth: { creds: auth.creds, keys: makeCacheableSignalKeyStore(limitKeyStore(auth.keys), logger) },
    logger,
    getMessage,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    // Grupos, estados, difusiones y canales: ni se descifran.
    shouldIgnoreJid: (jid) => Boolean(isJidGroup(jid) || isJidBroadcast(jid) || isJidNewsletter(jid)),
  });
}

function qrText(qr: string): string {
  let drawing = '';
  qrcode.generate(qr, { small: true }, (output) => (drawing = output));
  return [
    'falta vincular el número del bot. En el celular del bot: WhatsApp → Dispositivos vinculados →',
    'Vincular un dispositivo, y escaneá este QR (cambia cada 20 segundos):',
    drawing,
  ].join('\n');
}

function pairingText(code: string): string {
  return [
    `código para vincular el número del bot: ${code.slice(0, 4)}-${code.slice(4)}`,
    'En el celular del bot: WhatsApp → Dispositivos vinculados → Vincular un dispositivo →',
    '«Vincular con el número de teléfono», y escribí el código.',
  ].join('\n');
}

const LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'silent'];

/**
 * Lo que escribe Baileys. Por defecto, solo los errores; para ver más:
 * variable de entorno `GER_WHATSAPP_LOG=debug` (o `trace`, `info`, `warn`, `silent`).
 */
function createLogger(level = 'error'): Logger {
  const min = LEVELS.includes(level) ? LEVELS.indexOf(level) : LEVELS.indexOf('error');
  const at =
    (n: number, print: (...args: unknown[]) => void) =>
    (obj: unknown, msg?: string): void => {
      if (n < min) return;
      const detail = typeof obj === 'string' ? obj : inspect(obj, { depth: n <= 1 ? 4 : 1, breakLength: Infinity });
      print('WhatsApp (Baileys):', ...(msg ? [msg] : []), detail);
    };
  const logger: Logger = {
    level,
    child: () => logger,
    trace: at(0, console.debug),
    debug: at(1, console.debug),
    info: at(2, console.info),
    warn: at(3, console.warn),
    error: at(4, console.error),
  };
  return logger;
}

/** Un Map que guarda solo los últimos `max` (los más viejos se van). */
class RecentMap<K, V> extends Map<K, V> {
  readonly max: number;

  constructor(max: number) {
    super();
    this.max = max;
  }

  override set(key: K, value: V): this {
    this.delete(key);
    super.set(key, value);
    if (this.size > this.max) this.delete(this.keys().next().value as K);
    return this;
  }
}
