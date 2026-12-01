import {
  areJidsSameUser,
  getContentType,
  isHostedLidUser,
  isHostedPnUser,
  isJidBroadcast,
  isJidGroup,
  isJidNewsletter,
  isLidUser,
  isPnUser,
  normalizeMessageContent,
  type proto,
  type WAMessage,
} from 'baileys';
import { normalizePhone } from './phone.ts';
import type { IncomingMessage } from './types.ts';

/**
 * Mensaje de Baileys → `IncomingMessage` del bot. Es lo único del transporte
 * que decide qué le llega al bot; lo demás (conexión, envío) está en
 * `whatsapp.ts`. No usa la red: lo que necesita de WhatsApp viene en `ctx`.
 */

/** El mensaje para el bot, más lo que necesita el transporte para contestar. */
export interface WhatsAppIncoming extends IncomingMessage {
  /** Chat donde contestar: el JID tal como vino (con número o con LID). */
  chat: string;
  /** ID del mensaje en WhatsApp. */
  id: string;
}

/** `warn`: vale la pena avisarlo por consola (lo demás se ignora en silencio). */
export type Converted = { message: WhatsAppIncoming } | { ignored: string; warn?: boolean };

export interface WhatsAppContext {
  /** El bot (`sock.user`): su JID con número y su LID, para reconocer las citas a sus mensajes. */
  me: { id?: string | null; lid?: string | null } | undefined;
  /** true si el bot mandó el mensaje con ese ID (por si la cita no dice quién lo escribió). */
  sentByBot(id: string): boolean;
  /** El JID con número de un LID, si WhatsApp ya lo dio a conocer; si no, null. */
  phoneForLid(lid: string): Promise<string | null>;
  /** Baja la foto de un mensaje. */
  downloadPhoto(message: WAMessage): Promise<Uint8Array>;
}

/** Tipos de mensaje que son avisos de WhatsApp, no algo que escribió alguien. */
const NOTICES = new Set<string>([
  'protocolMessage', // borrar para todos, ediciones, mensajes temporales…
  'reactionMessage',
  'encReactionMessage',
  'pollUpdateMessage',
  'keepInChatMessage',
  'pinInChatMessage',
  'encEventResponseMessage',
  'call',
  'bcallMessage',
]);

export async function toIncomingMessage(wa: WAMessage, ctx: WhatsAppContext): Promise<Converted> {
  const { key } = wa;
  const chat = key.remoteJid;
  if (!chat) return { ignored: 'sin chat' };
  if (key.fromMe) return { ignored: 'propio' };
  if (isJidGroup(chat) || isJidBroadcast(chat) || isJidNewsletter(chat)) return { ignored: 'grupo, estado, difusión o canal' };

  const content = normalizeMessageContent(wa.message);
  const type = getContentType(content);
  if (!content || !type) return { ignored: 'sin contenido' };
  if (NOTICES.has(type)) return { ignored: `aviso de WhatsApp (${type})` };

  const phone = await phoneOf(chat, key.remoteJidAlt, ctx);
  // Sin el número no se puede comparar con la lista blanca.
  if (!phone) return { ignored: `LID sin número conocido (${chat})`, warn: true };

  const message: WhatsAppIncoming = { from: phone, text: textOf(content, type), chat, id: key.id ?? '' };

  if (type === 'imageMessage') {
    try {
      message.photo = { data: await ctx.downloadPhoto(wa), mime: mimeOf(content.imageMessage?.mimetype) };
    } catch {
      message.photoFailed = true;
    }
  }

  const context = contextInfoOf(content, type);
  if (context?.quotedMessage) {
    const quoted = normalizeMessageContent(context.quotedMessage);
    message.quoted = { text: quoted ? textOf(quoted, getContentType(quoted)) : '', fromBot: isFromBot(context, ctx) };
  }
  return { message };
}

/**
 * El número de quien escribe. WhatsApp a veces identifica a los contactos
 * con un LID (`…@lid`) en vez del número: entonces el número viene al lado
 * (`remoteJidAlt`) o lo sabe Baileys (lo va aprendiendo de los mensajes).
 */
async function phoneOf(chat: string, alt: string | undefined, ctx: WhatsAppContext): Promise<string | null> {
  if (isPnUser(chat) || isHostedPnUser(chat)) return normalizePhone(chat);
  if (!isLidUser(chat) && !isHostedLidUser(chat)) return null;
  if (alt && (isPnUser(alt) || isHostedPnUser(alt))) return normalizePhone(alt);
  const pn = await ctx.phoneForLid(chat);
  return pn ? normalizePhone(pn) : null;
}

/** El texto, o el pie de una foto. Lo demás (audio, sticker, video…) va vacío. */
function textOf(content: proto.IMessage, type: keyof proto.IMessage | undefined): string {
  switch (type) {
    case 'conversation':
      return content.conversation ?? '';
    case 'extendedTextMessage':
      return content.extendedTextMessage?.text ?? '';
    case 'imageMessage':
      return content.imageMessage?.caption ?? '';
    default:
      return '';
  }
}

/** `image/jpeg; algo` → `image/jpeg`. Sin tipo, JPG (lo que manda WhatsApp). */
function mimeOf(mimetype: string | null | undefined): string {
  return mimetype?.split(';')[0]?.trim().toLowerCase() || 'image/jpeg';
}

function contextInfoOf(content: proto.IMessage, type: keyof proto.IMessage): proto.IContextInfo | null | undefined {
  const inner = content[type];
  if (!inner || typeof inner !== 'object') return undefined;
  return (inner as { contextInfo?: proto.IContextInfo | null }).contextInfo;
}

function isFromBot(context: proto.IContextInfo, ctx: WhatsAppContext): boolean {
  const author = context.participant;
  if (author) {
    const me = [ctx.me?.id, ctx.me?.lid].filter((jid): jid is string => Boolean(jid));
    if (me.some((jid) => areJidsSameUser(author, jid))) return true;
  }
  return Boolean(context.stanzaId && ctx.sentByBot(context.stanzaId));
}
