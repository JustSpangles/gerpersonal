import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BackupResponse } from '@ger/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBackupScheduler, foldersToDelete, photosToPrune, runBackup, type BackupManifest } from './backup.ts';
import type { DesktopConfig } from './bridge.ts';

const CONFIG: DesktopConfig = { coreUrl: 'http://nucleo:3210', apiToken: 'token-de-prueba' };
const SQLITE = Buffer.concat([Buffer.from('SQLite format 3\0', 'latin1'), Buffer.alloc(100, 7)]);
/** 04/12/2026 10:00 en Buenos Aires. */
const DIA = new Date('2026-12-04T13:00:00Z');
const otroDia = (dias: number) => new Date(DIA.getTime() + dias * 86_400_000);

/** Un núcleo de mentira: la base, las fotos y lo que le piden. */
class FakeCore {
  db: Buffer = SQLITE;
  fotos = new Map<string, Buffer>();
  requests: string[] = [];
  offline = false;
  token = CONFIG.apiToken;
  /** Pedidos que responden un error: ruta → código. */
  failures = new Map<string, number>();
  /** Fotos que la lista nombra pero ya no están (se borraron entre la lista y el pedido). */
  vanished = new Set<string>();
  extraList: BackupResponse['fotos'] = [];

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (this.offline) throw new TypeError('fetch failed');
    const path = String(input).replace(CONFIG.coreUrl, '');
    this.requests.push(path);
    const auth = new Headers(init?.headers).get('authorization');
    if (auth !== `Bearer ${this.token}`) return Response.json({ error: 'Token inválido o ausente' }, { status: 401 });
    const failure = this.failures.get(path);
    if (failure) return Response.json({ error: 'falla' }, { status: failure });

    if (path === '/backup/app.db') return new Response(new Uint8Array(this.db));
    if (path === '/backup') {
      const fotos = [...this.fotos].map(([archivo, data]) => ({ archivo, bytes: data.length }));
      return Response.json({ version: '9.9.9', fotos: [...fotos, ...this.extraList] } satisfies BackupResponse);
    }
    const archivo = decodeURIComponent(path.replace('/backup/media/', ''));
    const foto = this.fotos.get(archivo);
    if (path.startsWith('/backup/media/') && foto && !this.vanished.has(archivo)) return new Response(new Uint8Array(foto));
    return Response.json({ error: 'No existe' }, { status: 404 });
  };

  /** Fotos que se pidieron en el último respaldo. */
  photoRequests(): string[] {
    return this.requests.filter((path) => path.startsWith('/backup/media/')).map((path) => decodeURIComponent(path.slice(14)));
  }
}

let dir: string;
let core: FakeCore;

