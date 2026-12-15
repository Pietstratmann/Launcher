const pages = ['home', 'mods', 'instances', 'versions', 'settings'];
const labels = { home: 'ÜBERSICHT', mods: 'MOD-BIBLIOTHEK', instances: 'INSTANZEN', versions: 'VERSIONEN', settings: 'EINSTELLUNGEN' };
const toast = document.getElementById('toast');
let toastTimer;
let versions = [];
let instances = [];
let authCode = null;
let modResults = [];

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
}

function showPage(name) {
  if (!pages.includes(name)) return;
  pages.forEach(page => document.getElementById(`page-${page}`).classList.toggle('hidden', page !== name));
  document.querySelectorAll('.nav[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === name));
  document.getElementById('crumb').textContent = labels[name];
}

document.querySelectorAll('.nav[data-page]').forEach(button => button.addEventListener('click', () => showPage(button.dataset.page)));
document.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => showPage(button.dataset.go)));

function setAccount(profile) {
  const loggedIn = Boolean(profile?.name);
  document.getElementById('profile-name').textContent = loggedIn ? profile.name : 'Offline-Profil';
  document.getElementById('profile-status').textContent = loggedIn ? 'Minecraft-Java-Konto' : 'Nicht angemeldet';
  document.getElementById('profile-avatar').textContent = loggedIn ? profile.name.slice(0, 1).toUpperCase() : 'P';
  document.getElementById('settings-account').textContent = loggedIn ? `Angemeldet als ${profile.name}` : 'Noch kein Konto verbunden.';
  document.getElementById('login').classList.toggle('hidden', loggedIn);
  document.getElementById('login-settings').classList.toggle('hidden', loggedIn);
  document.getElementById('logout').classList.toggle('hidden', !loggedIn);
}

async function startSignIn() {
  document.getElementById('auth-panel').classList.remove('hidden');
  document.getElementById('auth-title').textContent = 'Microsoft-Anmeldung';
  document.getElementById('auth-message').textContent = 'Die Anmeldung öffnet sich im Browser. Gib dort den angezeigten Code ein.';
  document.getElementById('auth-code').textContent = '';
  try {
    const profile = await window.piet.signIn();
    setAccount(profile);
    document.getElementById('auth-panel').classList.add('hidden');
    notify(`Angemeldet als ${profile.name}.`);
  } catch (error) {
    notify(error.message || 'Anmeldung fehlgeschlagen.');
    document.getElementById('auth-message').textContent = error.message || 'Anmeldung fehlgeschlagen.';
  }
}

for (const id of ['login', 'login-settings']) {
  document.getElementById(id).addEventListener('click', startSignIn);
}

document.getElementById('logout').addEventListener('click', async () => {
  await window.piet.signOut();
  setAccount(null);
  notify('Du wurdest abgemeldet.');
});

window.piet.onAuthCode(code => {
  authCode = code;
  document.getElementById('auth-panel').classList.remove('hidden');
  document.getElementById('auth-code').textContent = code.userCode || '';
  document.getElementById('auth-message').textContent = code.message || 'Öffne Microsoft und gib dort den Code ein.';
});
window.piet.onAuthStatus(status => {
  if (status.status === 'signed-in') setAccount(status.account);
  if (status.status === 'error') document.getElementById('auth-message').textContent = status.message;
});
document.getElementById('open-auth-link').addEventListener('click', async () => {
  if (authCode?.verificationUri) await window.piet.openExternal(authCode.verificationUri);
});

function setOptions(select, items, placeholder) {
  select.replaceChildren();
  if (!items.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = placeholder;
    select.append(option);
    return;
  }
  for (const item of items) {
    const option = document.createElement('option');
    option.value = item.value;
    option.textContent = item.label;
    select.append(option);
  }
}

function renderVersions() {
  const versionSelect = document.getElementById('instance-version');
  setOptions(versionSelect, versions.map(version => ({ value: version.id, label: version.id })), 'Keine Version gefunden');
  if (versions.length) versionSelect.value = versions[0].id;

  const list = document.getElementById('version-list');
  list.replaceChildren();
  if (!versions.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-hint';
    empty.textContent = 'Versionen konnten nicht geladen werden.';
    list.append(empty);
    return;
  }
  for (const version of versions) {
    const row = document.createElement('div');
    row.className = 'version-row';
    const title = document.createElement('b');
    title.textContent = version.id;
    const date = document.createElement('span');
    date.textContent = new Date(version.releaseTime).toLocaleDateString('de-DE');
    const create = document.createElement('button');
    create.className = 'secondary small';
    create.textContent = 'Instanz erstellen';
    create.addEventListener('click', () => {
      versionSelect.value = version.id;
      document.getElementById('instance-name').value = `Minecraft ${version.id}`;
      showPage('instances');
    });
    row.append(title, date, create);
    list.append(row);
  }
}

