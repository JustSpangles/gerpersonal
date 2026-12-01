import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AnyMessageContent, SignalKeyStore, WAMessage } from 'baileys';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT, BOT_LID, GER, JPG } from './testing.ts';
import {
  afterDisconnect,
  createWhatsAppTransport,
  limitKeyStore,
  outgoingContent,
  reconnectDelay,
  type WhatsAppSocket,
  type WhatsAppTransportOptions,
} from './whatsapp.ts';
import type { WhatsAppIncoming } from './whatsappMessage.ts';

const GER_JID = `${GER}@s.whatsapp.net`;

describe('qué hacer cuando se corta', () => {
  const linked = { linked: true, linking: false };

  it('si WhatsApp pide reiniciar (pasa al vincular), reconecta enseguida', () => {
    expect(afterDisconnect({ statusCode: 515, ...linked })).toBe('reconnect-now');
    expect(afterDisconnect({ statusCode: 515, linked: false, linking: true })).toBe('reconnect-now');
  });

  it('si se desvinculó desde el celular, la sesión ya no sirve', () => {
    expect(afterDisconnect({ statusCode: 401, ...linked })).toBe('logged-out');
  });

  it('si otra copia del núcleo usa la misma sesión, deja de conectarse (si no, se pelean)', () => {
    expect(afterDisconnect({ statusCode: 440, ...linked })).toBe('replaced');
  });

  it('si WhatsApp rechaza el número, no insiste', () => {
    expect(afterDisconnect({ statusCode: 403, ...linked })).toBe('forbidden');
  });

  it('si se venció el QR (o el código) sin vincular, no muestra otro solo', () => {
    expect(afterDisconnect({ statusCode: 408, linked: false, linking: true })).toBe('link-expired');
  });

  it('cualquier otro corte (internet, WhatsApp caído…), reintenta', () => {
    expect(afterDisconnect({ statusCode: 408, ...linked })).toBe('reconnect');
    expect(afterDisconnect({ statusCode: 428, ...linked })).toBe('reconnect');
    expect(afterDisconnect({ statusCode: 500, ...linked })).toBe('reconnect');
    expect(afterDisconnect({ statusCode: undefined, ...linked })).toBe('reconnect');
    // Sin internet antes de vincular: todavía no se mostró ningún QR.
    expect(afterDisconnect({ statusCode: 408, linked: false, linking: false })).toBe('reconnect');
  });

  it('cada reintento espera el doble, hasta 5 minutos', () => {
    expect([0, 1, 2, 3].map(reconnectDelay)).toEqual([2_000, 4_000, 8_000, 16_000]);
    expect(reconnectDelay(20)).toBe(300_000);
  });
});

describe('la sesión guardada', () => {
  it('lee y escribe las claves de a tandas (al vincular, WhatsApp manda miles juntas)', async () => {
    const sizes: number[] = [];
    const saved = new Map<string, unknown>();
    const store: SignalKeyStore = {
      async get(type, ids) {
        sizes.push(ids.length);
        return Object.fromEntries(ids.map((id) => [id, saved.get(`${type}-${id}`)])) as never;
      },
      async set(data) {
        const entries = Object.entries(data).flatMap(([type, values]) =>
          Object.entries(values ?? {}).map(([id, value]) => [`${type}-${id}`, value] as const),
        );
        sizes.push(entries.length);
        for (const [key, value] of entries) saved.set(key, value);
      },
    };
    const limited = limitKeyStore(store, 100);

    // Como la lista de contactos (número → LID) que llega al vincular un número con uso.
    const mappings = Object.fromEntries(Array.from({ length: 1_050 }, (_, i) => [`54911000${i}`, `${10_000 + i}`]));
    await limited.set({ 'lid-mapping': mappings, 'sender-key-memory': { [GER_JID]: { a: true } } });
    expect(saved.size).toBe(1_051);
    expect(Math.max(...sizes)).toBe(100);

    sizes.length = 0;
    const read = await limited.get('lid-mapping', Object.keys(mappings));
    expect(read).toEqual(mappings);
    expect(Math.max(...sizes)).toBe(100);
  });
});

describe('lo que manda el bot', () => {
  it('un texto', async () => {
    expect(await outgoingContent({ type: 'text', text: 'hola' })).toEqual({ text: 'hola' });
  });

  it('una foto guardada, con su pie', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ger-test-wa-'));
    const path = join(dir, 'F14.jpg');
    writeFileSync(path, JPG.data);
    const content = await outgoingContent({ type: 'photo', path, mime: 'image/jpeg', caption: 'F14 · foto 1 de 1' });
    expect(content).toEqual({ image: Buffer.from(JPG.data), mimetype: 'image/jpeg', caption: 'F14 · foto 1 de 1' });
    rmSync(dir, { recursive: true, force: true });
  });
});

/** Un socket de Baileys de mentira: se le "emiten" los eventos a mano. */
function fakeSocket() {
  const ev = new EventEmitter();
  const sent: { jid: string; content: AnyMessageContent }[] = [];
  const socket = {
    ev,
    user: { id: `${BOT}:7@s.whatsapp.net`, lid: `${BOT_LID}:7@lid` },
    signalRepository: { lidMapping: { getPNForLID: async () => null } },
    async sendMessage(jid: string, content: AnyMessageContent) {
      sent.push({ jid, content });
      return { key: { remoteJid: jid, fromMe: true, id: `BOT${sent.length}` }, message: { conversation: 'x' } };
    },
    async end() {
      ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
    },
    async requestPairingCode() {
      return 'ABCD1234';
    },
    async updateMediaMessage(message: WAMessage) {
      return message;
    },
  };
  return { socket: socket as unknown as WhatsAppSocket, ev, sent };
}

