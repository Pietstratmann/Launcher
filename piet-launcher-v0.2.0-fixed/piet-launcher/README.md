# Piet Launcher v0.3.0

Windows 10/11 desktop app built with Electron, with a black and purple interface.

## Start the launcher

1. Install Node.js 20 or newer.
2. Open a terminal in this project folder.
3. Run `npm install`.
4. Run `npm start`.

## Microsoft account

Choose **Mit Microsoft anmelden**. The launcher opens Microsoft's device sign-in page and shows a one-time code. Enter the code on Microsoft's page yourself. The launcher never asks for or receives your Microsoft password.

The launcher retrieves a Minecraft Java profile through Microsoft/Xbox/Minecraft authentication. It does not provide offline or unlicensed access. Authentication tokens are stored in the user's Windows-protected app storage using Electron's `safeStorage`; only the Minecraft profile name and ID are shown to the interface.

A Microsoft account must own or otherwise have access to Minecraft: Java Edition to launch the game.

## Minecraft instances

Create separate **Vanilla** or **Fabric** instances. Each instance has its own game folder, mods folder, and settings. The first launch downloads the selected Minecraft release and its required files through Minecraft Launcher Core. The launcher currently lists official releases and supports Fabric; Forge and NeoForge are not implemented yet.

Java must be installed and available on Windows as `java` for the game process to start.

## Mods

- **Modrinth:** search for mods that match the selected instance's Minecraft version and loader. The launcher installs compatible Fabric files and required Modrinth dependencies, then verifies their published SHA-1 or SHA-512 hash.
- **CurseForge:** search and install Fabric mods for the selected Minecraft version. CurseForge requires an API key approved for third-party use. Apply using [CurseForge's API key instructions](https://support.curseforge.com/support/solutions/articles/9000208346); the key is encrypted on this PC and is not included in the repository. Downloads are checked against the SHA-1 hash supplied by CurseForge.

Mods run as third-party code inside Minecraft. Only install projects you trust.

## Windows installer

Run `BUILD-WINDOWS.bat` or `npm run dist`. The installer is written to the `release` folder.

## Launcher updates

The existing GitHub Release updater remains in the project. Its release configuration is unchanged in this feature update.

## Local data

Settings, encrypted authentication cache, instances, mods and worlds are stored below Electron's `app.getPath('userData')`. Removing an instance deletes that instance's folder, including its worlds and mods.

## Current features

- Microsoft device sign-in for Minecraft Java
- Vanilla and Fabric instances with isolated folders
- Minecraft release list and launch preparation
- Modrinth search and compatible mod installation
- CurseForge search and installation when an approved API key is configured
- Existing GitHub Release updater
