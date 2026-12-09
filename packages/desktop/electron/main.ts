import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { buildDesktop, needsBuild } from './actualizar.ts';
import { createBackupScheduler } from './backup.ts';
import { DEFAULT_DESKTOP_CONFIG, sanitizeConfig, type DesktopConfig } from './bridge.ts';

/**
 * Proceso principal de Electron. El programa de PC es solo un cliente: no
 * tiene base propia, todo lo pide a la API del núcleo. Acá se guarda la
 * configuración local (URL del núcleo y token) y se hace el respaldo diario.
 */

/**
 * Para probar sin tocar la configuración ni los respaldos de verdad:
 * `GER_DESKTOP_DIR=<carpeta>` guarda ahí la configuración y los respaldos.
 */
const testDir = process.env.GER_DESKTOP_DIR;
if (testDir) app.setPath('userData', testDir);

/**
 * El acceso directo del Escritorio (`npm run acceso-directo`) lleva este mismo id: así Windows
 * junta la ventana con el acceso directo en la barra de tareas y le pone su ícono.
 */
app.setAppUserModelId('ger.personal');
/** El ícono, en `packages/desktop/build/` (lo dibuja `scripts/pc/icono.mjs`). */
const ICON = join(__dirname, '../../build/icono.ico');

/** Respaldos: `Documentos/Ger Personal/backups` (se ve y se abre desde Ajustes). */
const backupsDir = () => (testDir ? join(testDir, 'backups') : join(app.getPath('documents'), 'Ger Personal', 'backups'));
/** Primer intento al abrir (después de mostrar la ventana) y cada cuánto se revisa si falta el de hoy. */
const BACKUP_FIRST_TRY_MS = 5_000;
const BACKUP_CHECK_MS = 15 * 60_000;

const configFile = () => join(app.getPath('userData'), 'config.json');

/** `packages/desktop`: lo compilado está en `out/`, y el código al lado. */
const DESKTOP_DIR = join(__dirname, '..', '..');
/** Marca de la reapertura después de compilar: esa vez no se vuelve a revisar. */
const JUST_BUILT = '--recien-compilado';

/** La ventanita mientras compila (colores del tema, escritos acá porque el tema es de la interfaz). */
const UPDATING_HTML = `<!doctype html><meta charset="utf-8"><title>Ger Personal</title>
<body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;
font-family:'Segoe UI',system-ui,sans-serif;background:#f3efe6;color:#2b2a26">
<div style="font-size:17px;font-weight:600">Actualizando el programa…</div>
<div style="font-size:13px;margin-top:6px;opacity:.7">Tarda unos segundos y se abre solo.</div>`;

/**
 * El acceso directo abre lo compilado. Si el código cambió desde entonces (llegó una
 * actualización), lo compila de nuevo y reabre el programa: devuelve `true` y no hay que
 * seguir. Si no puede, avisa y sigue con la versión anterior. En `dev:desktop` no hace nada.
 */
async function updateIfNeeded(): Promise<boolean> {
  if (process.env.ELECTRON_RENDERER_URL || process.argv.includes(JUST_BUILT) || !needsBuild(DESKTOP_DIR)) return false;
  const splash = new BrowserWindow({
    width: 380,
    height: 150,
    resizable: false,
    maximizable: false,
    title: 'Ger Personal',
    icon: ICON,
    backgroundColor: '#f3efe6',
    autoHideMenuBar: true,
  });
  void splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(UPDATING_HTML)}`);
  let output = '';
  const ok = await buildDesktop(DESKTOP_DIR, (text) => (output += text));
  await mkdir(app.getPath('userData'), { recursive: true });
  await writeFile(join(app.getPath('userData'), 'actualizacion.log'), output, 'utf8').catch(() => undefined);
  if (ok) {
    app.relaunch({ args: [...process.argv.slice(1), JUST_BUILT] });
    app.exit(0);
    return true;
  }
  // Se cierra recién cuando está la ventana principal: si no, sin ventanas, el programa se cierra.
  splash.hide();
  app.once('browser-window-created', () => splash.destroy());
  const last = output.trim().split('\n').slice(-12).join('\n');
  dialog.showErrorBox(
    'No se pudo actualizar el programa',
    `Se abre la versión anterior. Si vuelve a pasar, pedile a Claude que lo revise (el detalle está en ${join(app.getPath('userData'), 'actualizacion.log')}).\n\n${last}`,
  );
  return false;
}

async function readConfig(): Promise<DesktopConfig> {
  try {
    return sanitizeConfig(JSON.parse(await readFile(configFile(), 'utf8')));
  } catch {
    return { ...DEFAULT_DESKTOP_CONFIG };
  }
}

async function saveConfig(raw: unknown): Promise<DesktopConfig> {
  const config = sanitizeConfig(raw);
  await mkdir(app.getPath('userData'), { recursive: true });
  await writeFile(configFile(), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  return config;
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Ger Personal',
    icon: ICON,
    backgroundColor: '#f3efe6',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Los links externos se abren en el navegador, nunca dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(devUrl ?? 'file://')) event.preventDefault();
  });

  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
  return win;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  void app.whenReady().then(async () => {
    if (await updateIfNeeded()) return;

    // Respaldo diario: al abrir y, si no se pudo (núcleo apagado, sin red), cada 15 minutos.
    // Si el programa queda abierto de un día para el otro, también hace el del día nuevo.
    const backups = createBackupScheduler({ dir: backupsDir(), getConfig: readConfig, log: (message) => console.log(message) });
    setTimeout(() => void backups.ensure(), BACKUP_FIRST_TRY_MS);
    setInterval(() => void backups.ensure(), BACKUP_CHECK_MS);

    ipcMain.handle('config:get', () => readConfig());
    ipcMain.handle('config:save', async (_event, raw: unknown) => {
      const config = await saveConfig(raw);
      void backups.ensure();
      return config;
    });
    ipcMain.handle('backup:status', () => backups.status());
    ipcMain.handle('backup:run', () => backups.runNow());
    ipcMain.handle('backup:open', async () => {
      await mkdir(backupsDir(), { recursive: true });
      await shell.openPath(backupsDir());
    });

    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
