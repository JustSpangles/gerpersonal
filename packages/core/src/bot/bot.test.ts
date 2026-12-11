import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findEvento } from '../areas/calendario/service.ts';
import { findMovimiento, listMovimientos } from '../areas/finanzas/service.ts';
import { attachPhoto, listAttachments } from '../records/service.ts';
import { codeInBotMessage } from './bot.ts';
import { createTestBot, GER, JPG, OTRO, plain, type TestBot } from './testing.ts';
import { runBot, type BotTransport } from './transport.ts';
import type { IncomingMessage, OutgoingMessage } from './types.ts';

let t: TestBot;
beforeEach(() => {
  t = createTestBot();
});
afterEach(() => t.cleanup());

const photo = (caption = '', quoted?: IncomingMessage['quoted']) => ({ photo: JPG, ...(quoted ? { quoted } : {}), text: caption });
const fromBot = (text: string) => ({ text, fromBot: true });

describe('lista blanca', () => {
  it('solo le responde a los números de la lista, escritos como sea', async () => {
    expect(await t.send('ayuda', { from: OTRO })).toEqual([]);
    expect(await t.send('ayuda', { from: `${GER}@s.whatsapp.net` })).toHaveLength(1);
    expect(await t.send('ayuda', { from: `${GER}:3@s.whatsapp.net` })).toHaveLength(1);
  });

  it('con la lista vacía no le responde a nadie', async () => {
    const nadie = createTestBot([]);
    expect(await nadie.send('ayuda')).toEqual([]);
    nadie.cleanup();
  });

  it('a los demás ni siquiera les guarda nada', async () => {
    await t.send('gasté 100 - café', { from: OTRO });
    expect(listMovimientos(t.ctx.db)).toEqual([]);
  });
});

describe('comandos de Finanzas', () => {
  it('solo la palabra clave → formato y ejemplo, con la palabra que se usó', async () => {
    const reply = await t.say('Pagué');
    expect(reply.split('\n').slice(0, 2)).toEqual(['💰 *Anotar un gasto*', 'pagué monto - concepto - nota - fecha']);
    expect(reply).toContain('Ejemplo: gasté 1.500 - comida - almuerzo con Juan - ayer');
  });

  it('guarda el gasto y confirma con el código', async () => {
    expect(await t.say('gasté 1.500 - comida - almuerzo con Juan - ayer')).toBe(
      '✅ 💰 F1 guardado: Gasto · $ 1.500 · comida · almuerzo con Juan · 18/11',
    );
    expect(findMovimiento(t.ctx.db, 'F1')).toMatchObject({ tipo: 'egreso', monto: 150000, nota: 'almuerzo con Juan', fecha: '2026-11-18' });
  });

  it('sin mayúsculas ni tildes, y con los opcionales omitidos', async () => {
    expect(await t.say('COBRE 350.000 - sueldo')).toBe('✅ 💰 F1 guardado: Ingreso · $ 350.000 · sueldo · 19/11');
    expect(await t.say('gaste 200 - Kiosco - - 15/11')).toBe('✅ 💰 F2 guardado: Gasto · $ 200 · Kiosco · 15/11');
  });

  it('reutiliza la categoría que ya existe (como el servicio)', async () => {
    await t.say('gasté 100 - Café');
    expect(await t.say('gasté 100 - cafe')).toContain('· Café ·');
  });

  it('si un campo está mal, dice cuál, repite el formato y no gasta un código', async () => {
    const reply = await t.say('gasté mil - comida');
    expect(reply.split('\n\n')[0]).toBe('⚠️ Monto: no es un monto válido (ej.: 1.500 o 1500,50)');
    expect(reply).toContain('gasté monto - concepto - nota - fecha');
    expect(await t.say('gasté 100 - comida')).toContain('F1 guardado');
  });

  it('avisa lo que falta y lo que sobra', async () => {
    expect((await t.say('gasté 1500')).split('\n')[0]).toBe('⚠️ Falta: concepto');
    expect((await t.say('gasté 1500 - - nota')).split('\n')[0]).toBe('⚠️ Falta: concepto');
    expect((await t.say('gasté 1 - a - b - hoy - otra')).split('\n')[0]).toBe(
      '⚠️ Sobran campos: escribiste 5 y lleva hasta 4, separados por « - »',
    );
  });
});

