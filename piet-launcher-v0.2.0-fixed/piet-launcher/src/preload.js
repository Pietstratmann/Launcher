const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('piet', {
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  getUpdateState: () => ipcRenderer.invoke('get-update-state'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  restartAndInstallUpdate: () => ipcRenderer.invoke('restart-and-install-update'),
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update-status', (_event, state) => callback(state));
  }
});
