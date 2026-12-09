import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILD_OUTPUTS, buildDesktop, findBuildCli, needsBuild } from './actualizar.ts';

let root: string;
let desktop: string;

/** Un archivo con su fecha de modificación (en segundos desde una base). */
function file(path: string, seconds: number) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, 'x');
  const when = new Date(Date.UTC(2026, 11, 9, 12, 0, seconds));
  utimesSync(path, when, when);
  // La carpeta también tiene fecha: que no sea más nueva que el archivo.
  utimesSync(dirname(path), when, when);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ger-actualizar-'));
  desktop = join(root, 'packages', 'desktop');
  file(join(desktop, 'src', 'App.tsx'), 0);
  file(join(desktop, 'electron', 'main.ts'), 0);
  file(join(root, 'packages', 'shared', 'src', 'fields.ts'), 0);
  for (const output of BUILD_OUTPUTS) file(join(desktop, output), 10);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('needsBuild', () => {
  it('no compila si lo compilado es más nuevo que el código', () => {
    expect(needsBuild(desktop)).toBe(false);
  });

  it('compila si falta algo de lo compilado', () => {
    rmSync(join(desktop, 'out', 'renderer'), { recursive: true });
    expect(needsBuild(desktop)).toBe(true);
  });

  it('compila si cambió la interfaz, el proceso principal o shared', () => {
    file(join(desktop, 'src', 'screens', 'Nueva.tsx'), 20);
    expect(needsBuild(desktop)).toBe(true);
  });

  it('compila si cambió shared', () => {
    file(join(root, 'packages', 'shared', 'src', 'fields.ts'), 20);
    expect(needsBuild(desktop)).toBe(true);
  });

  it('compila si se borró un archivo (cambia la fecha de su carpeta)', () => {
    const later = new Date(Date.UTC(2026, 11, 9, 12, 0, 20));
    utimesSync(join(desktop, 'electron'), later, later);
    expect(needsBuild(desktop)).toBe(true);
  });

  it('no mira node_modules', () => {
    file(join(desktop, 'src', 'node_modules', 'algo', 'index.js'), 20);
    utimesSync(join(desktop, 'src'), new Date(Date.UTC(2026, 11, 9, 12, 0, 0)), new Date(Date.UTC(2026, 11, 9, 12, 0, 0)));
    expect(needsBuild(desktop)).toBe(false);
  });

  it('se toma la parte más vieja de lo compilado', () => {
    file(join(desktop, 'electron', 'main.ts'), 15);
    file(join(desktop, 'out/main/index.js'), 30);
    expect(needsBuild(desktop)).toBe(true);
  });
});

describe('buildDesktop', () => {
  it('busca electron-vite en el paquete y en la raíz', () => {
    expect(findBuildCli(desktop)).toBeUndefined();
    file(join(root, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'), 0);
    expect(findBuildCli(desktop)).toBe(join(root, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'));
  });

  it('sin electron-vite no compila y lo dice', async () => {
    let log = '';
    expect(await buildDesktop(desktop, (text) => (log += text))).toBe(false);
    expect(log).toContain('npm install');
  });

  it('corre electron-vite build con el Node que le pasan y devuelve si salió bien', async () => {
    const cli = join(root, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js');
    mkdirSync(dirname(cli), { recursive: true });
    writeFileSync(cli, "console.log('args:', process.argv.slice(2).join(' '), process.env.ELECTRON_RUN_AS_NODE); process.exit(process.cwd().endsWith('desktop') ? 0 : 3);");
    let log = '';
    expect(await buildDesktop(desktop, (text) => (log += text), process.execPath)).toBe(true);
    expect(log).toContain('args: build 1');

    writeFileSync(cli, "console.error('se rompió'); process.exit(1);");
    log = '';
    expect(await buildDesktop(desktop, (text) => (log += text), process.execPath)).toBe(false);
    expect(log).toContain('se rompió');
  });
});