describe('ayuda y mensajes que no entiende', () => {
  it('ayuda lista los comandos por área, los globales y lo que viene', async () => {
    const reply = await t.say('Ayuda');
    expect(reply).toContain('💰 *Finanzas*\n• *gasté* (gasto, pagué): anotar un gasto\n• *cobré* (ingreso): anotar un ingreso');
    expect(reply).toContain('• *editar* F14 monto - 1.500: corrige un campo');
    expect(reply).toContain(
      '🏋️ *Gimnasio*\n• *hice* (ejercicio): anotar un ejercicio\n• *peso* (me pesé): anotar tu peso\n• *progreso*: guardar una foto de progreso',
    );
    expect(reply).toContain('_Más adelante: Salud, Alimentación y Sobre mí._');
  });

  it('lo que no es un comando, y lo que no es texto ni foto', async () => {
    expect(await t.say('hola che, ¿cómo andás?')).toBe('🤔 No entendí «hola che, ¿cómo andás?». Escribí *ayuda* para ver los comandos.');
    expect(await t.say('')).toBe('🤔 Por ahora entiendo texto, fotos y videos. Escribí *ayuda* para ver los comandos.');
  });

  it('si algo falla adentro, avisa y sigue', async () => {
    t.ctx.db.close();
    expect(await t.say('gasté 100 - café')).toBe('⚠️ Algo falló de mi lado y no pude hacerlo. Probá de nuevo en un rato.');
    expect(t.errors).toHaveLength(1);
  });
});

describe('ver', () => {
  it('muestra todos los campos y sus fotos', async () => {
    await t.say('gasté 1500 - comida');
    attachPhoto(t.ctx, 'F1', JPG, t.clock.now);
    attachPhoto(t.ctx, 'F1', JPG, t.clock.now);

    const [detail, ...photos] = await t.send('ver f1');
    expect(detail?.type === 'text' && plain(detail.text)).toBe(
      [
        '💰 *F1* · Finanzas',
        'Tipo: Gasto',
        'Monto: $ 1.500',
        'Concepto: comida',
        'Nota: —',
        'Fecha: 19/11',
        'Cuota: —',
        '📎 2 fotos',
        '_Para corregir: editar F1 campo - valor_',
      ].join('\n'),
    );
    expect(photos).toHaveLength(2);
    expect(photos[1]).toMatchObject({ type: 'photo', mime: 'image/jpeg', caption: 'F1 · foto 2 de 2' });
    expect(existsSync((photos[0] as Extract<OutgoingMessage, { type: 'photo' }>).path)).toBe(true);
  });

  it('códigos que no existen o que no son códigos', async () => {
    expect(await t.say('ver F99')).toBe('⚠️ No existe el registro F99.');
    expect(await t.say('ver C1')).toBe('⚠️ No existe el registro C1.');
    expect(await t.say('ver la luz')).toBe('⚠️ «la luz» no es un código. Los códigos son una letra y un número, como F14.');
    expect(await t.say('ver')).toBe('🔎 *Ver un registro*\nver código\nEjemplo: ver F14');
  });
});

