import { spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * El acceso directo abre lo compilado (`packages/desktop/out/`), no el código. Si el
 * código cambió después de compilar (una actualización), al abrir hay que volver a
 * compilar: estas funciones dicen si hace falta y lo hacen. Sin Electron adentro, así
 * se prueban con Vitest; la ventanita de "Actualizando…" está en `main.ts`.
 */

/** Lo que entra en lo compilado, relativo a `packages/desktop`. */
export const BUILD_SOURCES = ['src', 'electron', 'index.html', 'electron.vite.config.ts', 'vite.config.ts', 'package.json', '../shared/src'];
/** Lo que deja `electron-vite build`. */
export const BUILD_OUTPUTS = ['out/main/index.js', 'out/preload/index.js', 'out/renderer/index.html'];

/** El cambio más nuevo adentro de `path` (archivos y carpetas: borrar un archivo cambia su carpeta). */
function newestChange(path: string): number {
  let stat;
  try {
    stat = statSync(path);
  } catch {
    return 0;
  }
  if (!stat.isDirectory()) return stat.mtimeMs;
  let newest = stat.mtimeMs;
  for (const entry of readdirSync(path)) {
    if (entry !== 'node_modules') newest = Math.max(newest, newestChange(join(path, entry)));
  }
  return newest;
}

/** Hay que compilar si falta algo de lo compilado o si el código es más nuevo. */
export function needsBuild(desktopDir: string): boolean {
  let built = Infinity;
  for (const output of BUILD_OUTPUTS) {
    try {
      built = Math.min(built, statSync(join(desktopDir, output)).mtimeMs);
    } catch {
      return true;
    }
  }
  return BUILD_SOURCES.some((source) => newestChange(join(desktopDir, source)) > built);
}

/** `electron-vite` puede estar en el `node_modules` del paquete o en el de la raíz (workspaces). */
export function findBuildCli(desktopDir: string): string | undefined {
  return [desktopDir, join(desktopDir, '..', '..')]
    .map((dir) => join(dir, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'))
    .find((cli) => existsSync(cli));
}

/**
 * Compila con `electron-vite build`, usando el mismo Electron como Node (no depende de
 * que Node esté en el PATH). Devuelve si salió bien; `log` recibe todo lo que escribe.
 */
export function buildDesktop(desktopDir: string, log: (text: string) => void, runtime = process.execPath): Promise<boolean> {
  const cli = findBuildCli(desktopDir);
  if (!cli) {
    log('No encontré electron-vite en node_modules (¿falta npm install?).\n');
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    delete env.ELECTRON_RENDERER_URL;
    const child = spawn(runtime, [cli, 'build'], { cwd: desktopDir, env, windowsHide: true });
    child.stdout.on('data', (chunk) => log(String(chunk)));
    child.stderr.on('data', (chunk) => log(String(chunk)));
    child.on('error', (error) => {
      log(`${error.message}\n`);
      resolve(false);
    });
    child.on('close', (code) => resolve(code === 0));
  });
}