beforeEach(() => {
  dir = join(tmpdir(), `ger-test-respaldos-${randomUUID()}`);
  core = new FakeCore();
  core.fotos.set('2026-11/F1_2026-11-19_13-30.jpg', Buffer.from('foto uno'));
  core.fotos.set('2026-12/G4_2026-12-01_09-00.png', Buffer.from('foto dos!'));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const backup = (now = DIA, force = false) => runBackup({ dir, config: CONFIG, now, force, fetch: core.fetch });
const manifest = (fecha: string): BackupManifest => JSON.parse(readFileSync(join(dir, fecha, 'respaldo.json'), 'utf8'));
const days = () => readdirSync(dir).filter((name) => /^\d{4}-\d{2}-\d{2}$/.test(name)).sort();
const mediaFile = (archivo: string) => join(dir, 'media', ...archivo.split('/'));

describe('qué carpetas borrar', () => {
  const day = (n: number, complete = true) => ({ name: `2026-10-${String(n).padStart(2, '0')}`, complete });

  it('conserva los últimos 30 respaldos terminados y borra los más viejos', () => {
    const all = Array.from({ length: 31 }, (_, i) => day(i + 1));
    expect(foldersToDelete(all, '2026-10-31')).toEqual(['2026-10-01']);
    expect(foldersToDelete(all.slice(1), '2026-10-31')).toEqual([]);
    expect(foldersToDelete(all, '2026-10-31', 28)).toEqual(['2026-10-01', '2026-10-02', '2026-10-03']);
  });

  it('borra los que no terminaron, salvo el de hoy (se está haciendo o se reintenta)', () => {
    expect(foldersToDelete([day(1), day(2, false), day(3, false)], '2026-10-03')).toEqual(['2026-10-02']);
  });

  it('los que no terminaron no cuentan entre los 30', () => {
    const all = [...Array.from({ length: 30 }, (_, i) => day(i + 1)), day(31, false)];
    expect(foldersToDelete(all, '2026-10-31')).toEqual([]);
  });
});

describe('qué fotos borrar', () => {
  it('las que ya no nombra ningún respaldo guardado, y las que quedaron a medio bajar', () => {
    const files = ['2026-11/a.jpg', '2026-11/b.jpg', '2026-12/c.jpg', '2026-12/d.jpg.parcial'];
    expect(photosToPrune(files, [['2026-11/a.jpg'], ['2026-11/a.jpg', '2026-12/c.jpg']])).toEqual(['2026-11/b.jpg', '2026-12/d.jpg.parcial']);
  });

  it('sin ningún respaldo guardado no borra nada', () => {
    expect(photosToPrune(['2026-11/a.jpg'], [])).toEqual([]);
  });
});

describe('respaldo diario', () => {
  it('guarda la base del día, las fotos y al final respaldo.json', async () => {
    const result = await backup();
    expect(result).toEqual({ hecho: true, manifest: expect.any(Object) });

    expect(readFileSync(join(dir, '2026-12-04', 'app.db'))).toEqual(SQLITE);
    expect(readFileSync(mediaFile('2026-11/F1_2026-11-19_13-30.jpg'), 'utf8')).toBe('foto uno');
    expect(readFileSync(mediaFile('2026-12/G4_2026-12-01_09-00.png'), 'utf8')).toBe('foto dos!');
    expect(manifest('2026-12-04')).toEqual({
      fecha: '2026-12-04',
      creado: '2026-12-04T13:00:00.000Z',
      version: '9.9.9',
      fotos: ['2026-11/F1_2026-11-19_13-30.jpg', '2026-12/G4_2026-12-01_09-00.png'],
      fotosNuevas: 2,
    });
    // Nada a medio bajar.
    expect(readdirSync(join(dir, '2026-12-04')).sort()).toEqual(['app.db', 'respaldo.json']);
  });

  it('pide la base antes que la lista de fotos', async () => {
    await backup();
    expect(core.requests.slice(0, 2)).toEqual(['/backup/app.db', '/backup']);
  });

  it('una vez por día: si el de hoy ya está, no pide nada', async () => {
    await backup();
    core.requests = [];
    expect(await backup(otroDia(0.4))).toEqual({ hecho: false });
    expect(core.requests).toEqual([]);
  });

  it('"hacer ahora" lo rehace aunque ya esté el de hoy, sin volver a bajar las fotos', async () => {
    await backup();
    core.db = Buffer.concat([SQLITE, Buffer.from('cambio')]);
    core.requests = [];
    expect((await backup(otroDia(0.1), true)).hecho).toBe(true);
    expect(readFileSync(join(dir, '2026-12-04', 'app.db'))).toEqual(core.db);
    expect(core.photoRequests()).toEqual([]);
    expect(manifest('2026-12-04').fotosNuevas).toBe(0);
  });

  it('al otro día baja solo las fotos nuevas', async () => {
    await backup();
    core.fotos.set('2026-12/F9_2026-12-05_08-00.jpg', Buffer.from('nueva'));
    core.requests = [];

    await backup(otroDia(1));
    expect(core.photoRequests()).toEqual(['2026-12/F9_2026-12-05_08-00.jpg']);
    expect(days()).toEqual(['2026-12-04', '2026-12-05']);
    expect(manifest('2026-12-05').fotosNuevas).toBe(1);
    expect(manifest('2026-12-05').fotos).toHaveLength(3);
  });

  it('una foto con el mismo nombre pero otro tamaño se vuelve a bajar', async () => {
    await backup();
    core.fotos.set('2026-11/F1_2026-11-19_13-30.jpg', Buffer.from('otra foto, más larga'));
    core.requests = [];
    await backup(otroDia(1));
    expect(core.photoRequests()).toEqual(['2026-11/F1_2026-11-19_13-30.jpg']);
    expect(readFileSync(mediaFile('2026-11/F1_2026-11-19_13-30.jpg'), 'utf8')).toBe('otra foto, más larga');
  });

  it('conserva los últimos 30 y borra las fotos que ya no nombra ninguno', async () => {
    await backup();
    core.fotos.delete('2026-11/F1_2026-11-19_13-30.jpg'); // se borró en el núcleo
    // 29 días más, ya sin esa foto (armados a mano: hacer 29 respaldos de verdad es lento).
    for (let i = 1; i <= 29; i++) {
      const fecha = new Date(otroDia(i).getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
      mkdirSync(join(dir, fecha));
      writeFileSync(join(dir, fecha, 'app.db'), SQLITE);
      const fotos = ['2026-12/G4_2026-12-01_09-00.png'];
      writeFileSync(join(dir, fecha, 'respaldo.json'), JSON.stringify({ ...manifest('2026-12-04'), fecha, fotos } satisfies BackupManifest));
    }
    // Todavía la nombra el respaldo del primer día.
    expect(existsSync(mediaFile('2026-11/F1_2026-11-19_13-30.jpg'))).toBe(true);
    expect(days()).toHaveLength(30);

    await backup(otroDia(30));
    expect(days()).toHaveLength(30);
    expect(days()[0]).toBe('2026-12-05');
    expect(existsSync(mediaFile('2026-11/F1_2026-11-19_13-30.jpg'))).toBe(false);
    expect(existsSync(mediaFile('2026-12/G4_2026-12-01_09-00.png'))).toBe(true);
  });

  it('borra los intentos viejos que no terminaron, y nunca lo que no es un respaldo', async () => {
    mkdirSync(join(dir, '2026-12-01'), { recursive: true });
    writeFileSync(join(dir, '2026-12-01', 'app.db'), 'a medias');
    mkdirSync(join(dir, 'mis cosas'));
    writeFileSync(join(dir, 'mis cosas', 'nota.txt'), 'no tocar');
    writeFileSync(join(dir, 'LEEME.txt'), 'no tocar');

    await backup();
    expect(days()).toEqual(['2026-12-04']);
    expect(readFileSync(join(dir, 'mis cosas', 'nota.txt'), 'utf8')).toBe('no tocar');
    expect(existsSync(join(dir, 'LEEME.txt'))).toBe(true);
  });

  it('una foto que se borró mientras tanto no frena el respaldo', async () => {
    core.vanished.add('2026-12/G4_2026-12-01_09-00.png');
    await backup();
    expect(manifest('2026-12-04').fotos).toEqual(['2026-11/F1_2026-11-19_13-30.jpg']);
    expect(existsSync(mediaFile('2026-12/G4_2026-12-01_09-00.png'))).toBe(false);
  });

  it('no escribe nada fuera de la carpeta, aunque la lista traiga rutas raras', async () => {
    core.extraList = [
      { archivo: '../afuera.jpg', bytes: 3 },
      { archivo: '2026-12/..\\..\\afuera.jpg', bytes: 3 },
      { archivo: 'C:/Windows/afuera.jpg', bytes: 3 },
      { archivo: '/etc/afuera', bytes: 3 },
    ];
    await backup();
    expect(core.photoRequests()).toHaveLength(2);
    expect(manifest('2026-12-04').fotos).toHaveLength(2);
    expect(readdirSync(dir).sort()).toEqual(['2026-12-04', 'media']);
  });

  describe('si algo falla, no queda como hecho (y se reintenta)', () => {
    const expectNotDone = () => expect(existsSync(join(dir, '2026-12-04', 'respaldo.json'))).toBe(false);

    it('núcleo apagado o sin red', async () => {
      core.offline = true;
      await expect(backup()).rejects.toThrow('No se pudo conectar con el núcleo en http://nucleo:3210');
      expectNotDone();
    });

    it('token que no coincide', async () => {
      core.token = 'otro';
      await expect(backup()).rejects.toThrow('El token no coincide con el del núcleo');
      expectNotDone();
    });

    it('el núcleo responde con error', async () => {
      core.failures.set('/backup', 500);
      await expect(backup()).rejects.toThrow('El núcleo respondió 500');
      expectNotDone();
    });

    it('la copia de la base no es de SQLite', async () => {
      core.db = Buffer.from('<html>no soy una base</html>');
      await expect(backup()).rejects.toThrow('La copia de la base que mandó el núcleo no es válida');
      expectNotDone();
      expect(existsSync(join(dir, '2026-12-04', 'app.db'))).toBe(false);
    });

    it('falla una foto: las que ya bajó quedan y el reintento sigue desde ahí', async () => {
      core.failures.set('/backup/media/2026-12/G4_2026-12-01_09-00.png', 500);
      await expect(backup()).rejects.toThrow('El núcleo respondió 500');
      expectNotDone();

      core.failures.clear();
      core.requests = [];
      await backup(otroDia(0.1));
      expect(core.photoRequests()).toEqual(['2026-12/G4_2026-12-01_09-00.png']);
      expect(manifest('2026-12-04').fotos).toHaveLength(2);
    });

    it('si falla al rehacerlo, el de hoy deja de contar como hecho', async () => {
      await backup();
      core.offline = true;
      await expect(backup(otroDia(0.1), true)).rejects.toThrow('No se pudo conectar');
      expectNotDone();
      // La base de antes sigue entera.
      expect(readFileSync(join(dir, '2026-12-04', 'app.db'))).toEqual(SQLITE);
    });
  });
});

describe('estado del respaldo (Ajustes)', () => {
  let config: DesktopConfig;
  let now: Date;
  const scheduler = () => createBackupScheduler({ dir, getConfig: async () => config, fetch: core.fetch, now: () => now });

  beforeEach(() => {
    config = { ...CONFIG };
    now = DIA;
  });

  it('sin token no intenta nada', async () => {
    config = { ...CONFIG, apiToken: '' };
    const backups = scheduler();
    expect(await backups.ensure()).toEqual({ dir, ultimo: null, copias: 0, estado: 'sin-configurar' });
    expect(core.requests).toEqual([]);
  });

  it('pendiente → listo; al otro día vuelve a estar pendiente', async () => {
    const backups = scheduler();
    expect((await backups.status()).estado).toBe('pendiente');

    expect(await backups.ensure()).toEqual({
      dir,
      ultimo: { fecha: '2026-12-04', creado: '2026-12-04T13:00:00.000Z', fotos: 2 },
      copias: 1,
      estado: 'listo',
    });

    now = otroDia(1);
    expect((await backups.status()).estado).toBe('pendiente');
    expect((await backups.ensure()).copias).toBe(2);
  });

  it('si falla, dice por qué; cuando anda, se borra el error', async () => {
    const backups = scheduler();
    core.offline = true;
    expect(await backups.ensure()).toMatchObject({ estado: 'error', error: 'No se pudo conectar con el núcleo en http://nucleo:3210' });

    core.offline = false;
    const status = await backups.ensure();
    expect(status.estado).toBe('listo');
    expect(status.error).toBeUndefined();
  });

  it('mientras se hace, dice "haciendo", y dos pedidos juntos hacen uno solo', async () => {
    const backups = scheduler();
    const first = backups.ensure();
    expect((await backups.status()).estado).toBe('haciendo');
    await Promise.all([first, backups.runNow()]);
    expect(core.requests.filter((path) => path === '/backup/app.db')).toHaveLength(1);
  });

  it('"hacer ahora" lo rehace aunque ya esté', async () => {
    const backups = scheduler();
    await backups.ensure();
    await backups.runNow();
    expect(core.requests.filter((path) => path === '/backup/app.db')).toHaveLength(2);
  });
});
