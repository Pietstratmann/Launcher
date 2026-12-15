const { app, safeStorage, shell } = require('electron');
const { Authflow, Titles } = require('prismarine-auth');
const { Client } = require('minecraft-launcher-core');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MODRINTH = 'https://api.modrinth.com/v2';
const CURSEFORGE = 'https://api.curseforge.com/v1';
const MAX_MOD_BYTES = 250 * 1024 * 1024;
let windowRef;
let account = null;
let activeLaunch = null;

function send(channel, payload) {
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send(channel, payload);
}

function dataPath(...parts) {
  return path.join(app.getPath('userData'), ...parts);
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

function slugify(value) {
  const slug = String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (!slug) throw new Error('Bitte gib einen gültigen Namen ein.');
  return slug;
}

function safeStorageReady() {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Sichere lokale Speicherung ist gerade nicht verfügbar. Bitte starte Windows neu und versuche es erneut.');
  }
}

async function readJson(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch { return fallback; }
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'User-Agent': 'PietLauncher/0.3.0', ...(options.headers || {}) },
    signal: options.signal || AbortSignal.timeout(20000)
  });
  const body = await response.text();
  let parsed;
  try { parsed = body ? JSON.parse(body) : {}; } catch { parsed = {}; }
  if (!response.ok) {
    const detail = parsed.errorMessage || parsed.error || parsed.message || response.statusText;
    throw new Error(`Anfrage fehlgeschlagen (${response.status}): ${String(detail).slice(0, 240)}`);
  }
  return parsed;
}

function authCacheFactory({ cacheName }) {
  const file = dataPath('auth-cache', `${slugify(cacheName)}.enc`);
  return {
    async getCached() {
      try {
        safeStorageReady();
        const encrypted = await fs.readFile(file);
        return JSON.parse(safeStorage.decryptString(encrypted));
      } catch { return {}; }
    },
    async setCached(value) {
      safeStorageReady();
      await ensureDir(path.dirname(file));
      const encrypted = safeStorage.encryptString(JSON.stringify(value));
      await fs.writeFile(file, encrypted);
    },
    async setCachedPartial(value) {
      const current = await this.getCached();
      await this.setCached({ ...current, ...value });
    }
  };
}

function createAuthflow() {
  return new Authflow(
    'piet-launcher-account',
    authCacheFactory,
    { flow: 'live', authTitle: Titles.MinecraftJava, deviceType: 'Win32' },
    async code => {
      const verificationUri = code.verificationUri || 'https://www.microsoft.com/link';
      const link = new URL(verificationUri);
      if (link.protocol !== 'https:' || !['microsoft.com', 'www.microsoft.com'].includes(link.hostname)) {
        throw new Error('Die Microsoft-Anmeldeseite hat eine unerwartete Adresse zurückgegeben.');
      }
      send('auth-code', {
        userCode: code.userCode,
        verificationUri,
        message: code.message || 'Öffne die Microsoft-Seite und gib dort den angezeigten Code ein.'
      });
      await shell.openExternal(link.toString());
    }
  );
}

async function signIn() {
  send('auth-status', { status: 'signing-in', message: 'Microsoft-Anmeldung wird geöffnet …' });
  try {
    safeStorageReady();
    const flow = createAuthflow();
    const result = await flow.getMinecraftJavaToken({ fetchEntitlements: true, fetchProfile: true });
    if (!result || !result.token || !result.profile || !result.profile.id || !result.profile.name) {
      throw new Error('Für dieses Konto wurde kein Minecraft-Java-Profil gefunden. Prüfe, ob Java Edition auf dem Konto freigeschaltet ist.');
    }
    const entitlements = result.entitlements?.items || [];
    if (result.entitlements && !entitlements.some(item => /game_minecraft|product_minecraft/i.test(item.name || ''))) {
      throw new Error('Für dieses Microsoft-Konto wurde keine Minecraft-Java-Berechtigung gefunden.');
    }
    account = { uuid: result.profile.id, name: result.profile.name };
    await fs.writeFile(dataPath('account-profile.json'), JSON.stringify(account, null, 2), 'utf8');
    send('auth-status', { status: 'signed-in', account });
    return account;
  } catch (error) {
    send('auth-status', { status: 'error', message: error.message || 'Anmeldung fehlgeschlagen.' });
    throw error;
  }
}

async function getAccount() {
  if (account) return account;
  account = await readJson(dataPath('account-profile.json'), null);
  return account;
}

async function signOut() {
  account = null;
  await fs.rm(dataPath('account-profile.json'), { force: true });
  await fs.rm(dataPath('auth-cache'), { recursive: true, force: true });
  send('auth-status', { status: 'signed-out' });
  return true;
}

