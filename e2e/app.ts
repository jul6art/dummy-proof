import { type ChildProcess, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { State } from '@dummy-proof/engine';
import { type ElectronApplication, _electron as electron, expect, type Page, test } from '@playwright/test';
import type { Settings } from '../packages/app/electron/api.ts';
import { settleIn } from './keys.ts';

export const appFolder: string = fileURLToPath(new URL('../packages/app', import.meta.url));
export const fakeAgent: string = fileURLToPath(new URL('./fake-agent/bin', import.meta.url));
export const fakeShell: string = fileURLToPath(new URL('./fake-agent/shell', import.meta.url));
const quiet = fileURLToPath(new URL('./quiet.cjs', import.meta.url));
export const electronPath = createRequire(join(appFolder, 'package.json'))('electron') as string;

const axe = readFile(fileURLToPath(new URL('../node_modules/axe-core/axe.min.js', import.meta.url)), 'utf8');
/** The faults that hold a project back when its person asks for it. What a page of their product has is its own affair. */
const looksFor = `axe.run(document, { resultTypes: ['violations'], iframes: false }).then(({ violations }) =>
  violations.filter(({ impact }) => ['serious', 'critical'].includes(impact)).flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => [id, String(target), failureSummary].join(' | '))))`;

/** Keeps an image of a screen, for somebody to look at it, and holds the screen to what the app asks of the ones of a project. */
export async function photograph(page: Page, file: string): Promise<void> {
  await page.screenshot({ path: test.info().outputPath(file), scale: 'css' });
  expect(await page.evaluate(`${await axe};${looksFor}`), file).toEqual([]);
}

/** The folders of a PATH that hold an agent, whatever the system calls its file. */
export function agentsOn(path: string): string[] {
  const names = ['claude', 'codex'].flatMap((name) =>
    ['', '.exe', '.cmd', '.bat', '.ps1'].map((end) => name + end),
  );
  return path.split(delimiter).filter((folder) => names.some((name) => existsSync(join(folder, name))));
}

/** The state of a project, as the engine writes it. The batch is one of seven. */
export function stateOf(stage: number, batch?: number): State {
  if (!batch) return { schema: 1, stage, status: 'open', batches: [] };
  const batches = Array.from({ length: 7 }, (_, i) => {
    const status = i + 1 < batch ? 'done' : i + 1 === batch ? 'in-progress' : 'todo';
    return { id: `batch-${i + 1}`, status } as const;
  });
  return { schema: 1, stage, status: 'open', batch: `batch-${batch}`, batches };
}

/** The environment of a machine where the only agent is the fake one. */
export function environment(
  machine: NodeJS.ProcessEnv = process.env,
  installed = true,
): Record<string, string> {
  const entries = Object.entries(machine).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  );
  // Windows calls it "Path": a second spelling would leave two variables, and either could win.
  const path = entries.find(([name]) => name.toUpperCase() === 'PATH')?.[1] ?? '';
  const others = entries.filter(([name]) => name.toUpperCase() !== 'PATH');
  const real = new Set(agentsOn(path));
  const kept = path.split(delimiter).filter((folder) => !real.has(folder));
  return {
    ...Object.fromEntries(others),
    PATH: [...(installed ? [fakeAgent] : []), ...kept].join(delimiter),
    SHELL: fakeShell,
    // Node can share its folder with the real agent, and leave the path with it.
    DUMMY_PROOF_NODE: process.execPath,
  };
}

export interface Options {
  /** Where the built app is. */
  folder?: string;
  /** What the person chose. The rest is as on a first launch. */
  settings?: Partial<Settings>;
  /** What the app tells when the person looks elsewhere. In a test, the system shows nothing unless it is said. */
  alerts?: object;
  /** The page of the base components, which only a development build can open. */
  screen?: 'components';
  /** Whether the fake agent is installed on the machine. */
  agent?: boolean;
  /** What the person has in their environment. */
  env?: Record<string, string>;
  /** Arguments of Electron itself. */
  before?: string[];
  /** Arguments that replace the rule cutting the app off the network. */
  network?: string[];
}

/** With all that it started: Windows leaves these alone, and a test waits for them before it ends. */
function stop(app: ChildProcess): void {
  if (process.platform !== 'win32') app.kill('SIGKILL');
  else spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'], { stdio: 'ignore' });
}

const running = new Set<ElectronApplication>();
// A test that failed leaves its app open, on the question it asks before it closes.
test.afterEach(() => {
  for (const app of running) stop(app.process());
  running.clear();
});

/** Closes the app, and says yes when it asks about the agents still running. */
export async function quit(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ dialog }) => {
    Object.assign(dialog, { showMessageBox: async () => ({ response: 0, checkboxChecked: false }) });
  });
  await app.close();
}

/** Starts the built app on its own data folder, with no network and the fake agent in place of the real one. */
export async function launch(userData: string, options: Options = {}): Promise<ElectronApplication> {
  const file = join(userData, 'settings.json');
  if (options.settings || !existsSync(file)) {
    // Not the language and the theme of the machine: the tests say the same thing everywhere.
    await mkdir(userData, { recursive: true });
    await writeFile(file, JSON.stringify(options.settings ?? { theme: 'dark', language: 'en' }));
  }
  const alerts = join(userData, 'alerts.json');
  if (options.alerts || !existsSync(alerts))
    await writeFile(alerts, JSON.stringify(options.alerts ?? { notices: false }));
  await settleIn(userData);
  const network = options.network ?? ['--host-resolver-rules=MAP * ~NOTFOUND'];
  const app = await electron.launch({
    executablePath: electronPath,
    // Playwright would impose its light theme over the one the app chose.
    colorScheme: null,
    args: [
      '-r',
      quiet,
      // Nobody hears the tests.
      '--mute-audio',
      // The keychain of the person is left alone: this one is a word that Chromium knows.
      '--use-mock-keychain',
      ...(options.before ?? []),
      ...network,
      options.folder ?? appFolder,
      `--user-data-dir=${userData}`,
    ],
    env: {
      ...environment(process.env, options.agent),
      // A test says when a project goes on by itself: each step is there to be looked at otherwise.
      DUMMY_PROOF_PACE: 'waits',
      ...options.env,
      ...(options.screen ? { DUMMY_PROOF_SCREEN: options.screen } : {}),
    },
  });
  running.add(app);
  app.once('close', () => running.delete(app));
  // The screen of a Windows machine that nobody sits at is smaller than the window: it would be cut, and its terminal too.
  if (process.platform === 'win32')
    app
      .firstWindow()
      .then((window) => window.setViewportSize({ width: 1440, height: 900 }))
      .catch(() => {});
  return app;
}