describe('editar', () => {
  beforeEach(async () => {
    await t.say('gasté 1.500 - comida - almuerzo');
  });

  it('corrige un campo y muestra el antes y el después', async () => {
    expect(await t.say('editar f1 monto - 2.000')).toBe(
      '✏️ 💰 F1 corregido · Monto: $ 1.500 → $ 2.000\nGasto · $ 2.000 · comida · almuerzo · 19/11',
    );
    expect(findMovimiento(t.ctx.db, 'F1')?.monto).toBe(200000);
  });

  it('acepta el campo sin tilde, sin guion, y cambiar el tipo', async () => {
    expect(await t.say('editar F1 categoria super')).toContain('Concepto: comida → super');
    expect(await t.say('Editar F1 tipo - ingreso')).toContain('Tipo: Gasto → Ingreso');
  });

  it('vacía un campo opcional sin valor', async () => {
    expect((await t.say('editar F1 nota -')).split('\n')[0]).toBe('✏️ 💰 F1 corregido · Nota: almuerzo → —');
    expect(findMovimiento(t.ctx.db, 'F1')?.nota).toBeNull();
  });

  it('dice qué está mal y repite el formato', async () => {
    expect(await t.say('editar F1 monto - mil')).toBe(
      '⚠️ Monto: no es un monto válido (ej.: 1.500 o 1500,50)\nFormato: editar F1 monto - valor',
    );
    expect(await t.say('editar F1 monto -')).toBe('⚠️ Falta: monto\nFormato: editar F1 monto - valor');
    expect(await t.say('editar F1 fecha')).toBe('⚠️ Falta: fecha\nFormato: editar F1 fecha - valor');
    expect(await t.say('editar F1 color - rojo')).toBe(
      '⚠️ F1 no tiene el campo «color». Tiene: tipo, monto, concepto, nota, fecha y cuota.\nFormato: editar F1 campo - valor',
    );
    expect(await t.say('editar F1')).toBe('✏️ ¿Qué campo de F1? Tiene: tipo, monto, concepto, nota, fecha y cuota.\nFormato: editar F1 campo - valor');
    expect(await t.say('editar F7 monto - 1')).toBe('⚠️ No existe el registro F7.');
    expect(await t.say('editar')).toContain('editar código campo - valor');
    expect(findMovimiento(t.ctx.db, 'F1')?.monto).toBe(150000);
  });
});

describe('borrar', () => {
  beforeEach(async () => {
    await t.say('gasté 1.500 - comida');
  });

  it('pide confirmación y con «sí» borra; el código no se reutiliza', async () => {
    expect(await t.say('borrar f1')).toBe(
      '🗑️ 💰 ¿Borro F1? Gasto · $ 1.500 · comida · 19/11\nRespondé *sí* para borrarlo. Cualquier otra cosa lo cancela.',
    );
    expect(findMovimiento(t.ctx.db, 'F1')).not.toBeNull();
    expect(await t.say('Sí!')).toBe('🗑️ F1 borrado.');
    expect(findMovimiento(t.ctx.db, 'F1')).toBeNull();
    expect(await t.say('gasté 100 - café')).toContain('F2 guardado');
  });

  it('borra también las fotos', async () => {
    const file = t.ctx.media.resolve(attachPhoto(t.ctx, 'F1', JPG, t.clock.now).filePath);
    expect(await t.say('borrar F1')).toContain('· con 1 foto');
    expect(await t.say('si')).toBe('🗑️ F1 borrado, con su foto.');
    expect(listAttachments(t.ctx.db, 'F1')).toEqual([]);
    expect(existsSync(file)).toBe(false);
  });

  it('«no» cancela', async () => {
    await t.say('borrar F1');
    expect(await t.say('No')).toBe('👌 No borré F1.');
    expect(await t.say('sí')).toBe('🤔 No tenía nada para confirmar.');
    expect(findMovimiento(t.ctx.db, 'F1')).not.toBeNull();
  });

  it('cualquier otra cosa también cancela, y si es un comando, además lo hace', async () => {
    await t.say('borrar F1');
    expect(await t.say('gasté 300 - café')).toBe('👌 No borré F1.\n---\n✅ 💰 F2 guardado: Gasto · $ 300 · café · 19/11');
    expect(findMovimiento(t.ctx.db, 'F1')).not.toBeNull();
  });

  it('el «sí» vale por 5 minutos', async () => {
    await t.say('borrar F1');
    t.clock.now = new Date(t.clock.now.getTime() + 5 * 60 * 1000 + 1);
    expect(await t.say('sí')).toBe('⌛ Pasó mucho tiempo y no borré F1. Si querés borrarlo, mandá *borrar F1* de nuevo.');
    expect(findMovimiento(t.ctx.db, 'F1')).not.toBeNull();
  });

  it('cada número confirma lo suyo', async () => {
    const dos = createTestBot([GER, OTRO]);
    await dos.say('gasté 100 - café');
    await dos.say('borrar F1');
    expect(await dos.say('sí', { from: OTRO })).toBe('🤔 No tenía nada para confirmar.');
    expect(await dos.say('sí')).toBe('🗑️ F1 borrado.');
    dos.cleanup();
  });

  it('formato y códigos que no existen', async () => {
    expect(await t.say('borrar')).toContain('borrar código');
    expect(await t.say('borrar F9')).toBe('⚠️ No existe el registro F9.');
    expect(await t.say('sí')).toBe('🤔 No tenía nada para confirmar.');
  });
});