async function getVersions() {
  const manifest = await fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
  return (manifest.versions || [])
    .filter(item => item.type === 'release')
    .slice(0, 40)
    .map(item => ({ id: item.id, type: item.type, releaseTime: item.releaseTime }));
}

async function listInstances() {
  const base = dataPath('instances');
  await ensureDir(base);
  const entries = await fs.readdir(base, { withFileTypes: true });
  const instances = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const metadata = await readJson(path.join(base, entry.name, 'instance.json'), null);
    if (metadata) instances.push({ ...metadata, id: entry.name });
  }
  return instances.sort((a, b) => a.name.localeCompare(b.name));
}

async function createInstance({ name, gameVersion, loader = 'fabric' }) {
  const id = slugify(name);
  if (!/^[0-9]+\.[0-9]+(?:\.[0-9]+)?$/.test(String(gameVersion))) {
    throw new Error('Bitte wähle eine gültige Minecraft-Version.');
  }
  if (!['vanilla', 'fabric'].includes(loader)) throw new Error('Dieser Mod-Loader wird noch nicht unterstützt.');
  const folder = dataPath('instances', id);
  try { await fs.access(folder); throw new Error('Eine Instanz mit diesem Namen gibt es schon.'); } catch (error) {
    if (error.message.includes('gibt es schon')) throw error;
  }
  await ensureDir(path.join(folder, 'mods'));
  await fs.writeFile(path.join(folder, 'instance.json'), JSON.stringify({
    name: String(name).trim().slice(0, 48),
    gameVersion,
    loader,
    createdAt: new Date().toISOString()
  }, null, 2), 'utf8');
  return { id, name: String(name).trim().slice(0, 48), gameVersion, loader };
}

async function deleteInstance(id) {
  if (!/^[a-z0-9-]{1,40}$/.test(String(id))) throw new Error('Ungültige Instanz.');
  const target = path.resolve(dataPath('instances', id));
  const root = path.resolve(dataPath('instances'));
  if (!target.startsWith(root + path.sep)) throw new Error('Ungültiger Instanzpfad.');
  await fs.rm(target, { recursive: true, force: true });
  return true;
}

