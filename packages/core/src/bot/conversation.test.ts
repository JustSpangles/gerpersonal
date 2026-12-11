import { relative } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { listEventos } from '../areas/calendario/service.ts';
import { listMovimientos } from '../areas/finanzas/service.ts';
import { listEjercicios, listPesos, listProgreso } from '../areas/gimnasio/service.ts';
import { listObjetivos } from '../areas/objetivos/service.ts';
import { listTareas } from '../areas/tareas/service.ts';
import { listClientes, listHerramientas, listProcedimientos, listTrabajos } from '../areas/trabajo/service.ts';
import { listAttachments } from '../records/service.ts';
import { createTestBot, JPG, MP4_VIDEO, OTRO, plain, TEST_NOW } from './testing.ts';
import type { IncomingMessage, OutgoingMessage } from './types.ts';

/**
 * Conversación de ejemplo: le manda al bot una charla entera y anota las
 * respuestas reales en `conversacion-ejemplo.md`, para que Ger las lea.
 * Si cambia alguna respuesta, este test falla; para aceptar el cambio:
 * `npx vitest run -u`.
 */

const t = createTestBot();
afterAll(() => t.cleanup());

const lines: string[] = [
  '# Conversación de ejemplo con el bot',
  '',
  'Son las respuestas **reales** del bot. Este archivo lo arma `conversation.test.ts` mandándole cada mensaje',
  'al bot, sin WhatsApp de por medio. Si cambia alguna respuesta, el test falla; para aceptar el cambio:',
  '`npx vitest run -u`.',
  '',
  `La charla es el jueves 19/11/2026 desde las 13:30 (un minuto entre mensaje y mensaje) y la base arranca vacía.`,
  'En WhatsApp, `*así*` se ve en **negrita** y `_así_` en _cursiva_.',
];

const section = (title: string) => lines.push('', `## ${title}`);

const quote = (text: string) => {
  const first = plain(text.split('\n')[0] ?? '');
  return first.length > 40 ? `${first.slice(0, 39)}…` : first;
};

function render(reply: OutgoingMessage): string {
  if (reply.type === 'text') return plain(reply.text);
  const file = relative(t.ctx.media.dir, reply.path).replaceAll('\\', '/');
  const icon = reply.type === 'video' ? '🎬 [video' : '📷 [foto';
  return `${icon} ${file}]${reply.caption ? ` ${reply.caption}` : ''}`;
}

/** Manda un mensaje, anota la charla y devuelve las respuestas. */
async function send(text: string, extra: Partial<IncomingMessage> = {}, who = 'Ger'): Promise<OutgoingMessage[]> {
  const replies = await t.send(text, extra);
  t.clock.now = new Date(t.clock.now.getTime() + 60_000);

  let said = text === '' ? '' : `\`${text}\``;
  if (extra.photo || extra.video) {
    const quoted = extra.quoted ? ` respondiendo a «${quote(extra.quoted.text)}»` : '';
    said = `${extra.video ? '🎬 _video_' : '📷 _foto_'}${text ? ` con el pie ${said}` : ''}${quoted}`;
  } else if (text === '') said = '🎤 _audio_';

  lines.push('', `**${who}:** ${said}`, '');
  if (replies.length === 0) lines.push('_(no hay respuesta: ese número no está en la lista blanca)_');
  for (const reply of replies) lines.push('```', render(reply), '```');
  return replies;
}

const textOf = (replies: OutgoingMessage[]) => (replies[0]?.type === 'text' ? replies[0].text : '');

