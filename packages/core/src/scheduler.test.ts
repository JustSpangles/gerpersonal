import { describe, expect, it } from 'vitest';
import { createEvento } from './areas/calendario/service.ts';
import { createObjetivo } from './areas/objetivos/service.ts';
import { createTarea, marcarHecha } from './areas/tareas/service.ts';
import { createTestDb } from './db/testing.ts';
import { loadAvisos, pendientes, runAvisos } from './scheduler.ts';

const NOW = new Date('2026-11-19T15:00:00Z');
/** Un momento en hora de Argentina (UTC−3). */
const at = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-03:00`);
/** Los montos llevan un espacio duro después de `$`. */
const plain = (text: string) => text.replaceAll(' ', ' ');

describe('planificador de avisos', () => {
  it('descubre avisos.ts de las áreas, en el orden del menú', async () => {
    expect([...(await loadAvisos()).keys()]).toEqual(['calendario', 'tareas', 'objetivos']);
  });

  it('manda lo pendiente y lo marca; si falla el envío, no lo marca y se reintenta', async () => {
    const db = createTestDb();
    const avisos = await loadAvisos();
    createEvento(db, { fecha: '2026-12-19', titulo: 'cena', aviso: '3' }, NOW);
    const cuando = new Date('2026-12-16T12:00:00Z'); // 09:00 en Argentina

    await expect(runAvisos({ db, avisos, now: cuando, notify: () => Promise.reject(new Error('sin WhatsApp')) })).rejects.toThrow();

    const mandados: string[] = [];
    const notify = async (texto: string) => {
      mandados.push(texto);
    };
    expect(await runAvisos({ db, avisos, now: cuando, notify })).toBe(1);
    expect(mandados).toEqual(['🔔 En 3 días (sábado 19/12): cena']);
    expect(await runAvisos({ db, avisos, now: cuando, notify })).toBe(0);
  });
});

describe('resumen de la mañana', () => {
  const textos = async (db: ReturnType<typeof createTestDb>, now: Date) => pendientes(db, await loadAvisos(), now).map((a) => plain(a.texto));
  const mandar = async (db: ReturnType<typeof createTestDb>, now: Date) =>
    pendientes(db, await loadAvisos(), now).map((a) => {
      a.marcar();
      return plain(a.texto);
    });

  it('desde las 7, una vez por día, solo si hoy hay algo', async () => {
    const db = createTestDb();
    expect(await mandar(db, at('2026-12-18', '07:00'))).toEqual([]);
    createEvento(db, { fecha: '2026-12-19', hora: '21:30', titulo: 'cenar con papá', mensaje: 'acordate de comprar papas' }, NOW);
    createEvento(db, { fecha: '2026-12-19', titulo: 'pagar la luz' }, NOW);
    expect(await textos(db, at('2026-12-19', '06:59'))).toEqual([]);
    expect(await mandar(db, at('2026-12-19', '07:00'))).toEqual([
      '☀️ ¡Buen día! Hoy, sábado 19/12:\n• pagar la luz\n• 21:30 cenar con papá\n  💬 acordate de comprar papas',
    ]);
    expect(await textos(db, at('2026-12-19', '07:01'))).toEqual([]);
  });

  it('junta lo de cada área: eventos, tareas que vencen hoy (pendientes) y objetivos con fecha límite hoy', async () => {
    const db = createTestDb();
    createEvento(db, { fecha: '2026-12-19', titulo: 'pagar la luz' }, NOW);
    createTarea(db, { titulo: 'comprar cables', limite: '2026-12-19' }, NOW);
    createTarea(db, { titulo: 'ya hecha', limite: '2026-12-19' }, NOW);
    createTarea(db, { titulo: 'otro día', limite: '2026-12-20' }, NOW);
    marcarHecha(db, 'A2', NOW);
    createObjetivo(db, { tipo: 'plata', titulo: 'regalos', meta: 10000000, progreso: 2500000, limite: '2026-12-19' }, NOW);
    expect(await mandar(db, at('2026-12-19', '08:15'))).toEqual([
      [
        '☀️ ¡Buen día! Hoy, sábado 19/12:',
        '• pagar la luz',
        '',
        '📝 Tarea que vence hoy:',
        '• A1 comprar cables',
        '',
        '🎯 Objetivo con fecha límite hoy:',
        '• O1 regalos · $ 25.000 de $ 100.000 (25 %) · faltan $ 75.000',
      ].join('\n'),
    ]);
  });

  it('sin eventos, con una tarea que vence hoy, también se manda', async () => {
    const db = createTestDb();
    createTarea(db, { titulo: 'renovar el registro', limite: '2026-12-19' }, NOW);
    createTarea(db, { titulo: 'pagar el gas', limite: '2026-12-19' }, NOW);
    expect(await mandar(db, at('2026-12-19', '07:00'))).toEqual([
      '☀️ ¡Buen día! Hoy, sábado 19/12:\n📝 Tareas que vencen hoy:\n• A1 renovar el registro\n• A2 pagar el gas',
    ]);
  });
});