async function fabricProfile(root, gameVersion) {
  const versionsManifest = await fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
  const baseVersion = versionsManifest.versions?.find(item => item.id === gameVersion && item.type === 'release');
  if (!baseVersion) throw new Error(`Minecraft-Version ${gameVersion} ist nicht mehr im offiziellen Release-Verzeichnis.`);
  const base = await fetchJson(baseVersion.url);
  const loaders = await fetchJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(gameVersion)}`);
  const chosen = loaders.find(item => item.loader?.stable) || loaders[0];
  if (!chosen?.loader?.version) throw new Error(`Fabric unterstützt Minecraft ${gameVersion} derzeit nicht.`);
  const fabric = await fetchJson(
    `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(gameVersion)}/${encodeURIComponent(chosen.loader.version)}/profile/json`
  );
  const id = fabric.id;
  const baseLibraries = base.libraries || [];
  const libraryNames = new Set(baseLibraries.map(library => library.name));
  const fabricLibraries = (fabric.libraries || []).filter(library => !libraryNames.has(library.name));
  const merged = {
    ...base,
    ...fabric,
    id,
    downloads: base.downloads,
    assetIndex: base.assetIndex,
    assets: base.assets,
    javaVersion: base.javaVersion,
    libraries: [...baseLibraries, ...fabricLibraries],
    arguments: {
      ...(base.arguments || {}),
      ...(fabric.arguments || {}),
      game: [...(base.arguments?.game || []), ...(fabric.arguments?.game || [])],
      jvm: fabric.arguments?.jvm?.length ? fabric.arguments.jvm : (base.arguments?.jvm || [])
    }
  };
  const versionFolder = path.join(root, 'versions', id);
  await ensureDir(versionFolder);
  await fs.writeFile(path.join(versionFolder, `${id}.json`), JSON.stringify(merged, null, 2), 'utf8');
  return id;
}

async function launchInstance(id) {
  if (activeLaunch) throw new Error('Minecraft läuft bereits.');
  const instances = await listInstances();
  const instance = instances.find(item => item.id === id);
  if (!instance) throw new Error('Instanz nicht gefunden.');
  const flow = createAuthflow();
  const auth = await flow.getMinecraftJavaToken({ fetchEntitlements: true, fetchProfile: true });
  const xbox = await flow.getXboxToken('rp://api.minecraftservices.com/');
  if (!auth?.token || !auth.profile?.id || !auth.profile?.name) {
    throw new Error('Bitte melde dich zuerst mit einem Minecraft-Java-Konto an.');
  }
  const entitlements = auth.entitlements?.items || [];
  if (auth.entitlements && !entitlements.some(item => /game_minecraft|product_minecraft/i.test(item.name || ''))) {
    throw new Error('Für dieses Konto wurde keine Minecraft-Java-Berechtigung gefunden.');
  }
  const root = dataPath('instances', id);
  let custom;
  if (instance.loader === 'fabric') {
    send('launch-status', { status: 'preparing', message: 'Fabric wird vorbereitet …' });
    custom = await fabricProfile(root, instance.gameVersion);
  }
  const launcher = new Client();
  launcher.on('progress', progress => send('launch-progress', progress));
  launcher.on('download-status', progress => send('launch-progress', progress));
  launcher.on('close', code => {
    activeLaunch = null;
    send('launch-status', { status: 'closed', code });
  });
  launcher.on('error', error => {
    activeLaunch = null;
    send('launch-status', { status: 'error', message: error.message || 'Minecraft konnte nicht gestartet werden.' });
  });

  const authorization = {
    access_token: auth.token,
    client_token: crypto.randomUUID(),
    uuid: auth.profile.id,
    name: auth.profile.name,
    user_properties: '{}',
    meta: { type: 'msa', demo: false, xuid: xbox.userXUID, clientId: Titles.MinecraftJava }
  };
  const options = {
    authorization,
    root,
    version: { number: instance.gameVersion, type: 'release', ...(custom ? { custom } : {}) },
    memory: { min: '1G', max: '4G' }
  };
  send('launch-status', { status: 'downloading', message: 'Minecraft-Dateien werden vorbereitet …' });
  activeLaunch = launcher;
  try {
    const child = await launcher.launch(options);
    if (!child) throw new Error('Minecraft konnte nicht gestartet werden. Prüfe, ob Java installiert ist und ob die gewählte Version unterstützt wird.');
    send('launch-status', { status: 'running', message: 'Minecraft wurde gestartet.' });
    return true;
  } catch (error) {
    activeLaunch = null;
    send('launch-status', { status: 'error', message: error.message || 'Minecraft konnte nicht gestartet werden.' });
    throw error;
  }
}

async function searchModrinth({ query = '', gameVersion, loader = 'fabric' }) {
  const params = new URLSearchParams({
    query: String(query).slice(0, 100),
    limit: '20',
    facets: JSON.stringify([['project_type:mod'], ...(gameVersion ? [[`versions:${gameVersion}`]] : []), ...(loader ? [[`categories:${loader}`]] : [])])
  });
  const response = await fetchJson(`${MODRINTH}/search?${params}`);
  return (response.hits || []).map(hit => ({
    source: 'modrinth',
    id: hit.project_id,
    slug: hit.slug,
    title: hit.title,
    author: hit.author,
    description: hit.description,
    downloads: hit.downloads,
    iconUrl: hit.icon_url,
    pageUrl: `https://modrinth.com/mod/${encodeURIComponent(hit.slug)}`
  }));
}

async function loadCurseForgeKey() {
  safeStorageReady();
  try {
    const bytes = await fs.readFile(dataPath('curseforge-key.enc'));
    return safeStorage.decryptString(bytes);
  } catch { return ''; }
}

async function saveCurseForgeKey(key) {
  safeStorageReady();
  const value = String(key || '').trim();
  if (value && value.length < 20) throw new Error('Der API-Schlüssel sieht zu kurz aus.');
  if (!value) {
    await fs.rm(dataPath('curseforge-key.enc'), { force: true });
    return true;
  }
  await fs.writeFile(dataPath('curseforge-key.enc'), safeStorage.encryptString(value));
  return true;
}

async function searchCurseForge({ query = '', gameVersion }) {
  const apiKey = await loadCurseForgeKey();
  if (!apiKey) throw new Error('Für CurseForge wird ein freigegebener API-Schlüssel benötigt. Du kannst bis dahin Modrinth verwenden.');
  const params = new URLSearchParams({ gameId: '432', classId: '6', pageSize: '20', sortField: '2', sortOrder: 'desc' });
  if (query) params.set('searchFilter', String(query).slice(0, 100));
  if (gameVersion) params.set('gameVersion', String(gameVersion));
  const response = await fetchJson(`${CURSEFORGE}/mods/search?${params}`, { headers: { 'x-api-key': apiKey } });
  return (response.data || []).map(mod => ({
    source: 'curseforge',
    id: mod.id,
    slug: mod.slug,
    title: mod.name,
    author: (mod.authors || []).map(author => author.name).join(', '),
    description: mod.summary,
    downloads: mod.downloadCount,
    iconUrl: mod.logo?.url,
    pageUrl: mod.links?.websiteUrl || `https://www.curseforge.com/minecraft/mc-mods/${encodeURIComponent(mod.slug)}`
  }));
}

