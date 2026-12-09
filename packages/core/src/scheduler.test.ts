import { describe, expect, it } from 'vitest';
import { createEvento } from './areas/calendario/service.ts';
import { createTestDb } from './db/testing.ts';
import { loadAvisos, runAvisos } from './scheduler.ts';

const NOW = new Date('2026-11-19T15:00:00Z');

describe('planificador de avisos', () => {
  it('descubre avisos.ts de las áreas', async () => {
    expect([...(await loadAvisos()).keys()]).toEqual(['calendario']);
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
