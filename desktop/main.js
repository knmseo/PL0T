'use strict';
/* The desktop window around core/server.js. Choosing a project happens on the page. */
const { app, BrowserWindow, Menu, shell } = require('electron');
const fs = require('fs'), { start } = require('../core/server.js');
let running;
app.whenReady().then(async () => {
  running = await start(process.argv.slice(app.isPackaged ? 1 : 2).find((a) => !a.startsWith('-') && a !== '.' && fs.existsSync(a)));
  const win = new BrowserWindow({ width: 1440, height: 900, backgroundColor: '#16140f', webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (new URL(url).origin !== new URL(running.url).origin) e.preventDefault(); });
  Menu.setApplicationMenu(Menu.buildFromTemplate([...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []), { role: 'fileMenu' }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] }]));
  await win.loadURL(running.url);
});
app.on('window-all-closed', () => { running?.stop(); app.quit(); });
