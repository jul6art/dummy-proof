import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readProgress } from '@dummy-proof/engine';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, session, shell } from 'electron';
import { detectAgent } from './agent.ts';
import type { Project, Settings } from './api.ts';
import { opensOutside } from './links.ts';
import { menuOf } from './menu.ts';
import { origin, scheme, serve } from './page.ts';
import { type KnownProject, ProgressReader, ProjectList } from './projects.ts';
import { checkSettings, defaultSettings, readSettings, writeSettings } from './settings.ts';

const beside = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Answers the interface, and nobody else. */
function answer(channel: string, act: (message: unknown) => unknown): void {
  ipcMain.handle(channel, ({ senderFrame }, message: unknown) => {
    if (senderFrame?.origin !== origin) throw new Error('Not the interface');
    return act(message);
  });
}

function apply({ theme, language }: Settings): void {
  // The style sheets follow this one, through prefers-color-scheme.
  nativeTheme.themeSource = theme;
  const menu = menuOf(language, { platform: process.platform, development: !app.isPackaged });
  Menu.setApplicationMenu(menu && Menu.buildFromTemplate(menu));
}

function serveSettings(): void {
  const file = join(app.getPath('userData'), 'settings.json');
  let settings = readSettings(file, defaultSettings(app.getPreferredSystemLanguages()));
  apply(settings);
  answer('settings:read', () => settings);
  answer('settings:save', (message) => {
    const asked = checkSettings(message);
    writeSettings(file, asked);
    settings = asked;
    apply(asked);
  });
}

function serveProjects(window: BrowserWindow): void {
  const list = new ProjectList(join(app.getPath('userData'), 'projects.json'));
  const progresses = new ProgressReader(readProgress);
  const describe = async ({ path, name }: KnownProject): Promise<Project> => {
    const progress = await progresses.of(path);
    return progress ? { path, name, progress } : { path, name };
  };
  const pick = async (property: 'openDirectory' | 'openFile') => {
    const { filePaths } = await dialog.showOpenDialog(window, { properties: [property, 'createDirectory'] });
    return filePaths[0];
  };
  answer('projects:list', () => Promise.all(list.all().map(describe)));
  answer('folder:choose', async () => {
    const picked = await pick('openDirectory');
    if (!picked) return undefined;
    // One folder, one path: a link to it is not another project.
    const path = await realpath(picked);
    list.chosen(path);
    return path;
  });
  answer('brief:choose', () => pick('openFile'));
  answer('projects:open', (message) => describe(list.opened(list.check(message), new Date())));
  answer('projects:forget', (message) => list.forget(list.check(message)));
}

async function open(): Promise<void> {
  const { defaultSession } = session;
  defaultSession.protocol.handle(scheme, serve(beside('../ui')));
  // Electron grants a page every permission, unless it is told otherwise.
  defaultSession.setPermissionRequestHandler((_contents, _permission, decide) => decide(false));
  defaultSession.setPermissionCheckHandler(() => false);
  // Except on macOS, it would download its dictionaries.
  defaultSession.setSpellCheckerEnabled(false);
  serveSettings();

  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    useContentSize: true,
    minWidth: 800,
    minHeight: 560,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0F1317' : '#F5F6F7',
    webPreferences: {
      preload: beside('./preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  serveProjects(window);
  answer('agent:detect', detectAgent);
  // Fired for the page and for its frames.
  window.webContents.on('will-frame-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (opensOutside(url)) shell.openExternal(url).catch(console.error);
    return { action: 'deny' };
  });
  window.once('ready-to-show', () => window.show());
  // The base components have a page of their own. An installed app never goes to it.
  const screen = app.isPackaged ? '' : (process.env.DUMMY_PROOF_SCREEN ?? '');
  await window.loadURL(`${origin}/index.html${screen && `#${screen}`}`);
}

// Before the app is ready, or never.
protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true } }]);

app.on('window-all-closed', () => app.quit());

// Not awaited at the top level: Electron is ready only once this module has finished loading.
app
  .whenReady()
  .then(open)
  .catch((error: unknown) => {
    // Without its interface the app is a process nobody can see or close.
    console.error(error);
    app.exit(1);
  });
