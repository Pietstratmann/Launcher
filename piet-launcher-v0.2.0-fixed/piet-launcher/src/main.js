const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');
const services = require('./services');

let mainWindow;
let updateState = { status: 'idle', message: 'Noch nicht geprüft.' };

function sendUpdateState(status, message, extra = {}) {
  updateState = { status, message, ...extra };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update-status', updateState);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 980,
    minHeight: 650,
    backgroundColor: '#0b0a10',
    title: 'Piet Launcher',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  services.setWindow(mainWindow);
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; services.setWindow(null); });
}

function setupUpdater() {
  // Updates are only checked in the installed app, never while running from source.
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('checking-for-update', () => sendUpdateState('checking', 'Suche nach Updates …'));
  autoUpdater.on('update-available', info => sendUpdateState('available', `Version ${info.version} gefunden. Download läuft …`, { version: info.version }));
  autoUpdater.on('update-not-available', () => sendUpdateState('current', 'Du verwendest bereits die aktuelle Version.'));
  autoUpdater.on('download-progress', progress => sendUpdateState('downloading', `Update wird geladen: ${Math.round(progress.percent)} %`, { percent: Math.round(progress.percent) }));
  autoUpdater.on('update-downloaded', info => sendUpdateState('downloaded', `Version ${info.version} ist bereit. Sie wird beim Beenden installiert.`, { version: info.version }));
  autoUpdater.on('error', error => {
    console.error('Updater error:', error);
    sendUpdateState('error', 'Update-Prüfung fehlgeschlagen. Prüfe später erneut.');
  });
}

app.whenReady().then(() => {
  createWindow();
  setupUpdater();
  if (app.isPackaged) {
    setTimeout(() => autoUpdater.checkForUpdates().catch(err => {
      console.error(err);
      sendUpdateState('error', 'Update-Server ist nicht erreichbar.');
    }), 4000);
  } else {
    sendUpdateState('development', 'Updates sind im Entwicklungsmodus deaktiviert.');
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

ipcMain.handle('open-external', async (_event, rawUrl) => {
  try {
    const url = new URL(rawUrl);
    const allowed = ['microsoft.com', 'www.microsoft.com', 'modrinth.com', 'www.modrinth.com', 'www.curseforge.com'];
    if (url.protocol !== 'https:' || !allowed.includes(url.hostname)) return false;
    await shell.openExternal(url.toString());
    return true;
  } catch { return false; }
});

ipcMain.handle('sign-in', () => services.signIn());
ipcMain.handle('get-account', () => services.getAccount());
ipcMain.handle('sign-out', () => services.signOut());
ipcMain.handle('get-versions', () => services.getVersions());
ipcMain.handle('get-instances', () => services.listInstances());
ipcMain.handle('create-instance', (_event, input) => services.createInstance(input || {}));
ipcMain.handle('delete-instance', (_event, id) => services.deleteInstance(id));
ipcMain.handle('launch-instance', (_event, id) => services.launchInstance(id));
ipcMain.handle('search-mods', (_event, input) => {
  const request = input || {};
  return request.provider === 'curseforge'
    ? services.searchCurseForge(request)
    : services.searchModrinth(request);
});
ipcMain.handle('install-modrinth', (_event, input) => services.installModrinth(input || {}));
ipcMain.handle('install-curseforge', (_event, input) => services.installCurseForge(input || {}));
ipcMain.handle('save-curseforge-key', (_event, key) => services.saveCurseForgeKey(key));

ipcMain.handle('get-update-state', () => updateState);
ipcMain.handle('check-for-updates', async () => {
  if (!app.isPackaged) {
    sendUpdateState('development', 'Updates können erst in der installierten Version geprüft werden.');
    return updateState;
  }
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    console.error(error);
    sendUpdateState('error', 'Update-Prüfung fehlgeschlagen.');
  }
  return updateState;
});
ipcMain.handle('restart-and-install-update', () => {
  if (updateState.status === 'downloaded') autoUpdater.quitAndInstall();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