function renderInstances() {
  const list = document.getElementById('instances-list');
  list.replaceChildren();
  const options = instances.map(instance => ({ value: instance.id, label: `${instance.name} · ${instance.gameVersion}` }));
  setOptions(document.getElementById('quick-launch-instance'), options, 'Keine Instanz ausgewählt');
  setOptions(document.getElementById('mod-instance'), options, 'Instanz auswählen');

  if (!instances.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-hint';
    empty.textContent = 'Noch keine Instanzen. Erstelle oben dein erstes Profil.';
    list.append(empty);
    return;
  }
  for (const instance of instances) {
    const card = document.createElement('article');
    card.className = 'instance-card';
    const logo = document.createElement('div');
    logo.className = 'instance-logo';
    logo.textContent = 'MC';
    const details = document.createElement('div');
    details.className = 'instance-info';
    const title = document.createElement('b');
    title.textContent = instance.name;
    const info = document.createElement('span');
    info.textContent = `Minecraft ${instance.gameVersion} · ${instance.loader === 'fabric' ? 'Fabric' : 'Vanilla'}`;
    const folderInfo = document.createElement('small');
    folderInfo.textContent = 'Eigenständiger Spielordner';
    details.append(title, info, folderInfo);
    const launch = document.createElement('button');
    launch.className = 'primary small';
    launch.textContent = 'Starten';
    launch.addEventListener('click', () => startInstance(instance.id));
    const manage = document.createElement('button');
    manage.className = 'secondary small';
    manage.textContent = 'Mods';
    manage.addEventListener('click', () => {
      document.getElementById('mod-instance').value = instance.id;
      showPage('mods');
    });
    const remove = document.createElement('button');
    remove.className = 'secondary small';
    remove.textContent = 'Löschen';
    remove.addEventListener('click', async () => {
      if (!confirm(`Instanz „${instance.name}“ mit ihren Mods und Einstellungen löschen?`)) return;
      try {
        await window.piet.deleteInstance(instance.id);
        instances = await window.piet.getInstances();
        renderInstances();
        notify('Instanz wurde gelöscht.');
      } catch (error) { notify(error.message || 'Instanz konnte nicht gelöscht werden.'); }
    });
    card.append(logo, details, launch, manage, remove);
    list.append(card);
  }
}

async function loadInstances() {
  try {
    instances = await window.piet.getInstances();
    renderInstances();
  } catch (error) { notify(error.message || 'Instanzen konnten nicht geladen werden.'); }
}

document.getElementById('instance-form').addEventListener('submit', async event => {
  event.preventDefault();
  const name = document.getElementById('instance-name').value.trim();
  const gameVersion = document.getElementById('instance-version').value;
  const loader = document.getElementById('instance-loader').value;
  try {
    await window.piet.createInstance({ name, gameVersion, loader });
    document.getElementById('instance-name').value = '';
    await loadInstances();
    notify('Instanz erstellt. Beim ersten Start werden Minecraft und Fabric vorbereitet.');
  } catch (error) { notify(error.message || 'Instanz konnte nicht erstellt werden.'); }
});

async function startInstance(id) {
  if (!id) { notify('Wähle zuerst eine Instanz.'); return; }
  const status = document.getElementById('launch-status');
  status.textContent = 'Minecraft wird vorbereitet …';
  try {
    await window.piet.launchInstance(id);
    status.textContent = 'Minecraft wurde gestartet.';
  } catch (error) {
    status.textContent = error.message || 'Minecraft konnte nicht gestartet werden.';
    notify(status.textContent);
  }
}
document.getElementById('play').addEventListener('click', () => startInstance(document.getElementById('quick-launch-instance').value));
window.piet.onLaunchStatus(state => {
  document.getElementById('launch-status').textContent = state.message || (
    state.status === 'closed' ? `Minecraft wurde beendet (Code ${state.code}).` : state.status
  );
});
window.piet.onLaunchProgress(progress => {
  if (!progress) return;
  const percent = typeof progress.percent === 'number' ? ` ${Math.round(progress.percent)} %` : '';
  const task = progress.type || progress.name || 'Dateien';
  document.getElementById('launch-status').textContent = `Minecraft wird vorbereitet: ${task}${percent}`;
});

