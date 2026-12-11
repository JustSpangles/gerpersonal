import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestBot, JPG, MP4_VIDEO, type TestBot } from '../../bot/testing.ts';
import { listAttachments } from '../../records/service.ts';
import { listTrabajos } from './service.ts';

/** Trabajo por el bot: lo que no muestra la conversación de ejemplo. */

let t: TestBot;
beforeEach(() => {
  t = createTestBot();
});
afterEach(() => t.cleanup());

const video = (text: string, extra: object = {}) => ({ video: MP4_VIDEO, ...extra, text });

describe('comandos de Trabajo', () => {
  it('`hice un trabajo` es de Trabajo y `hice` sigue siendo de Gimnasio', async () => {
    expect(await t.say('hice un trabajo purga de calefactor')).toMatch(/^✅ 🔥 T1 guardado: purga de calefactor/);
    expect(await t.say('hice press banca - 3x10 - 60')).toMatch(/^✅ 🏋️ G1 guardado/);
  });

  it('un cliente ambiguo no guarda nada y pide el código', async () => {
    await t.say('cliente Juan - Gómez');
    await t.say('cliente Ana - Gómez');
    const reply = await t.say('trabajo purga - Gómez');
    expect(reply).toContain('⚠️ Cliente: hay 2 clientes «Gómez»: T2 Ana Gómez, T1 Juan Gómez. Escribí el código');
    expect(reply).toContain('trabajo qué hiciste - fecha - cliente - comentarios');
    expect(await t.say('trabajo purga - T1')).toMatch(/^✅ 🔥 T3 guardado: purga · 19\/11 · Juan Gómez \(T1\)$/);
  });

  it('las consultas se hacen con la palabra sola y buscan con lo que sigue', async () => {
    expect(await t.say('clientes')).toContain('Todavía no anotaste clientes.');
    expect(await t.say('procedimientos')).toContain('Todavía no anotaste procedimientos.');
    expect(await t.say('herramientas')).toContain('Todavía no anotaste herramientas.');
    await t.say('trabajo purga - Rosa');
    expect(await t.say('trabajos ROSA')).toContain('*Trabajos con «ROSA»* (1)');
    expect(await t.say('trabajos plomería')).toBe('🔥 No encontré trabajos con «plomería».');
    expect(await t.say('clientes rosa - x')).toContain('⚠️ Sobran campos');
  });

  it('`conseguí` avisa si ya la tenía o si no existe', async () => {
    await t.say('herramienta pinza');
    expect(await t.say('conseguí T1')).toMatch(/^✅ 🔥 T1 ya la tenías: pinza/);
    expect(await t.say('conseguí soldadora')).toBe('⚠️ No tenés anotada «soldadora» entre las que te faltan.');
    expect(await t.say('herramientas pinza')).toContain('Va sola, sin nada después');
  });

  it('editar el cliente de un trabajo por nombre (y uno nuevo al vuelo)', async () => {
    await t.say('trabajo purga');
    expect(await t.say('editar T1 cliente - Rosa')).toBe('✏️ 🔥 T1 corregido · Cliente: — → Rosa (T2)\npurga · 19/11 · Rosa (T2)');
    expect(listTrabajos(t.ctx.db)[0]!.clienteCode).toBe('T2');
  });
});

describe('videos', () => {
  beforeEach(async () => {
    await t.say('trabajo purga de calefactor');
  });

  it('con el código de pie, respondiendo, o con un comando de pie', async () => {
    expect(await t.say('', video('T1'))).toBe('📎 Video guardado en T1.');
    expect(await t.say('', video('', { quoted: { text: '✅ 🔥 T1 guardado: purga', fromBot: true } }))).toBe(
      '📎 Video guardado en T1 (ya tiene 2 videos).',
    );
    expect(await t.say('', video('trabajo cambio de flexible - Gómez'))).toContain('📎 Video guardado en T3.');
    expect(listAttachments(t.ctx.db, 'T1').map((a) => a.mime)).toEqual(['video/mp4', 'video/mp4']);
  });

  it('sin saber de qué registro, o con un registro que no existe, no se guarda', async () => {
    expect(await t.say('', video(''))).toBe(
      '🎬 ¿De qué registro es el video? No lo guardé: mandalo de nuevo con el código de pie (ej.: F14) o respondiendo a mi mensaje de ese registro.',
    );
    expect(await t.say('', video('T9'))).toBe('⚠️ No existe el registro T9, así que no guardé el video.');
    // Una consulta de pie no es un comando que guarde algo.
    expect(await t.say('', video('trabajos'))).toContain('¿De qué registro es el video?');
    expect(await t.say('', video('trabajo'))).toContain('¿De qué registro es el video?');
  });

  it('uno que no se pudo bajar, uno muy grande y uno de otro tipo', async () => {
    expect(await t.say('T1', { videoFailed: 'download' })).toBe('⚠️ No pude bajar el video de WhatsApp. Mandalo de nuevo.');
    expect(await t.say('T1', { videoFailed: 'too-big' })).toBe('⚠️ El video pasa de 100 MB. No lo guardé.');
    expect(await t.say('', { video: { data: new Uint8Array(101 * 1024 * 1024), mime: 'video/mp4' }, text: 'T1' })).toBe(
      '⚠️ El video pasa de 100 MB. No lo guardé.',
    );
    expect(await t.say('', { video: { data: new Uint8Array([1]), mime: 'video/quicktime' }, text: 'T1' })).toBe(
      '⚠️ Solo guardo fotos (JPG, PNG o WebP) y videos MP4.',
    );
    expect(listAttachments(t.ctx.db, 'T1')).toEqual([]);
  });

  it('`ver` manda las fotos y los videos, y `borrar` los cuenta', async () => {
    await t.say('T1', { photo: JPG });
    await t.say('', video('T1'));
    expect(await t.say('ver T1')).toMatch(/📎 1 foto y 1 video\n.*\n---\n\[foto: T1 · foto 1 de 2\]\n---\n\[video: T1 · video 2 de 2\]$/);
    expect(await t.say('borrar T1')).toContain('· con 1 foto y 1 video');
    expect(await t.say('sí')).toBe('🗑️ T1 borrado, con 1 foto y 1 video.');
  });
});