describe('fotos', () => {
  beforeEach(async () => {
    await t.say('gasté 1.500 - comida');
  });

  it('con el código de pie se guarda en ese registro', async () => {
    expect(await t.say('', photo('f1'))).toBe('📎 Foto guardada en F1.');
    expect(await t.say('', photo(' F1 '))).toBe('📎 Foto guardada en F1 (ya tiene 2).');
    expect(listAttachments(t.ctx.db, 'F1')).toHaveLength(2);
  });

  it('respondiendo a un mensaje del bot se guarda en el registro de ese mensaje', async () => {
    const confirmation = '✅ 💰 F1 guardado: Gasto · $ 1.500 · comida · 19/11';
    expect(await t.say('', photo('', fromBot(confirmation)))).toBe('📎 Foto guardada en F1.');
    // Aunque tenga otro texto de pie.
    expect(await t.say('', photo('el ticket', fromBot(confirmation)))).toBe('📎 Foto guardada en F1 (ya tiene 2).');
  });

  it('un mensaje citado que no es del bot no cuenta', async () => {
    expect(await t.say('', photo('', { text: 'F1', fromBot: false }))).toContain('¿De qué registro es la foto?');
    expect(await t.say('', photo(''))).toContain('¿De qué registro es la foto?');
    expect(await t.say('', photo('', fromBot('📋 *Comandos*\n• *ver* F14')))).toContain('¿De qué registro es la foto?');
    expect(listAttachments(t.ctx.db, 'F1')).toEqual([]);
  });

  it('con un comando de pie, crea el registro y le guarda la foto', async () => {
    expect(await t.say('', photo('gasté 8.900 - super - compra semanal'))).toBe(
      '✅ 💰 F2 guardado: Gasto · $ 8.900 · super · compra semanal · 19/11\n📎 Foto guardada en F2.',
    );
    expect(listAttachments(t.ctx.db, 'F2')).toHaveLength(1);
  });

  it('si el comando de pie está mal, no guarda nada', async () => {
    const reply = await t.say('', photo('gasté mucho - super'));
    expect(reply.startsWith('⚠️ Monto: no es un monto válido')).toBe(true);
    expect(reply.endsWith('📷 La foto no la guardé: mandala de nuevo cuando esté bien el registro.')).toBe(true);
    expect(listMovimientos(t.ctx.db)).toHaveLength(1);
  });

  it('registros que no existen y archivos que no son fotos', async () => {
    expect(await t.say('', photo('F9'))).toBe('⚠️ No existe el registro F9, así que no guardé la foto.');
    expect(await t.say('', { photo: { data: new Uint8Array([1]), mime: 'application/pdf' }, text: 'F1' })).toBe(
      '⚠️ Solo guardo fotos (JPG, PNG o WebP) y videos MP4.',
    );
    expect(listAttachments(t.ctx.db, 'F1')).toEqual([]);
  });

  it('si WhatsApp no la pudo bajar, pide que la manden de nuevo y no hace el comando del pie', async () => {
    expect(await t.say('gasté 8.900 - super', { photoFailed: true })).toBe(
      '⚠️ No pude bajar la foto de WhatsApp. Mandala de nuevo.',
    );
    expect(await t.say('sí', { photoFailed: true })).toBe('⚠️ No pude bajar la foto de WhatsApp. Mandala de nuevo.');
    expect(listMovimientos(t.ctx.db)).toHaveLength(1);
    expect(await t.send('F1', { photoFailed: true, from: OTRO })).toEqual([]);
  });
});

