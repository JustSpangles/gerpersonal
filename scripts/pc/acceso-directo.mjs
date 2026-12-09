// Crea el acceso directo "Ger Personal" en el Escritorio, en el menú Inicio y en el arranque
// de Windows (se abre al prender la PC; se saca desde el Administrador de tareas →
// Aplicaciones de arranque). Abre el programa ya compilado (packages/desktop/out/), sin
// consola ni Vite; si el código cambió, el programa se vuelve a compilar solo al abrirse
// (electron/actualizar.ts). Se usa una sola vez: `npm run acceso-directo`.
//
// Corre dos veces: con Node se asegura de que Electron esté bajado y se relanza con
// Electron, que es el que sabe crear el acceso directo con su id de aplicación.
// Para probar sin tocar el Escritorio: GER_ACCESO_DIRECTO_DIR=<carpeta>.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** El mismo que `app.setAppUserModelId` en packages/desktop/electron/main.ts. */
const APP_ID = 'ger.personal';
const NOMBRE = 'Ger Personal';
const desktop = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'packages', 'desktop');

// Sin await arriba de todo: Electron no se pone "listo" hasta que este archivo termina de cargar.
if (process.versions.electron) {
  crearAccesos().catch((error) => {
    console.error(`❌ ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
} else conElectron();

function conElectron() {
  if (process.platform !== 'win32') salir('El acceso directo es solo para Windows.');
  if (!existsSync(join(desktop, 'out', 'main', 'index.js'))) salir('Falta compilar el programa: npm run build:desktop');
  const require = createRequire(join(desktop, 'package.json'));
  let electron;
  try {
    electron = require('electron');
  } catch {
    console.log('Bajando Electron (solo la primera vez)…');
    const bajada = spawnSync(process.execPath, [require.resolve('electron/install.js')], { stdio: 'inherit' });
    if (bajada.status !== 0) salir('No se pudo bajar Electron.');
    electron = require('electron');
  }
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(electron, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env });
  process.exit(r.status ?? 1);
}

async function crearAccesos() {
  const { app, shell } = await import('electron');
  // Que no deje una carpeta "Electron" en AppData.
  app.setPath('userData', join(tmpdir(), 'ger-personal-acceso-directo'));
  await app.whenReady();
  const inicio = join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const carpetas = process.env.GER_ACCESO_DIRECTO_DIR
    ? [process.env.GER_ACCESO_DIRECTO_DIR]
    : [app.getPath('desktop'), inicio, join(inicio, 'Startup')];
  let todos = true;
  for (const carpeta of carpetas) {
    const acceso = join(carpeta, `${NOMBRE}.lnk`);
    const hecho = shell.writeShortcutLink(acceso, {
      target: process.execPath,
      args: `"${desktop}"`,
      cwd: desktop,
      icon: join(desktop, 'build', 'icono.ico'),
      iconIndex: 0,
      appUserModelId: APP_ID,
      description: 'Ger Personal: el programa de PC',
    });
    console.log(hecho ? `✅ Acceso directo: ${acceso}` : `❌ No pude crear ${acceso}`);
    todos &&= hecho;
  }
  app.exit(todos ? 0 : 1);
}

function salir(mensaje) {
  console.error(`❌ ${mensaje}`);
  process.exit(1);
}
