'use strict';
/* The desktop window. The same map as core/server.js, with a folder picker and a remembered project. */
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const fs = require('fs'), path = require('path');
const { start } = require('../core/server.js');
const memo = () => path.join(app.getPath('userData'), 'last-project.json');
let win, running;

async function openFolder(dir) {
  try {
    const next = await start(dir); running?.stop(); running = next;
    fs.writeFileSync(memo(), JSON.stringify(dir)); await win.loadURL(running.url);
  } catch (e) { dialog.showErrorBox('Could not open that folder', String(e.message)); }
}
async function choose() { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] }); if (!r.canceled) await openFolder(r.filePaths[0]); }
app.whenReady().then(async () => {
  win = new BrowserWindow({ width: 1440, height: 900, backgroundColor: '#16140f', webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!running || !url.startsWith(new URL(running.url).origin)) e.preventDefault(); });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'Open folder…', accelerator: 'CmdOrCtrl+O', click: choose }, { type: 'separator' }, { role: process.platform === 'darwin' ? 'close' : 'quit' }] },
    { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
  ]));
  let dir = process.argv.slice(app.isPackaged ? 1 : 2).find((a) => !a.startsWith('-') && fs.existsSync(a));
  if (!dir) try { const d = JSON.parse(fs.readFileSync(memo(), 'utf8')); if (fs.existsSync(d)) dir = d; } catch { /* first run */ }
  if (dir) await openFolder(dir); else await choose();
  if (!running) app.quit();
});
app.on('window-all-closed', () => { running?.stop(); app.quit(); });