describe('comandos de Gimnasio', () => {
  it('ejercicio con una serie por número y un peso por serie', async () => {
    expect(await t.say('hice press banca - 10/8/6 - 50/55/60')).toBe('✅ 🏋️ G1 guardado: press banca · 10/8/6 · 50/55/60 kg · 19/11');
    expect(await t.say('Hice sentadilla - 4x8 - 100')).toBe('✅ 🏋️ G2 guardado: sentadilla · 4 × 8 · 100 kg · 19/11');
    expect(await t.say('hice dominadas - 3x8')).toBe('✅ 🏋️ G3 guardado: dominadas · 3 × 8 · 19/11');
  });

  it('peso corporal', async () => {
    expect(await t.say('peso 80,5')).toBe('✅ 🏋️ G1 guardado: 80,5 kg · 19/11');
    expect(await t.say('me pese 80')).toBe('✅ 🏋️ G2 guardado: 80 kg · 19/11');
  });

  it('avisa el récord nuevo en la confirmación', async () => {
    await t.say('hice press banca - 8 - 50');
    expect(await t.say('hice Press Banca - 6 - 60')).toBe(
      '✅ 🏋️ G2 guardado: press banca · 6 · 60 kg · 19/11\n🏆 ¡Récord en press banca! 60 kg × 6 (antes: 50 kg × 8)',
    );
  });

  it('con 4 campos (3 - 10 - 60) marca el error y no guarda nada', async () => {
    const reply = await t.say('hice press banca - 3 - 10 - 60');
    // Una serie de 3, 10 kg y dificultad 60: la dificultad va del 1 al 10.
    expect(reply.startsWith('⚠️ Dificultad: tiene que ser 10 o menos')).toBe(true);
    expect(reply).toContain('hice ejercicio - series - peso - dificultad - nota - fecha');
    expect(reply.split('\n')[1]).toBe('💡 Si las series son iguales, van juntas: 3x10 (no 3 - 10).');
    expect(await t.say('ver G1')).toBe('⚠️ No existe el registro G1.');
  });

  it('«peso muerto» sin «hice» se toma como peso corporal: el error lo aclara', async () => {
    const lines = (await t.say('peso muerto - 5 - 140')).split('\n');
    expect(lines[0]).toBe('⚠️ Peso: tiene que ser un número');
    // La pista va después de los errores y antes del formato.
    const hint = lines.indexOf('💡 ¿Era un ejercicio? Empezá con *hice*: hice peso muerto - 3x5 - 140');
    expect(hint).toBeGreaterThan(0);
    expect(lines[hint + 1]).toBe('');
    expect(lines[hint + 2]).toBe('🏋️ *Anotar tu peso*');
    expect(await t.say('ver G1')).toBe('⚠️ No existe el registro G1.');
  });

  it('sin errores no hay pista', async () => {
    expect(await t.say('peso 80')).not.toContain('💡');
  });

  it('editar las series tiene que seguir encajando con el peso', async () => {
    await t.say('hice press banca - 10/8/6 - 50/55/60');
    expect(await t.say('editar G1 series - 4x10')).toBe(
      '⚠️ Peso: tiene que ser uno para todas las series o uno por serie (4)\nFormato: editar G1 series - valor',
    );
    expect(await t.say('editar G1 series - 12/10/8')).toBe(
      '✏️ 🏋️ G1 corregido · Series: 10/8/6 → 12/10/8\npress banca · 12/10/8 · 50/55/60 kg · 19/11',
    );
  });

  it('progreso: con la palabra sola como pie de una foto, crea el registro y guarda la foto', async () => {
    expect(await t.say('', photo('progreso'))).toBe('✅ 🏋️ G1 guardado: Frente · 19/11\n📎 Foto guardada en G1.');
    expect(await t.say('', photo('progreso perfil'))).toBe('✅ 🏋️ G2 guardado: Perfil · 19/11\n📎 Foto guardada en G2.');
    expect(listAttachments(t.ctx.db, 'G1')).toHaveLength(1);
  });

  it('progreso sin foto no crea nada y pide la foto', async () => {
    const reply = await t.say('progreso perfil');
    expect(reply.startsWith('📷 *progreso* va como pie de una foto: mandá la foto con ese texto.\n\n🏋️ *Guardar una foto de progreso*')).toBe(
      true,
    );
    expect((await t.say('progreso')).split('\n')).toContain('📷 Va como pie de una foto.');
    expect(await t.say('ver G1')).toBe('⚠️ No existe el registro G1.');
  });

  it('una foto con una palabra clave sola que pide campos sigue preguntando de qué registro es', async () => {
    expect(await t.say('', photo('gasté'))).toContain('¿De qué registro es la foto?');
    expect(listMovimientos(t.ctx.db)).toEqual([]);
  });
});