it('conversación de ejemplo (ver conversacion-ejemplo.md)', async () => {
  expect(t.clock.now).toEqual(TEST_NOW);

  section('Qué sabe hacer');
  await send('ayuda');

  section('Anotar gastos e ingresos');
  await send('gasté');
  const almuerzo = await send('gasté 1.500 - comida - almuerzo con Juan - ayer');
  await send('Cobré 350.000 - sueldo');
  await send('pagué 12.000,50 - Luz - - 15/11');

  section('Cuando algo está mal');
  await send('gasté mil - comida');
  await send('gasté 2500');
  await send('gaste 800 - café - - el lunes');

  section('Fotos');
  await send('', { photo: JPG, quoted: { text: textOf(almuerzo), fromBot: true } });
  await send('F3', { photo: JPG });
  await send('gasté 8.900 - super - compra semanal', { photo: JPG });
  await send('', { photo: JPG });

  section('Ver, corregir y borrar');
  await send('ver F1');
  await send('editar F1 monto - 1.800');
  await send('editar F3 nota - factura de octubre');
  await send('editar F1 color - rojo');
  await send('borrar F2');
  await send('sí');
  await send('borrar F4');
  await send('gasté 300 - café');
  await send('ver F2');

  section('La fecha en el lugar de la nota, y las cuotas');
  await send('gasté 1.200 - kiosco - ayer');
  await send('gasté 25.000 - mercado crédito cuota 1 de 3');
  await send('gasté 25.000 - Mercado Credito cuota 2');
  await send('gasté 25.000 - mercado crédito cuota 3 - última!');
  await send('gasté 40.000 - celular cuota 4');
  await send('editar F10 cuota - 4 de 12');
  await send('ver F8');
  await send('gasté 100 - cuota 2');

  section('Gimnasio');
  await send('hice');
  await send('hice press banca - 3x10 - 60');
  await send('hice press banca - 10/8/6 - 60/62,5/65');
  await send('hice dominadas - 3x8');
  await send('hice sentadilla - 3 - 10 - 80');
  await send('peso 80,5');
  await send('progreso perfil');
  await send('progreso perfil', { photo: JPG });
  await send('ver G2');
  await send('hice sentadilla - 3x8 - 80 - 9 - la última no salió - ayer');
  await send('hice dominadas - 3x8 - - 7');

  section('Calendario');
  await send('agendar');
  await send('agendar - 19/12 - 21:30 - cenar con papá - acordate de comprar papas');
  await send('7');
  await send('agendar 24/12 - comprar regalos');
  await send('no');
  await send('agendar 31/12 - 23:00 - brindis');
  await send('gasté 500 - kiosco');
  await send('ver E1');

  section('Tareas');
  await send('tarea');
  await send('tarea comprar cables - 20/12');
  await send('tarea llamar al plomero - mañana - por la pérdida del baño');
  await send('tarea ordenar el taller');
  await send('tarea pagar el gas - 15/11/26');
  await send('tareas');
  await send('hecha A1');
  await send('hecha A1');
  await send('tareas de la casa');

  section('Objetivos');
  await send('objetivo correr 10 km - 31/3');
  await send('ahorrar 500.000 - vacaciones en Bariloche - 31/1');
  await send('sumé 150.000');
  await send('ahorrar 2.000.000 - auto');
  await send('sumé 50.000');
  await send('ahorré 350.000 - O2');
  await send('sí');
  await send('cumplí O1');
  await send('objetivos');

  section('Trabajo (gasista)');
  await send('trabajo');
  const flexible = await send('hice un trabajo cambio de flexible - Juan Gómez - pérdida en la cocina');
  await send('', { video: MP4_VIDEO, quoted: { text: textOf(flexible), fromBot: true } });
  await send('T2', { photo: JPG });
  await send('cliente Ana - Pérez - Mitre 1234 - 11 5555-1234 - tiene el calefón en el lavadero');
  await send('trabajo instalación de calefactor - ayer - Pérez - quedó andando');
  await send('trabajo revisión anual - Gómez');
  await send('trabajos');
  await send('clientes gómez');
  await send('ver T1');
  await send('ver T2');
  await send('me falta detector de fugas - buscar pérdidas');
  await send('herramienta llave Stillson - cañerías y uniones');
  await send('herramienta Detector de Fugas');
  await send('herramientas');
  await send('conseguí detector');
  await send('procedimiento purgar un calefactor - con el piloto apagado');
  await send('editar T8 pasos - 1. cerrar la llave de paso\n2. sacar el frente\n3. purgar hasta que salga gas');
  await send('ver T8');
  await send('procedimientos');

  section('Otras cosas');
  await send('hola!');
  await send('');
  await send('ayuda', { from: OTRO }, 'Otro número');

  // Lo que quedó guardado, por si el texto engaña.
  expect(listMovimientos(t.ctx.db).map((m) => m.code).sort()).toEqual(['F1', 'F10', 'F11', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9']);
  expect(listEventos(t.ctx.db).map((e) => [e.code, e.fecha, e.hora, e.titulo, e.mensaje, e.aviso])).toEqual([
    ['E1', '2026-12-19', '21:30', 'cenar con papá', 'acordate de comprar papas', '7'],
    ['E2', '2026-12-24', null, 'comprar regalos', null, 'no'],
    ['E3', '2026-12-31', '23:00', 'brindis', null, 'no'],
  ]);
  const porCodigo = new Map(listMovimientos(t.ctx.db).map((m) => [m.code, m]));
  expect(porCodigo.get('F6')).toMatchObject({ categoria: 'kiosco', nota: null, fecha: '2026-11-18' });
  expect(['F7', 'F8', 'F9', 'F10'].map((code) => porCodigo.get(code)).map((m) => [m?.categoria, m?.cuota, m?.cuotas])).toEqual([
    ['mercado crédito', 1, 3],
    ['mercado crédito', 2, 3],
    ['mercado crédito', 3, 3],
    ['celular', 4, 12],
  ]);
  expect(['F1', 'F3', 'F4'].map((code) => listAttachments(t.ctx.db, code).length)).toEqual([1, 1, 1]);
  expect(listEjercicios(t.ctx.db).map((e) => [e.code, e.dificultad, e.nota])).toEqual([
    ['G7', 7, null],
    ['G3', null, null],
    ['G2', null, null],
    ['G1', null, null],
    ['G6', 9, 'la última no salió'],
  ]);
  expect(listPesos(t.ctx.db).map((p) => p.code)).toEqual(['G4']);
  expect(listProgreso(t.ctx.db).map((p) => [p.code, p.fotos.length])).toEqual([['G5', 1]]);
  const tareas = listTareas(t.ctx.db);
  expect(tareas.pendientes.map((a) => [a.code, a.titulo, a.limite, a.nota])).toEqual([
    ['A4', 'pagar el gas', '2026-11-15', null],
    ['A2', 'llamar al plomero', '2026-11-20', 'por la pérdida del baño'],
    ['A3', 'ordenar el taller', null, null],
  ]);
  expect(tareas.hechas.map((a) => [a.code, a.hecha])).toEqual([['A1', '2026-11-19']]);
  const objetivos = listObjetivos(t.ctx.db);
  expect(objetivos.enCurso.map((o) => [o.code, o.tipo, o.meta, o.progreso])).toEqual([['O3', 'plata', 200000000, 0]]);
  // El último que se cumplió, primero.
  expect(objetivos.cumplidos.map((o) => [o.code, o.progreso, o.cumplido])).toEqual([
    ['O1', 0, '2026-11-19'],
    ['O2', 50000000, '2026-11-19'],
  ]);
  expect(listTrabajos(t.ctx.db).map((w) => [w.code, w.fecha, w.trabajo, w.clienteCode, w.fotos.map((f) => f.mime)])).toEqual([
    ['T5', '2026-11-19', 'revisión anual', 'T1', []],
    ['T2', '2026-11-19', 'cambio de flexible', 'T1', ['video/mp4', 'image/jpeg']],
    ['T4', '2026-11-18', 'instalación de calefactor', 'T3', []],
  ]);
  expect(listClientes(t.ctx.db).map((c) => [c.code, c.nombre, c.apellido, c.trabajos])).toEqual([
    ['T1', 'Juan', 'Gómez', 2],
    ['T3', 'Ana', 'Pérez', 1],
  ]);
  const herramientas = listHerramientas(t.ctx.db);
  expect([herramientas.tengo.map((h) => h.code), herramientas.faltan.map((h) => h.code)]).toEqual([['T6', 'T7'], []]);
  expect(listProcedimientos(t.ctx.db).map((p) => [p.code, p.pasos])).toEqual([
    ['T8', 'cerrar la llave de paso\nsacar el frente\npurgar hasta que salga gas'],
  ]);
  expect(t.errors).toEqual([]);

  await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./conversacion-ejemplo.md');
});
