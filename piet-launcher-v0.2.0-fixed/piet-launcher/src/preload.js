const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('piet', {
  openExternal: url => ipcRenderer.invoke('open-external', url),
  signIn: () => ipcRenderer.invoke('sign-in'),
  getAccount: () => ipcRenderer.invoke('get-account'),
  signOut: () => ipcRenderer.invoke('sign-out'),
  getVersions: () => ipcRenderer.invoke('get-versions'),
  getInstances: () => ipcRenderer.invoke('get-instances'),
  createInstance: input => ipcRenderer.invoke('create-instance', input),
  deleteInstance: id => ipcRenderer.invoke('delete-instance', id),
  launchInstance: id => ipcRenderer.invoke('launch-instance', id),
  searchMods: input => ipcRenderer.invoke('search-mods', input),
  installModrinth: input => ipcRenderer.invoke('install-modrinth', input),
  installCurseForge: input => ipcRenderer.invoke('install-curseforge', input),
  saveCurseForgeKey: key => ipcRenderer.invoke('save-curseforge-key', key),

  getUpdateState: () => ipcRenderer.invoke('get-update-state'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  restartAndInstallUpdate: () => ipcRenderer.invoke('restart-and-install-update'),
  onUpdateStatus: callback => ipcRenderer.on('update-status', (_event, state) => callback(state)),
  onAuthCode: callback => ipcRenderer.on('auth-code', (_event, code) => callback(code)),
  onAuthStatus: callback => ipcRenderer.on('auth-status', (_event, status) => callback(status)),
  onLaunchStatus: callback => ipcRenderer.on('launch-status', (_event, status) => callback(status)),
  onLaunchProgress: callback => ipcRenderer.on('launch-progress', (_event, progress) => callback(progress))
});