describe('agendar y la pregunta del aviso', () => {
  const aviso = (code: string) => findEvento(t.ctx.db, code)?.aviso;

  it('agenda, pregunta y guarda el aviso según la respuesta', async () => {
    const reply = await t.say('agendar - 19/12 - 21:30 - cenar con papá - acordate de comprar papas');
    expect(reply.split('\n')[0]).toBe('✅ 📅 E1 guardado: 19/12 · 21:30 · cenar con papá · acordate de comprar papas');
    expect(reply).toContain('¿Te lo recuerdo con *3* o *7* días de anticipación?');
    expect(await t.say('7 días')).toBe('🔔 E1: te aviso 7 y 3 días antes.');
    expect(aviso('E1')).toBe('7');

    await t.say('agendar 20/12 - otra cosa');
    expect(await t.say('3')).toBe('🔔 E2: te aviso 3 días antes.');
    expect(aviso('E2')).toBe('3');
  });

  it('la hora se puede saltear; sin año, una fecha que ya pasó es la del año que viene', async () => {
    expect((await t.say('agendar 5/1 - vacaciones')).split('\n')[0]).toBe('✅ 📅 E1 guardado: 05/01 · vacaciones');
    expect(findEvento(t.ctx.db, 'E1')).toMatchObject({ fecha: '2027-01-05', hora: null });
  });

  it('"no", otra cosa o no contestar: queda sin aviso (y lo otro se hace igual)', async () => {
    await t.say('agendar 19/12 - a');
    expect(await t.say('No')).toBe('👌 E1: sin aviso.');
    await t.say('agendar 19/12 - b');
    expect(await t.say('gasté 100 - café')).toContain('F1 guardado');
    expect(aviso('E2')).toBe('no');
    // Pasada la media hora, un "3" ya no responde la pregunta.
    await t.say('agendar 19/12 - c');
    t.clock.now = new Date(t.clock.now.getTime() + 31 * 60 * 1000);
    expect(await t.say('3')).not.toContain('E3');
    expect(aviso('E3')).toBe('no');
  });
});

