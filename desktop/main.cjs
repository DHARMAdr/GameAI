/*
 * desktop/main.cjs - the borderless (frameless) desktop window, built with Electron
 * ---------------------------------------------------------------------------------
 * WHY: you asked for a borderless gaming application. Electron wraps the web game
 *      in a window with no operating-system frame; the game draws its own title bar.
 * HOW: 1. We register a custom "app://" address that serves the files in ../web, so
 *         the ES modules and the offline vendored Three.js load like on a web server.
 *      2. We open a frameless BrowserWindow and load app://game/index.html.
 *      3. preload.cjs gives the page a tiny, safe API (window.desktop) for minimize,
 *         maximize, quit and "host a server from this app".
 *      4. startServer spawns server/server.js as a child process, so the game can
 *         host multiplayer without any command line.
 * IMPROVE: add an auto-updater, packaging (electron-builder) and a tray icon.
 */
const { app, BrowserWindow, protocol, net, ipcMain } = require('electron');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const WEB = path.join(__dirname, '..', 'web');
let win = null, serverProc = null, serverLog = [];

/* "privileged" lets app:// behave like a normal secure web address */
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 760, minWidth: 900, minHeight: 560,
    frame: false, backgroundColor: '#05080f', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, allowRunningInsecureContent: false, devTools: !app.isPackaged },
  });
  /* SECURITY: the page may never open new windows or navigate away from our own app:// address. */
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://game/')) e.preventDefault(); });
  win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'pointerLock' || perm === 'fullscreen' ? true : false));
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://game/index.html');
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = path.normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, '');
    const file = path.join(WEB, p || 'index.html');
    if (!(file + path.sep).startsWith(WEB + path.sep)) return new Response('Forbidden', { status: 403 });       // stop ../ tricks
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { stopServer(); app.quit(); });

function stopServer() { if (serverProc) { serverProc.kill(); serverProc = null; } }
function localIps() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  return out;
}

ipcMain.handle('win', (e, cmd) => {
  if (!win) return;
  if (cmd === 'min') win.minimize();
  else if (cmd === 'max') { win.isMaximized() ? win.unmaximize() : win.maximize(); }
  else if (cmd === 'full') win.setFullScreen(!win.isFullScreen());
  else if (cmd === 'close') app.quit();
});
ipcMain.handle('ips', () => localIps());
ipcMain.handle('server:status', () => ({ running: !!serverProc, log: serverLog.slice(-20) }));
ipcMain.handle('server:start', (e, opts = {}) => {
  if (serverProc) return { ok: true, already: true, ips: localIps() };
  const port = String(parseInt(opts.port) || 8787);
  const args = [path.join(__dirname, '..', 'server', 'server.js'), '--port', port, '--name', String(opts.name || 'My Crystal Server').slice(0, 40), '--max', String(parseInt(opts.max) || 16)];
  args.push('--save', path.join(app.getPath('userData'), 'server-world.json'));
  if (opts.seed) args.push('--seed', String(parseInt(opts.seed) || 1337));
  /* ELECTRON_RUN_AS_NODE lets the Electron binary act as plain Node, so users need no separate Node install */
  serverProc = spawn(process.execPath, args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverLog = [];
  const add = (d) => { serverLog.push(...String(d).split('\n').filter(Boolean)); if (serverLog.length > 200) serverLog.splice(0, 100); };
  serverProc.stdout.on('data', add); serverProc.stderr.on('data', add);
  serverProc.on('exit', () => { serverProc = null; });
  return { ok: true, port: +port, ips: localIps() };
});
ipcMain.handle('server:stop', () => { stopServer(); return { ok: true }; });
