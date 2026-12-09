import { contextBridge, ipcRenderer } from 'electron';
import type { BackupStatus, DesktopBridge, DesktopConfig } from './bridge.ts';

/** Única puerta entre la interfaz y Electron: `window.gerDesktop`. */
const bridge: DesktopBridge = {
  getConfig: () => ipcRenderer.invoke('config:get') as Promise<DesktopConfig>,
  saveConfig: (config) => ipcRenderer.invoke('config:save', config) as Promise<DesktopConfig>,
  backupStatus: () => ipcRenderer.invoke('backup:status') as Promise<BackupStatus>,
  backupNow: () => ipcRenderer.invoke('backup:run') as Promise<BackupStatus>,
  openBackupFolder: () => ipcRenderer.invoke('backup:open') as Promise<void>,
};

contextBridge.exposeInMainWorld('gerDesktop', bridge);
