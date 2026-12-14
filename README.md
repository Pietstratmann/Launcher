# Piet Launcher v0.2.0

Windows 10/11 Desktop-App (Electron), dunkles Schwarz-Lila-Design.

## Start im Entwicklungsmodus

1. Node.js 20 oder neuer installieren.
2. In diesem Ordner ein Terminal öffnen.
3. `npm install` ausführen.
4. `npm start` ausführen.

## Windows-Installer bauen

`BUILD-WINDOWS.bat` doppelklicken oder `npm run dist` ausführen. Der Installer liegt danach im Ordner `release`.

## Update-System (GitHub Releases)

Der Launcher verwendet `electron-updater`. Die Update-Oberfläche und die Prüfung sind eingebaut. Damit veröffentlichte Updates tatsächlich gefunden werden, muss vor dem ersten Release in `package.json` unter `build.publish` der GitHub-Benutzername anstelle von `PIET_GITHUB_NAME_HERE` eingetragen werden. Das Repository muss `piet-launcher` heißen.

Für ein Release:

1. GitHub-Repository `piet-launcher` erstellen.
2. `build.publish.owner` in `package.json` auf den eigenen GitHub-Benutzernamen setzen.
3. Versionsnummer in `package.json` bei jeder Veröffentlichung erhöhen.
4. `npm install` und `npm run dist` ausführen.
5. Installer sowie die von electron-builder erzeugten Dateien `latest.yml` und `.blockmap` als Assets einer GitHub-Release veröffentlichen.

Erst nach Veröffentlichung eines Releases kann die Update-Funktion produktiv Updates herunterladen. Im Entwicklungsmodus ist sie absichtlich deaktiviert. Die automatische Installation erfolgt beim Beenden der App; ein bereits heruntergeladenes Update kann über „Jetzt neu starten“ installiert werden.

## Datenschutz / Nutzerdaten

App-Einstellungen und Minecraft-Instanzen sollten künftig im Benutzerprofil (`app.getPath('userData')` bzw. einem eigenen Minecraft-Verzeichnis) gespeichert werden, nicht im Installationsordner. Der NSIS-Installer aktualisiert die Programmdateien; persönliche Spieldaten werden dadurch nicht absichtlich gelöscht.

## Aktueller Funktionsumfang

Die Update-Integration ist vorbereitet. Microsoft-Anmeldung, Minecraft-Download/-Start und Mod-Store sind noch nicht implementiert.