function renderMods(results) {
  modResults = results;
  const container = document.getElementById('mod-results');
  container.replaceChildren();
  if (!results.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-hint';
    empty.textContent = 'Keine passenden Mods gefunden.';
    container.append(empty);
    return;
  }
  for (const mod of results) {
    const card = document.createElement('article');
    card.className = 'mod-card';
    if (mod.iconUrl) {
      const image = document.createElement('img');
      image.className = 'mod-icon';
      image.src = mod.iconUrl;
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      card.append(image);
    }
    const body = document.createElement('div');
    body.className = 'mod-info';
    const title = document.createElement('b');
    title.textContent = mod.title || mod.slug;
    const author = document.createElement('small');
    author.textContent = `von ${mod.author || 'Unbekannt'} · ${Number(mod.downloads || 0).toLocaleString('de-DE')} Downloads`;
    const description = document.createElement('p');
    description.textContent = mod.description || '';
    body.append(title, author, description);
    const actions = document.createElement('div');
    actions.className = 'mod-actions';
    if (mod.source === 'modrinth' || mod.source === 'curseforge') {
      const install = document.createElement('button');
      install.className = 'primary small';
      install.textContent = 'Installieren';
      install.addEventListener('click', async () => {
        const instanceId = document.getElementById('mod-instance').value;
        install.disabled = true;
        install.textContent = 'Installiere …';
        try {
          const result = mod.source === 'curseforge'
            ? await window.piet.installCurseForge({ modId: mod.id, instanceId })
            : await window.piet.installModrinth({ projectId: mod.id, instanceId });
          notify(result.message);
        } catch (error) { notify(error.message || 'Installation fehlgeschlagen.'); }
        finally { install.disabled = false; install.textContent = 'Installieren'; }
      });
      actions.append(install);
    }
    const open = document.createElement('button');
    open.className = 'secondary small';
    open.textContent = mod.source === 'curseforge' ? 'Auf CurseForge öffnen' : 'Details';
    open.addEventListener('click', () => window.piet.openExternal(mod.pageUrl));
    actions.append(open);
    card.append(body, actions);
    container.append(card);
  }
}

async function searchMods() {
  const provider = document.getElementById('mod-provider').value;
  const instance = instances.find(item => item.id === document.getElementById('mod-instance').value);
  if (!instance) { notify('Wähle zuerst eine Instanz aus.'); return; }
  const button = document.getElementById('search-mods');
  button.disabled = true;
  button.textContent = 'Suche …';
  try {
    const results = await window.piet.searchMods({
      provider,
      query: document.getElementById('mod-search').value,
      gameVersion: instance.gameVersion,
      loader: instance.loader
    });
    renderMods(results);
  } catch (error) {
    renderMods([]);
    const hint = document.createElement('p');
    hint.className = 'empty-hint error';
    hint.textContent = error.message || 'Die Mod-Suche ist fehlgeschlagen.';
    document.getElementById('mod-results').replaceChildren(hint);
  } finally {
    button.disabled = false;
    button.textContent = 'Suchen';
  }
}
document.getElementById('search-mods').addEventListener('click', searchMods);
document.getElementById('mod-search').addEventListener('keydown', event => { if (event.key === 'Enter') searchMods(); });
document.getElementById('mod-provider').addEventListener('change', () => { document.getElementById('curseforge-key').value = ''; });

document.getElementById('save-curseforge-key').addEventListener('click', async () => {
  const input = document.getElementById('curseforge-key');
  try {
    await window.piet.saveCurseForgeKey(input.value);
    input.value = '';
    notify('CurseForge-Schlüssel wurde verschlüsselt gespeichert.');
  } catch (error) { notify(error.message || 'Schlüssel konnte nicht gespeichert werden.'); }
});

document.getElementById('check-updates').addEventListener('click', async () => {
  renderUpdateState({ status: 'checking', message: 'Suche nach Updates …' });
  const state = await window.piet.checkForUpdates();
  renderUpdateState(state);
});
document.getElementById('install-update').addEventListener('click', () => window.piet.restartAndInstallUpdate());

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
window.piet.onUpdateStatus(renderUpdateState);
window.piet.getUpdateState().then(renderUpdateState);

async function initialize() {
  try {
    versions = await window.piet.getVersions();
    renderVersions();
  } catch (error) { notify(error.message || 'Minecraft-Versionen konnten nicht geladen werden.'); }
  await loadInstances();
  setAccount(await window.piet.getAccount());
}
initialize();
