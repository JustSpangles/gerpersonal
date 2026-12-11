import { proto, type WAMessage, type WAMessageKey } from 'baileys';
import { describe, expect, it } from 'vitest';
import { BOT, BOT_LID, GER, GER_LID, JPG, MP4_VIDEO } from './testing.ts';

const MP4 = MP4_VIDEO.data;
import { toIncomingMessage, type Converted, type WhatsAppContext, type WhatsAppIncoming } from './whatsappMessage.ts';

/**
 * Mensajes de Baileys de mentira (como llegan en `messages.upsert`), con
 * números de mentira. No hace falta WhatsApp.
 */

const GER_PN_JID = `${GER}@s.whatsapp.net`;
const GER_LID_JID = `${GER_LID}@lid`;

function wa(message: WAMessage['message'], key: Partial<WAMessageKey> = {}): WAMessage {
  return { key: { remoteJid: GER_PN_JID, fromMe: false, id: 'MSG1', ...key }, message, messageTimestamp: 1_763_571_000 };
}

function ctx(extra: Partial<WhatsAppContext> = {}): WhatsAppContext {
  return {
    // Así viene `sock.user`: con el dispositivo (`:7`) en el JID.
    me: { id: `${BOT}:7@s.whatsapp.net`, lid: `${BOT_LID}:7@lid` },
    sentByBot: () => false,
    phoneForLid: async () => null,
    downloadMedia: async () => JPG.data,
    ...extra,
  };
}

function message(converted: Converted): WhatsAppIncoming {
  if (!('message' in converted)) throw new Error(`Se ignoró: ${converted.ignored}`);
  return converted.message;
}

const convert = async (m: WAMessage, extra?: Partial<WhatsAppContext>) => message(await toIncomingMessage(m, ctx(extra)));

describe('quién escribe (from)', () => {
  it('en un chat con número, es ese número; se contesta en el mismo chat', async () => {
    expect(await convert(wa({ conversation: 'ayuda' }))).toEqual({ from: GER, text: 'ayuda', chat: GER_PN_JID, id: 'MSG1' });
  });

  it('si WhatsApp usa el LID, toma el número que viene al lado', async () => {
    const m = await convert(wa({ conversation: 'ayuda' }, { remoteJid: GER_LID_JID, remoteJidAlt: GER_PN_JID }));
    expect(m.from).toBe(GER);
    expect(m.chat).toBe(GER_LID_JID);
  });

  it('si el LID viene solo, busca el número en lo que ya sabe WhatsApp', async () => {
    const phoneForLid = async (lid: string) => (lid === GER_LID_JID ? `${GER}:0@s.whatsapp.net` : null);
    const m = await convert(wa({ conversation: 'ayuda' }, { remoteJid: GER_LID_JID }), { phoneForLid });
    expect(m.from).toBe(GER);
  });

  it('un LID sin número conocido se ignora (no hay cómo compararlo con la lista blanca)', async () => {
    const converted = await toIncomingMessage(wa({ conversation: 'ayuda' }, { remoteJid: GER_LID_JID }), ctx());
    expect(converted).toEqual({ ignored: expect.stringContaining('LID'), warn: true });
  });
});

describe('lo que se ignora', () => {
  const ignored = async (m: WAMessage) => 'ignored' in (await toIncomingMessage(m, ctx()));

  it('los mensajes propios (los del bot, o escritos desde su celular)', async () => {
    expect(await ignored(wa({ conversation: 'ayuda' }, { fromMe: true }))).toBe(true);
  });

  it('los grupos, los estados, las difusiones y los canales', async () => {
    const group = { remoteJid: '120363000000000001@g.us', participant: GER_PN_JID };
    expect(await ignored(wa({ conversation: 'ayuda' }, group))).toBe(true);
    expect(await ignored(wa({ conversation: 'ayuda' }, { remoteJid: 'status@broadcast', participant: GER_PN_JID }))).toBe(true);
    expect(await ignored(wa({ conversation: 'ayuda' }, { remoteJid: '1700000000@broadcast' }))).toBe(true);
    expect(await ignored(wa({ conversation: 'ayuda' }, { remoteJid: '120363000000000002@newsletter' }))).toBe(true);
  });

  it('los avisos de WhatsApp: sin contenido, reacciones, borrados y ediciones', async () => {
    const key = { remoteJid: GER_PN_JID, id: 'OTRO', fromMe: true };
    const { REVOKE, MESSAGE_EDIT } = proto.Message.ProtocolMessage.Type;
    expect(await ignored(wa(null))).toBe(true);
    expect(await ignored(wa({ reactionMessage: { key, text: '👍' } }))).toBe(true);
    expect(await ignored(wa({ protocolMessage: { key, type: REVOKE } }))).toBe(true);
    const edit = { protocolMessage: { key, type: MESSAGE_EDIT, editedMessage: { conversation: 'ayuda' } } };
    expect(await ignored(wa({ editedMessage: { message: edit } }))).toBe(true);
  });
});