describe('tareas', () => {
  it('anota con o sin fecha límite (si no es fecha, es la nota)', async () => {
    expect(await t.say('tarea comprar cables - 20/12')).toBe('✅ 📝 A1 guardado: comprar cables · fecha límite 20/12');
    expect(await t.say('tarea llamar a Juan - por el presupuesto')).toBe('✅ 📝 A2 guardado: llamar a Juan · por el presupuesto');
    expect(await t.say('tarea pagar - 31/02')).toContain('⚠️ Fecha límite: no es una fecha válida');
  });

  it('«tareas» sola muestra las pendientes, las vencidas arriba; con algo después, explica', async () => {
    expect(await t.say('tareas')).toBe('📝 No tenés tareas pendientes 🎉\n_Para anotar una: tarea comprar cables - 20/12_');
    await t.send('tarea ordenar el taller');
    await t.send('tarea comprar cables - 20/11');
    await t.send('tarea pagar el gas - 2026-11-10');
    expect(await t.say('pendientes')).toBe(
      [
        '📝 *Tareas pendientes* (3)',
        '• A3 pagar el gas · ⚠️ venció el 10/11',
        '• A2 comprar cables · vence mañana',
        '• A1 ordenar el taller',
        '_Cuando hagas una: hecha A3_',
      ].join('\n'),
    );
    const plural = await t.say('tareas comprar pan');
    expect(plural).toContain('⚠️ Va sola, sin nada después');
    expect(plural).toContain('💡 Para anotar una, en singular: tarea comprar pan');
  });

  it('hecha: la marca, dice cuántas quedan; con el número solo también; si ya estaba, lo dice', async () => {
    await t.send('tarea comprar cables - 20/12');
    await t.send('tarea pagar el gas - 2026-11-10');
    expect(await t.say('hecha A1')).toBe(
      '✅ 📝 A1 hecha: comprar cables · fecha límite 20/12\n📝 Te queda 1 pendiente (1 vencida). Para verlas: tareas',
    );
    expect(await t.say('hecho 2')).toBe('✅ 📝 A2 hecha: pagar el gas · fecha límite 10/11\n🎉 ¡No te queda ninguna pendiente!');
    expect(await t.say('hecha a1')).toBe('✅ 📝 A1 ya estaba hecha: comprar cables · fecha límite 20/12 · hecha 19/11');
    expect(await t.say('hecha A9')).toBe('⚠️ No existe la tarea A9.');
    expect(await t.say('hecha F1')).toBe('⚠️ No existe la tarea F1.');
  });

  it('una foto con «hecha A1» de pie la marca y le guarda la foto', async () => {
    await t.send('tarea arreglar la canilla');
    expect(await t.say('', photo('hecha A1'))).toContain('📎 Foto guardada en A1.');
    expect(listAttachments(t.ctx.db, 'A1')).toHaveLength(1);
    // `tareas` no crea nada: la foto pregunta de qué registro es.
    expect(await t.say('', photo('tareas'))).toContain('¿De qué registro es la foto?');
  });

  it('editar: vaciar «hecha» la vuelve a pendiente', async () => {
    await t.send('tarea comprar cables');
    await t.send('hecha A1');
    expect(await t.say('editar A1 hecha -')).toBe('✏️ 📝 A1 corregido · Hecha: 19/11 → —\ncomprar cables');
  });
});

describe('objetivos', () => {
  it('personales y de plata; «objetivos» muestra los en curso', async () => {
    expect(await t.say('objetivo correr 10 km - 31/3')).toBe('✅ 🎯 O1 guardado: Personal · correr 10 km · fecha límite 31/03');
    expect(await t.say('ahorrar 500.000 - vacaciones')).toBe(
      '✅ 🎯 O2 guardado: De plata · vacaciones · meta $ 500.000\n💡 Cuando juntes algo: sumé 50.000 - O2',
    );
    expect(await t.say('ahorrar vacaciones - 500.000')).toContain('💡 Primero va cuánto y después para qué');
    expect(await t.say('objetivos')).toBe(
      [
        '🎯 *Objetivos en curso* (2)',
        '• O1 correr 10 km · vence el 31/03',
        '• O2 vacaciones · $ 0 de $ 500.000 (0 %)',
        '_Cuando cumplas uno: cumplí O1_',
      ].join('\n'),
    );
  });

  it('sumé: al único de plata sin decir cuál; al llegar a la meta pregunta si lo marca cumplido', async () => {
    await t.send('objetivo correr 10 km');
    expect(await t.say('sumé 100')).toBe(
      '⚠️ Objetivo: no tenés objetivos de plata en curso\n\n' + (await t.say('sumé')),
    );
    await t.send('ahorrar 500.000 - vacaciones');
    expect(await t.say('ahorré 200.000')).toBe('✅ 🎯 O2 + $ 200.000: vacaciones\n🎯 $ 200.000 de $ 500.000 (40 %) · faltan $ 300.000');
    expect(await t.say('sumé 300.000 - O2')).toBe(
      '✅ 🎯 O2 + $ 300.000: vacaciones\n🎯 $ 500.000 de $ 500.000 (100 %) · ¡llegaste a la meta!\n\n🏁 ¿Lo marco como cumplido? Respondé *sí* o *no*.',
    );
    expect(await t.say('sí')).toBe('🎉 O2: ¡objetivo cumplido!');
    expect(await t.say('sumé 100 - O1')).toContain('⚠️ Objetivo: O1 es un objetivo personal: no lleva plata');
  });

  it('cumplí: lo marca y dice cuántos quedan; si ya estaba, lo dice', async () => {
    await t.send('objetivo correr 10 km');
    await t.send('objetivo leer 12 libros');
    expect(await t.say('cumplí O1')).toBe('✅ 🎯 O1 cumplido: correr 10 km\n🎉 ¡Bien ahí! Te queda 1 en curso.');
    expect(await t.say('cumplido 1')).toBe('✅ 🎯 O1 ya estaba cumplido: Personal · correr 10 km · cumplido 19/11');
    expect(await t.say('cumplí O7')).toBe('⚠️ No existe el objetivo O7.');
  });
});

