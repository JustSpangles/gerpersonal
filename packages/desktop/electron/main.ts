import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, shell } from 'electron';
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

/** Respaldos: `Documentos/Ger Personal/backups` (se ve y se abre desde Ajustes). */
const backupsDir = () => (testDir ? join(testDir, 'backups') : join(app.getPath('documents'), 'Ger Personal', 'backups'));
/** Primer intento al abrir (después de mostrar la ventana) y cada cuánto se revisa si falta el de hoy. */
const BACKUP_FIRST_TRY_MS = 5_000;
const BACKUP_CHECK_MS = 15 * 60_000;

const configFile = () => join(app.getPath('userData'), 'config.json');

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

  void app.whenReady().then(() => {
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
