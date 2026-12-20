/*
 * desktop/preload.cjs - the safe bridge between the game page and the desktop app
 * --------------------------------------------------------------------------------
 * WHY: the game page must not get full computer access. This file exposes only a few
 *      named buttons as `window.desktop`. ui.js looks for window.desktop: if it exists we
 *      show the custom title bar and the "Host from this app" button.
 * IMPROVE: add more commands one at a time and validate every argument.
 */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  minimize: () => ipcRenderer.invoke('win', 'min'),
  maximize: () => ipcRenderer.invoke('win', 'max'),
  fullscreen: () => ipcRenderer.invoke('win', 'full'),
  quit: () => ipcRenderer.invoke('win', 'close'),
  localIps: () => ipcRenderer.invoke('ips'),
  startServer: (opts) => ipcRenderer.invoke('server:start', opts),
  stopServer: () => ipcRenderer.invoke('server:stop'),
  serverStatus: () => ipcRenderer.invoke('server:status'),
});