const closed = (statusCode: number) => ({ connection: 'close', lastDisconnect: { error: { output: { statusCode } } } });

const textFromGer = (text: string, id = 'M1'): WAMessage => ({
  key: { remoteJid: GER_JID, fromMe: false, id },
  message: { conversation: text },
});

describe('el transporte', () => {
  let authDir: string;
  let sockets: ReturnType<typeof fakeSocket>[];
  let logs: string[];
  let received: WhatsAppIncoming[];

  beforeEach(() => {
    authDir = join(mkdtempSync(join(tmpdir(), 'ger-test-wa-')), 'whatsapp');
    sockets = [];
    logs = [];
    received = [];
  });
  afterEach(() => rmSync(join(authDir, '..'), { recursive: true, force: true }));

  async function start(extra: Partial<WhatsAppTransportOptions> = {}) {
    const transport = createWhatsAppTransport({
      authDir,
      log: (line) => logs.push(line),
      reconnectDelay: () => 0,
      openSocket: async () => {
        const fake = fakeSocket();
        sockets.push(fake);
        return fake.socket;
      },
      ...extra,
    });
    await transport.start(async (message) => {
      received.push(message);
    });
    await vi.waitFor(() => expect(sockets).toHaveLength(1));
    return transport;
  }

  it('le pasa al bot los mensajes nuevos y contesta en el mismo chat', async () => {
    const transport = await start();
    sockets[0]!.ev.emit('messages.upsert', { type: 'notify', messages: [textFromGer('ayuda')] });
    await vi.waitFor(() => expect(received).toHaveLength(1));
    expect(received[0]).toMatchObject({ from: GER, text: 'ayuda', chat: GER_JID });

    await transport.send(received[0]!, { type: 'text', text: '📋 Comandos' });
    expect(sockets[0]!.sent).toEqual([{ jid: GER_JID, content: { text: '📋 Comandos' } }]);
    await transport.stop();
  });

  it('también los que llegaron mientras estaba desconectado, en orden y sin repetir', async () => {
    const transport = await start();
    const first = textFromGer('gasté 100 - café', 'M1');
    sockets[0]!.ev.emit('messages.upsert', { type: 'append', messages: [first, textFromGer('ver F1', 'M2')] });
    sockets[0]!.ev.emit('messages.upsert', { type: 'notify', messages: [first] });
    await vi.waitFor(() => expect(received).toHaveLength(2));
    expect(received.map((m) => m.text)).toEqual(['gasté 100 - café', 'ver F1']);
    await transport.stop();
  });

  it('reconoce las citas a sus mensajes aunque WhatsApp no diga quién los escribió', async () => {
    const transport = await start();
    sockets[0]!.ev.emit('messages.upsert', { type: 'notify', messages: [textFromGer('gasté 100 - café')] });
    await vi.waitFor(() => expect(received).toHaveLength(1));
    await transport.send(received[0]!, { type: 'text', text: '✅ 💰 F1 guardado' }); // queda con ID BOT1

    const photo: WAMessage = {
      key: { remoteJid: GER_JID, fromMe: false, id: 'M2' },
      message: { imageMessage: { contextInfo: { stanzaId: 'BOT1', quotedMessage: { conversation: '✅ 💰 F1 guardado' } } } },
    };
    sockets[0]!.ev.emit('messages.upsert', { type: 'notify', messages: [photo] });
    await vi.waitFor(() => expect(received).toHaveLength(2));
    expect(received[1]!.quoted).toEqual({ text: '✅ 💰 F1 guardado', fromBot: true });
    await transport.stop();
  });

  it('sin vincular, muestra el QR', async () => {
    const transport = await start();
    sockets[0]!.ev.emit('connection.update', { qr: 'ref,clave,identidad,adv' });
    await vi.waitFor(() => expect(logs.join('\n')).toContain('Vincular un dispositivo'));
    await transport.stop();
  });

  it('con pairingNumber, muestra el código de vinculación en vez del QR (una sola vez)', async () => {
    const transport = await start({ pairingNumber: BOT });
    sockets[0]!.ev.emit('connection.update', { qr: 'qr-1' });
    sockets[0]!.ev.emit('connection.update', { qr: 'qr-2' });
    await vi.waitFor(() => expect(logs.join('\n')).toContain('ABCD-1234'));
    expect(logs.filter((line) => line.includes('ABCD-1234'))).toHaveLength(1);
    await transport.stop();
  });

  it('avisa si en la lista blanca está el número del bot en vez del de Ger', async () => {
    const transport = await start({ allowedNumbers: [`+${BOT}`] });
    sockets[0]!.ev.emit('connection.update', { connection: 'open' });
    await vi.waitFor(() => expect(logs.join('\n')).toContain('el número del bot está en "bot.allowedNumbers"'));
    await transport.stop();
  });

  it('si se corta, vuelve a conectar', async () => {
    const transport = await start();
    sockets[0]!.ev.emit('connection.update', { connection: 'open' });
    sockets[0]!.ev.emit('connection.update', closed(408));
    await vi.waitFor(() => expect(sockets).toHaveLength(2));
    await transport.stop();
  });

  it('si se desvinculó desde el celular, borra la sesión y no reintenta', async () => {
    const transport = await start();
    expect(existsSync(authDir)).toBe(true);
    sockets[0]!.ev.emit('connection.update', closed(401));
    await vi.waitFor(() => expect(existsSync(authDir)).toBe(false));
    expect(logs.join('\n')).toContain('reiniciá el núcleo');
    expect(sockets).toHaveLength(1);
    await transport.stop();
  });

  it('stop cierra la conexión y no reintenta', async () => {
    const transport = await start();
    await transport.stop();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sockets).toHaveLength(1);
  });
});