function validModFilename(name) {
  const basename = String(name || '').replace(/[\\/]/g, '_').replace(/[^a-zA-Z0-9._+-]/g, '_');
  if (!basename.toLowerCase().endsWith('.jar') || basename.length > 180) throw new Error('Die ausgewählte Datei ist keine gültige Mod-JAR.');
  return basename;
}

async function downloadModFile(file, modsPath, versionId) {
  const url = new URL(file.url);
  if (url.protocol !== 'https:' || !['cdn.modrinth.com'].includes(url.hostname)) throw new Error('Der Mod-Download stammt nicht von einem erlaubten Modrinth-Server.');
  const filename = validModFilename(file.filename);
  const finalName = filename;
  const finalPath = path.join(modsPath, finalName);
  try { await fs.access(finalPath); return false; } catch {}
  const response = await fetch(url, { headers: { 'User-Agent': 'PietLauncher/0.3.0' }, signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`Mod-Download fehlgeschlagen (${response.status}).`);
  const announcedSize = Number(response.headers.get('content-length') || 0);
  if (announcedSize > MAX_MOD_BYTES) throw new Error('Die Mod-Datei ist größer als 250 MB.');
  const finalUrl = new URL(response.url);
  if (finalUrl.protocol !== 'https:' || finalUrl.hostname !== 'cdn.modrinth.com') throw new Error('Der Mod-Download wurde auf einen nicht erlaubten Server umgeleitet.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_MOD_BYTES) throw new Error('Die Mod-Datei ist leer oder größer als 250 MB.');
  const algorithm = file.hashes?.sha512 ? 'sha512' : file.hashes?.sha1 ? 'sha1' : null;
  if (!algorithm) throw new Error('Für diese Datei gibt es keine Prüfsumme.');
  const expected = file.hashes[algorithm].toLowerCase();
  const actual = crypto.createHash(algorithm).update(buffer).digest('hex');
  if (actual !== expected) throw new Error('Die Mod-Datei hat die erwartete Prüfsumme nicht. Der Download wurde verworfen.');
  const safeId = String(versionId || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 12);
  const uniquePath = await uniqueFilename(modsPath, finalName, safeId);
  await fs.writeFile(uniquePath, buffer, { flag: 'wx' });
  return true;
}

async function uniqueFilename(folder, filename, versionId) {
  const ext = path.extname(filename);
  const stem = path.basename(filename, ext);
  let candidate = path.join(folder, filename);
  try { await fs.access(candidate); candidate = path.join(folder, `${stem}-${versionId || 'copy'}${ext}`); } catch {}
  try { await fs.access(candidate); candidate = path.join(folder, `${stem}-${versionId || 'copy'}-${Date.now()}${ext}`); } catch {}
  return candidate;
}

async function getCompatibleModrinthVersion(project, gameVersion, loader) {
  const versions = await fetchJson(`${MODRINTH}/project/${encodeURIComponent(project)}/version`);
  const compatible = versions.filter(version =>
    (version.game_versions || []).includes(gameVersion) &&
    (version.loaders || []).includes(loader) &&
    version.status === 'listed'
  );
  const selected = compatible.find(version => version.version_type === 'release') || compatible[0];
  if (!selected) throw new Error('Für diese Minecraft-Version und diesen Mod-Loader wurde keine kompatible Version gefunden.');
  return selected;
}

async function installModrinthProject(projectId, instance, visited, installed) {
  if (visited.has(projectId)) return;
  if (visited.size > 16) throw new Error('Zu viele Mod-Abhängigkeiten; Installation wurde gestoppt.');
  visited.add(projectId);
  const version = await getCompatibleModrinthVersion(projectId, instance.gameVersion, instance.loader);
  for (const dependency of version.dependencies || []) {
    if (dependency.dependency_type !== 'required') continue;
    const depId = dependency.project_id;
    if (depId) await installModrinthProject(depId, instance, visited, installed);
  }
  const file = (version.files || []).find(item => item.primary) || version.files?.[0];
  if (!file) throw new Error('Für diese Mod-Version wurde keine Datei gefunden.');
  const modsPath = dataPath('instances', instance.id, 'mods');
  await ensureDir(modsPath);
  const downloaded = await downloadModFile(file, modsPath, version.id);
  if (downloaded) installed.push(file.filename);
}

async function installModrinth({ projectId, instanceId }) {
  const instances = await listInstances();
  const instance = instances.find(item => item.id === instanceId);
  if (!instance) throw new Error('Bitte wähle zuerst eine Instanz aus.');
  if (instance.loader !== 'fabric') throw new Error('Mods aus Modrinth können derzeit nur in einer Fabric-Instanz installiert werden.');
  const installed = [];
  await installModrinthProject(String(projectId), instance, new Set(), installed);
  return { installed, message: installed.length ? `${installed.length} Mod-Datei(en) installiert.` : 'Diese Mod und ihre Abhängigkeiten sind bereits installiert.' };
}

async function installCurseForge({ modId, instanceId }) {
  const instances = await listInstances();
  const instance = instances.find(item => item.id === instanceId);
  if (!instance) throw new Error('Bitte wähle zuerst eine Instanz aus.');
  if (instance.loader !== 'fabric') throw new Error('CurseForge-Mods können derzeit nur in einer Fabric-Instanz installiert werden.');
  const apiKey = await loadCurseForgeKey();
  if (!apiKey) throw new Error('Für CurseForge wird ein freigegebener API-Schlüssel benötigt.');
  if (!/^\\d+$/.test(String(modId))) throw new Error('Ungültige CurseForge-Mod-ID.');
  const headers = { 'x-api-key': apiKey };
  const params = new URLSearchParams({ gameVersion: instance.gameVersion, modLoaderType: '4', pageSize: '20' });
  const filesResponse = await fetchJson(`${CURSEFORGE}/mods/${modId}/files?${params}`, { headers });
  const candidates = (filesResponse.data || []).filter(file =>
    file.isAvailable !== false && file.gameVersions?.includes(instance.gameVersion) &&
    file.fileName?.toLowerCase().endsWith('.jar')
  );
  const candidate = candidates[0];
  if (!candidate) throw new Error('Für diese Mod wurde keine passende Fabric-JAR für die gewählte Version gefunden.');
  const details = await fetchJson(`${CURSEFORGE}/mods/${modId}/files/${candidate.id}`, { headers });
  const file = details.data || candidate;
  if (!file.downloadUrl) throw new Error('CurseForge stellt für diese Datei keinen direkten Download bereit. Öffne die Mod-Seite zum Download.');
  const url = new URL(file.downloadUrl);
  if (url.protocol !== 'https:' || !(url.hostname === 'forgecdn.net' || url.hostname.endsWith('.forgecdn.net'))) {
    throw new Error('Der Mod-Download stammt nicht von einem erlaubten CurseForge-Server.');
  }
  const filename = validModFilename(file.fileName || candidate.fileName);
  const modsPath = dataPath('instances', instanceId, 'mods');
  await ensureDir(modsPath);
  const outputPath = await uniqueFilename(modsPath, filename, String(file.id));
  const response = await fetch(url, { headers: { ...headers, 'User-Agent': 'PietLauncher/0.3.0' }, signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`CurseForge-Download fehlgeschlagen (${response.status}).`);
  const announcedSize = Number(response.headers.get('content-length') || file.fileLength || 0);
  if (announcedSize > MAX_MOD_BYTES) throw new Error('Die Mod-Datei ist größer als 250 MB.');
  const finalUrl = new URL(response.url);
  if (finalUrl.protocol !== 'https:' || !(finalUrl.hostname === 'forgecdn.net' || finalUrl.hostname.endsWith('.forgecdn.net'))) throw new Error('Der CurseForge-Download wurde auf einen nicht erlaubten Server umgeleitet.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_MOD_BYTES) throw new Error('Die Mod-Datei ist leer oder größer als 250 MB.');
  const hash = (file.hashes || []).find(item => item.algo === 1);
  if (!hash) throw new Error('Für diese Datei gibt es keine SHA-1-Prüfsumme.');
  const actual = crypto.createHash('sha1').update(buffer).digest('hex');
  if (actual.toLowerCase() !== String(hash.value).toLowerCase()) throw new Error('Die Mod-Datei hat die erwartete Prüfsumme nicht. Der Download wurde verworfen.');
  await fs.writeFile(outputPath, buffer, { flag: 'wx' });
  return { installed: [filename], message: 'CurseForge-Mod wurde installiert.' };
}

function setWindow(window) { windowRef = window; }

module.exports = {
  setWindow, signIn, getAccount, signOut, getVersions, listInstances, createInstance,
  deleteInstance, launchInstance, searchModrinth, searchCurseForge, saveCurseForgeKey,
  installModrinth, installCurseForge
};