describe('el contenido', () => {
  it('texto con formato o con un link', async () => {
    expect((await convert(wa({ extendedTextMessage: { text: 'gasté 1500 - café' } }))).text).toBe('gasté 1500 - café');
  });

  it('mensajes temporales: se desenvuelven', async () => {
    const m = await convert(wa({ ephemeralMessage: { message: { extendedTextMessage: { text: 'ayuda' } } } }));
    expect(m.text).toBe('ayuda');
  });

  it('una foto: la baja y el pie va en text', async () => {
    const original = wa({ imageMessage: { caption: 'F14', mimetype: 'image/jpeg' } });
    const downloaded: WAMessage[] = [];
    const m = await convert(original, { downloadMedia: async (x) => (downloaded.push(x), JPG.data) });
    expect(m).toMatchObject({ text: 'F14', photo: { data: JPG.data, mime: 'image/jpeg' } });
    expect(downloaded).toEqual([original]);
  });

  it('una foto sin pie ni tipo: text vacío y JPG', async () => {
    const m = await convert(wa({ imageMessage: {} }));
    expect(m).toMatchObject({ text: '', photo: { mime: 'image/jpeg' } });
  });

  it('una foto que no se pudo bajar: lo avisa en photoFailed, sin foto', async () => {
    const m = await convert(wa({ imageMessage: { caption: 'F14', mimetype: 'image/png' } }), {
      downloadMedia: async () => {
        throw new Error('se venció el link');
      },
    });
    expect(m).toMatchObject({ text: 'F14', photoFailed: true });
    expect(m.photo).toBeUndefined();
  });

  it('audios, stickers y documentos: text vacío, sin foto', async () => {
    const others: WAMessage['message'][] = [
      { audioMessage: { ptt: true } },
      { stickerMessage: { mimetype: 'image/webp' } },
      { documentMessage: { fileName: 'factura.pdf', caption: 'gasté 1500 - café' } },
    ];
    for (const other of others) {
      const m = await convert(wa(other));
      expect(m.text).toBe('');
      expect(m.photo).toBeUndefined();
      expect(m.video).toBeUndefined();
    }
  });

  it('un video: se baja con su pie, como una foto', async () => {
    const downloaded: WAMessage[] = [];
    const original = wa({ videoMessage: { caption: 'T14', mimetype: 'video/mp4; codecs=avc1', fileLength: 2_000_000 } });
    const m = await convert(original, { downloadMedia: async (x) => (downloaded.push(x), MP4) });
    expect(m.text).toBe('T14');
    expect(m.video).toEqual({ data: MP4, mime: 'video/mp4' });
    expect(m.photo).toBeUndefined();
    expect(downloaded).toEqual([original]);
  });

  it('un video que no se pudo bajar, o que pasa de 100 MB (ese ni se baja)', async () => {
    const failed = await convert(wa({ videoMessage: { caption: 'T14' } }), {
      downloadMedia: async () => {
        throw new Error('se venció el link');
      },
    });
    expect(failed.videoFailed).toBe('download');
    expect(failed.video).toBeUndefined();

    let asked = false;
    const big = await convert(wa({ videoMessage: { caption: 'T14', fileLength: 101 * 1024 * 1024 } }), {
      downloadMedia: async () => ((asked = true), MP4),
    });
    expect(big.videoFailed).toBe('too-big');
    expect(asked).toBe(false);
  });
});

describe('las citas (quoted)', () => {
  const confirmation = '✅ 💰 F14 guardado: $ 1.500 · Comida';

  it('respondiendo a un mensaje del bot', async () => {
    const reply = wa({
      extendedTextMessage: {
        text: 'gracias',
        contextInfo: { stanzaId: 'BOT1', participant: `${BOT}@s.whatsapp.net`, quotedMessage: { conversation: confirmation } },
      },
    });
    expect((await convert(reply)).quoted).toEqual({ text: confirmation, fromBot: true });
  });

  it('una foto citando al bot, que aparece con su LID', async () => {
    const m = await convert(
      wa({
        imageMessage: {
          mimetype: 'image/jpeg',
          contextInfo: { stanzaId: 'BOT1', participant: `${BOT_LID}@lid`, quotedMessage: { conversation: confirmation } },
        },
      }),
    );
    expect(m.photo).toBeDefined();
    expect(m.quoted).toEqual({ text: confirmation, fromBot: true });
  });

  it('citando una foto del bot: el texto es su pie', async () => {
    const quotedMessage = { imageMessage: { caption: '📷 F14 · foto 1 de 2' } };
    const m = await convert(
      wa({ extendedTextMessage: { text: 'esta', contextInfo: { participant: `${BOT}@s.whatsapp.net`, quotedMessage } } }),
    );
    expect(m.quoted).toEqual({ text: '📷 F14 · foto 1 de 2', fromBot: true });
  });

  it('citando un mensaje de Ger: no es del bot', async () => {
    const m = await convert(
      wa({ extendedTextMessage: { text: 'eso', contextInfo: { participant: GER_PN_JID, quotedMessage: { conversation: 'F14' } } } }),
    );
    expect(m.quoted).toEqual({ text: 'F14', fromBot: false });
  });

  it('si la cita no dice quién escribió, se fija si el bot mandó ese mensaje', async () => {
    const reply = wa({ extendedTextMessage: { text: 'eso', contextInfo: { stanzaId: 'BOT1', quotedMessage: { conversation: confirmation } } } });
    expect((await convert(reply, { sentByBot: (id) => id === 'BOT1' })).quoted?.fromBot).toBe(true);
    expect((await convert(reply)).quoted?.fromBot).toBe(false);
  });

  it('un mensaje sin cita no trae quoted', async () => {
    expect(await convert(wa({ conversation: 'ayuda' }))).not.toHaveProperty('quoted');
  });
});
