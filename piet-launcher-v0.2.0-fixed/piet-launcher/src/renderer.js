const pages = ['home', 'mods', 'instances', 'versions', 'settings'];
const labels = {home:'ÜBERSICHT',mods:'MOD-BIBLIOTHEK',instances:'INSTANZEN',versions:'VERSIONEN',settings:'EINSTELLUNGEN'};
const toast = document.getElementById('toast');
let toastTimer;
function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}
function showPage(name) {
  if (!pages.includes(name)) return;
  pages.forEach(page => document.getElementById(`page-${page}`).classList.toggle('hidden', page !== name));
  document.querySelectorAll('.nav[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === name));
  document.getElementById('crumb').textContent = labels[name];
}
document.querySelectorAll('.nav[data-page]').forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => showPage(button.dataset.go)));
document.getElementById('play').addEventListener('click', () => notify('Der Minecraft-Spielstart wird in einem nächsten Entwicklungsschritt aktiviert.'));
document.getElementById('new-instance').addEventListener('click', () => notify('Die Instanzverwaltung folgt in einem nächsten Entwicklungsschritt.'));
for (const id of ['login', 'login-settings']) {
  document.getElementById(id).addEventListener('click', () => notify('Microsoft-Anmeldung ist geplant. Es wurde noch kein Konto verbunden.'));
}

const updateStatus = document.getElementById('update-status');
const updateDetail = document.getElementById('update-detail');
const checkButton = document.getElementById('check-updates');
const installButton = document.getElementById('install-update');
function renderUpdateState(state) {
  if (!state) return;
  updateStatus.textContent = state.message || 'Unbekannter Update-Status.';
  if (state.status === 'downloading') updateDetail.textContent = `Download-Fortschritt: ${state.percent ?? 0} %`;
  else if (state.status === 'downloaded') updateDetail.textContent = `Version ${state.version} wird beim Neustart installiert. Deine Spieldaten bleiben erhalten.`;
  else updateDetail.textContent = 'Deine Welten, Mods und Einstellungen bleiben bei Updates erhalten.';
  checkButton.disabled = ['checking', 'downloading'].includes(state.status);
  checkButton.textContent = state.status === 'checking' ? 'Suche läuft …' : 'Erneut suchen';
  installButton.classList.toggle('hidden', state.status !== 'downloaded');
}
checkButton.addEventListener('click', async () => {
  renderUpdateState({status:'checking', message:'Suche nach Updates …'});
  const state = await window.piet.checkForUpdates();
  renderUpdateState(state);
});
installButton.addEventListener('click', () => window.piet.restartAndInstallUpdate());
window.piet.onUpdateStatus(renderUpdateState);
window.piet.getUpdateState().then(renderUpdateState);