describe('código en los mensajes del bot', () => {
  it('lo busca en la primera línea', () => {
    expect(codeInBotMessage('✅ 💰 F14 guardado: Gasto · $ 1.500')).toBe('F14');
    expect(codeInBotMessage('💰 *F3* · Finanzas\nTipo: Gasto')).toBe('F3');
    expect(codeInBotMessage('✏️ 💰 F2 corregido · Nota: ver F9 → —')).toBe('F2');
    expect(codeInBotMessage('📋 *Comandos*\n• *ver* F14')).toBeNull();
    expect(codeInBotMessage('MF14 y F14x')).toBeNull();
  });
});

describe('conexión con un transporte (lo que enchufa la fase 3b)', () => {
  function fakeTransport() {
    let deliver: ((message: IncomingMessage) => Promise<void>) | undefined;
    const sent: string[] = [];
    let failNext = false;
    const transport: BotTransport = {
      start: async (onMessage) => {
        deliver = onMessage;
      },
      send: async (to, reply) => {
        if (failNext) {
          failNext = false;
          throw new Error('se cortó WhatsApp');
        }
        sent.push(plain(`${to.from} ← ${reply.type === 'text' ? reply.text.split('\n')[0] : reply.caption}`));
      },
      stop: async () => {},
    };
    return {
      transport,
      sent,
      failNextSend: () => (failNext = true),
      receive: (text: string, from = GER) => deliver!({ from, text }),
    };
  }

  it('procesa los mensajes de a uno y en orden, y contesta al mismo chat', async () => {
    const fake = fakeTransport();
    await runBot(t.bot, fake.transport);
    // Llegan juntos: el «sí» tiene que procesarse después del «borrar».
    await Promise.all([fake.receive('gasté 100 - café'), fake.receive('borrar F1'), fake.receive('sí'), fake.receive('hola', OTRO)]);
    expect(fake.sent).toEqual([`${GER} ← ✅ 💰 F1 guardado: Gasto · $ 100 · café · 19/11`, `${GER} ← 🗑️ 💰 ¿Borro F1? Gasto · $ 100 · café · 19/11`, `${GER} ← 🗑️ F1 borrado.`]);
  });

  it('si falla un envío, avisa y sigue con el próximo mensaje', async () => {
    const fake = fakeTransport();
    const errors: unknown[] = [];
    await runBot(t.bot, fake.transport, (error) => errors.push(error));
    fake.failNextSend();
    await fake.receive('ayuda');
    await fake.receive('ver F1');
    expect(errors).toHaveLength(1);
    expect(fake.sent).toEqual([`${GER} ← ⚠️ No existe el registro F1.`]);
  });
});
