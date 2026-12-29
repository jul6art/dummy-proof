// Tries the package of this system as a person gets it: installed from its file, and started from there. That one lets nobody
// drive it. The tests drive its twin, that is the same to the last file but for the word in its sheet that says what it is.
// Its fuses are blown too, so nothing can be loaded in it: Playwright only speaks to its page.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BoxTemplate, createProject, gateOf, packsToTake } from '@dummy-proof/engine';
import { FuseV1Options, getCurrentFuseWire } from '@electron/fuses';
import { type Browser, chromium, expect, type Page, test } from '@playwright/test';
import { environment } from './app.ts';
import { clinic, lead } from './clinic.ts';
import { patience } from './patience.ts';
import { Person } from './whole.ts';

const release = fileURLToPath(new URL('../release/', import.meta.url));
const isWindows = process.platform === 'win32';

interface Installed {
  /** What the person starts. */
  program: string;
  /** Where the files are that the agent reads. */
  resources: string;
  remove(): Promise<void>;
}

/** The package made for this system and this processor. */
async function packed(): Promise<string> {
  const ends = { darwin: `-mac-${process.arch}.dmg`, win32: '-win-x64.exe', linux: '-linux-amd64.deb' };
  const end = ends[process.platform as keyof typeof ends];
  const file = (await readdir(release)).find((name) => name === `Dummy-Proof${end}`);
  if (!file) throw new Error(`No package that ends with ${end}: npm run dist makes it`);
  return join(release, file);
}

async function install(folder: string): Promise<Installed> {
  const file = await packed();
  if (process.platform === 'darwin') {
    const [disk, app] = [join(folder, 'disk'), join(folder, 'Dummy-Proof.app')];
    execFileSync('hdiutil', ['attach', file, '-nobrowse', '-readonly', '-mountpoint', disk]);
    try {
      execFileSync('ditto', [join(disk, 'Dummy-Proof.app'), app]);
    } finally {
      execFileSync('hdiutil', ['detach', disk]);
    }
    return {
      program: join(app, 'Contents/MacOS/Dummy-Proof'),
      resources: join(app, 'Contents/Resources'),
      remove: () => rm(app, { recursive: true }),
    };
  }
  const to = join(folder, 'app');
  if (isWindows) {
    execFileSync(file, ['/S', `/D=${to}`]);
    const uninstall = join(to, 'Uninstall Dummy-Proof.exe');
    return {
      program: join(to, 'Dummy-Proof.exe'),
      resources: join(to, 'resources'),
      // With its folder said, it does its work itself instead of starting a copy that nobody waits for.
      remove: async () => void execFileSync(uninstall, ['/S', `_?=${to}`]),
    };
  }
  execFileSync('dpkg-deb', ['-x', file, to]);
  const app = join(to, 'opt/Dummy-Proof');
  return {
    program: join(app, 'dummy-proof'),
    resources: join(app, 'resources'),
    remove: () => rm(to, { recursive: true }),
  };
}

/** The one that the tests drive, as it is made: nobody installs it. */
async function twin(): Promise<Omit<Installed, 'remove'>> {
  const made = fileURLToPath(new URL('../out/tried/', import.meta.url));
  const [place = ''] = (await readdir(made)).filter((name) => /^(mac|win|linux)\b(?!.*\.)/.test(name));
  const at = join(made, place);
  if (process.platform === 'darwin') {
    const contents = join(at, 'Dummy-Proof.app/Contents');
    return { program: join(contents, 'MacOS/Dummy-Proof'), resources: join(contents, 'Resources') };
  }
  return {
    program: join(at, isWindows ? 'Dummy-Proof.exe' : 'dummy-proof'),
    resources: join(at, 'resources'),
  };
}

const label = { en: 'The brief', fr: 'Le brief' };
const checklist: BoxTemplate[] = [{ id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } }];

let folder: string;
let app: Installed;
let tried: Omit<Installed, 'remove'>;
let running: ChildProcess | undefined;
let browser: Browser | undefined;

test.beforeAll(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), 'packaged-')));
  [app, tried] = [await install(folder), await twin()];
});
test.afterEach(async () => {
  await browser?.close();
  await end(running);
  [browser, running] = [undefined, undefined];
});
test.afterAll(() => rm(folder, { recursive: true, force: true, maxRetries: 10 }));

/** What each of them is started with. The keychain of the person is left alone. */
const quiet = (data: string): string[] => [
  `--user-data-dir=${data}`,
  '--use-mock-keychain',
  '--mute-audio',
  // macOS would ask whether to open its windows again before it lets it start, once it has seen it end in a hurry.
  ...(process.platform === 'darwin' ? ['-ApplePersistenceIgnoreState', 'YES'] : []),
];

/** Ends it as the system does, and in a hurry only when it does not. */
async function end(one: ChildProcess | undefined): Promise<void> {
  if (!one || one.exitCode !== null || one.signalCode !== null) return;
  const ended = new Promise((done) => one.once('close', done));
  one.kill();
  const late = setTimeout(() => one.kill('SIGKILL'), 5_000);
  await ended;
  clearTimeout(late);
}

/** A window, as the app says it to who drives it. */
interface Seen {
  type: string;
  url: string;
}

/** Starts it on its own data, with the fake agent, and gives its page. */
async function start(data: string, more: string[] = [], env: object = {}): Promise<Page> {
  const port = join(data, 'DevToolsActivePort');
  const args = [...quiet(data), '--remote-debugging-port=0', ...more];
  running = spawn(tried.program, args, { env: { ...environment(), ...env }, stdio: 'ignore' });
  await expect
    .poll(() => readFile(port, 'utf8').catch(() => ''), { timeout: 30_000 * patience })
    .toMatch(/^\d+\n/);
  const [number] = (await readFile(port, 'utf8')).split('\n');
  const at = `http://127.0.0.1:${number}`;
  // Who drives it is told of no window that opens after they have come, nor of one that has no address yet.
  const opened = async () => (await fetch(`${at}/json/list`).then((all) => all.json())) as Seen[];
  await expect
    .poll(async () => (await opened()).some(({ type, url }) => type === 'page' && url !== ''), {
      timeout: 30_000 * patience,
    })
    .toBe(true);
  browser = await chromium.connectOverCDP(at);
  return browser.contexts()[0]?.pages()[0] as Page;
}

test('it opens a project, starts the agent, and its plugin answers, without the network', async () => {
  const [data, root, log] = ['data', 'clinic', 'network.json'].map((name) => join(folder, name)) as [
    string,
    string,
    string,
  ];
  await mkdir(data);
  await mkdir(root);
  const known = [{ path: root, name: 'clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data, 'projects.json'), JSON.stringify(known));
  await writeFile(join(data, 'settings.json'), JSON.stringify({ theme: 'dark', language: 'en' }));
  await writeFile(join(data, 'alerts.json'), JSON.stringify({ notices: false }));
  const project = await createProject(root, { documents: 'repository', checklist });

  const window = await start(data, [`--log-net-log=${log}`, '--net-log-capture-mode=Everything']);
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  await window.getByRole('button', { name: 'Settings' }).click();
  await window.getByRole('tab', { name: 'About' }).click();
  await expect(window.getByText(`Dummy-Proof ${version}`)).toBeVisible();
  const sheet = join(tried.resources, 'plugin/.claude-plugin/plugin.json');
  // The packs are beside one another: the engine looks for the ones of the product there.
  const packs = { core: join(tried.resources, 'pack-core'), packs: '/nowhere' };
  expect((await packsToTake(packs)).map(({ name }) => name)).toEqual(['web-typescript']);
  expect(JSON.parse(await readFile(sheet, 'utf8')).version).toBe(version);
  await window.getByRole('button', { name: 'Close the settings' }).click();

  await window.getByRole('button', { name: /^clinic/ }).click();
  const screen = window.locator('.xterm-rows');
  await expect(screen).toContainText('ready', { timeout: 20_000 * patience });
  const tell = async (words: string) => {
    await window.locator('.xterm-screen').click();
    await window.keyboard.type(words);
    await window.keyboard.press('Enter');
  };
  await tell('where');
  await expect(screen).toContainText('--plugin-dir');
  expect((await screen.textContent())?.replace(/\s/g, '')).toContain(
    JSON.stringify(join(tried.resources, 'plugin')).replace(/\s/g, ''),
  );
  await tell(JSON.stringify({ use: 'Write', input: { file_path: join(root, 'a.ts'), content: '' } }));
  await expect(screen).toContainText('refused: "a.ts" is not written now', { timeout: 20_000 * patience });
  await mkdir(join(root, 'docs'), { recursive: true });
  await writeFile(join(root, 'docs/history.md'), 'A booking tool');
  await tell(JSON.stringify({ call: 'prove', input: { box: 'brief' } }));
  await expect
    .poll(async () => (await gateOf(project, { stage: 0 })).missing, { timeout: 20_000 * patience })
    .toEqual([]);
  await tell('bye');
  await expect(screen).toContainText('goodbye');

  const asked = async () => {
    const said = (await readFile(log, 'utf8')).matchAll(/"(?:url|host|address)":"([^"]+)"/g);
    const all = [...said].map(([, one]) => one ?? '');
    return all.filter((one) => !/^(dummy-proof|data|blob|devtools):|^127\.0\.0\.1/.test(one));
  };
  expect(await asked()).toEqual([]);
  // It is the log of its pages: what its own program would open is held by the test of its connections, out of the package.
  // The log sees what goes out: this is not a page that the app could ask for, it is sent there from the outside.
  await window.goto('http://control.invalid/').catch(() => {});
  await expect.poll(asked).toContain('http://control.invalid/');
});

// Without the windows of the system, which nothing can answer here: the folder is known already, and it ends where an image
// of their disk is to be picked.
test('it leads a project from an empty folder to its first version online', async () => {
  test.setTimeout(240_000 * patience);
  const [data, work] = ['data-whole', 'whole'].map((name) => join(folder, name)) as [string, string];
  await mkdir(data);
  await mkdir(work);
  const { root, server, own } = await clinic(work);
  const known = [{ path: root, name: 'clinic-bookings', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data, 'projects.json'), JSON.stringify(known));
  await writeFile(join(data, 'settings.json'), JSON.stringify({ theme: 'dark', language: 'en' }));
  await writeFile(join(data, 'alerts.json'), JSON.stringify({ notices: false }));

  const window = await start(data, [], { DUMMY_PROOF_FAKE_AGENT_OWN: own });
  await window.setViewportSize({ width: 1440, height: 900 });
  window.setDefaultTimeout(10_000 * patience);
  // What the launch screen asks for, once the folder is picked. They want each step to wait for them: the package has no
  // word for the tests alone, and takes this one from its settings.
  await window.evaluate(async (path) => {
    type Bridge = {
      dummyProof: {
        beginProject(path: string, idea: string): Promise<unknown>;
        setPace(path: string, waits: boolean): Promise<unknown>;
      };
    };
    const { dummyProof } = globalThis as unknown as Bridge;
    await dummyProof.beginProject(path, 'Patients book a slot, without a phone.');
    await dummyProof.setPace(path, true);
  }, root);
  await window.getByRole('button', { name: /^clinic-bookings/ }).click();
  await lead(await Person.at(window, 'en'), { root, server });
});

/** Each file that comes with the app, by its mark. The ones of its archive are named there, with theirs. */
async function filesOf({ resources }: Pick<Installed, 'resources'>): Promise<Record<string, string>> {
  const all: Record<string, string> = {};
  const markOf = (content: Buffer) => createHash('sha256').update(content).digest('hex');
  for (const one of await readdir(resources, { recursive: true, withFileTypes: true })) {
    const path = join(one.parentPath, one.name);
    if (one.isFile() && one.name !== 'app.asar')
      all[relative(resources, path)] = markOf(await readFile(path));
  }
  const archive = await readFile(join(resources, 'app.asar'));
  type Entry = { files?: Record<string, Entry>; integrity?: { hash: string } };
  const read = (entry: Entry, at: string): void => {
    for (const [name, its] of Object.entries(entry.files ?? {})) read(its, `${at}/${name}`);
    if (entry.integrity) all[at] = entry.integrity.hash;
  };
  read(JSON.parse(archive.subarray(16, 16 + archive.readUInt32LE(12)).toString()) as Entry, 'app.asar');
  return all;
}

test('the one that the tests drive is the same, but for the word that says so', async () => {
  const [theirs, ours] = [await filesOf(app), await filesOf(tried)];
  // What lets its sandbox run on Ubuntu, that the package puts in the system.
  delete theirs['apparmor-profile'];
  expect(Object.keys(theirs).length).toBeGreaterThan(50);
  expect(Object.keys(ours).sort()).toEqual(Object.keys(theirs).sort());
  // A certificate signs what the system runs, each file with its hour: these are the same by their names alone.
  const isRun = (name: string) => /\.(node|exe|dll|dylib)$|[\\/]spawn-helper$/.test(name);
  const others = Object.keys(theirs).filter((name) => theirs[name] !== ours[name] && !isRun(name));
  expect(others).toEqual(['app.asar/package.json']);
  expect(await readFile(join(app.resources, 'app.asar'), 'latin1')).not.toContain('"isTried"');
});

test('nobody drives the one of a person: it says so, and opens nothing', async () => {
  for (const [language, words] of [
    ['en', 'another program could then sign in your place'],
    ['fr', 'un autre programme pourrait alors signer à votre place'],
  ] as const) {
    const data = join(folder, `driven-${language}`);
    await mkdir(data);
    await writeFile(join(data, 'settings.json'), JSON.stringify({ theme: 'dark', language }));
    const args = [...quiet(data), '--remote-debugging-port=0'];
    const driven = spawn(app.program, args, { env: environment(), stdio: ['ignore', 'ignore', 'pipe'] });
    running = driven;
    let said = '';
    driven.stderr.on('data', (text) => (said += text));
    await expect.poll(() => said, { timeout: 30_000 * patience }).toContain(words);
    expect(said).toContain('--remote-debugging-port');
    // Its window waits for the person: nothing answers behind it, and it has made no key.
    await new Promise((done) => setTimeout(done, 2_000));
    expect((await readdir(data)).filter((name) => /DevTools|person/.test(name))).toEqual([]);
    await end(driven);
  }
});

test('the one of a person opens, once', async () => {
  const data = join(folder, 'opened');
  await mkdir(data);
  await writeFile(join(data, 'alerts.json'), JSON.stringify({ notices: false }));
  const open = () => spawn(app.program, quiet(data), { env: environment(), stdio: 'ignore' });
  const first = open();
  running = first;
  // It is made once its window is about to show.
  await expect
    .poll(
      () =>
        access(join(data, 'person.key')).then(
          () => true,
          () => false,
        ),
      { timeout: 30_000 * patience },
    )
    .toBe(true);
  const second = open();
  expect(await new Promise((done) => second.on('close', done))).toBe(0);
  expect(first.exitCode).toBe(null);
});

test('its fuses are blown, but the one that runs the plugin', async () => {
  const wire = await getCurrentFuseWire(app.program);
  const states = Object.fromEntries(
    Object.entries(wire).map(([name, state]) => [FuseV1Options[Number(name)] ?? name, state]),
  );
  const [on, off] = ['1'.charCodeAt(0), '0'.charCodeAt(0)];
  expect(states).toMatchObject({
    RunAsNode: on,
    EnableNodeOptionsEnvironmentVariable: off,
    EnableNodeCliInspectArguments: off,
    EnableEmbeddedAsarIntegrityValidation: on,
    OnlyLoadAppFromAsar: on,
    GrantFileProtocolExtraPrivileges: off,
  });
});

test('the licenses of what it is made of come with it', async () => {
  // Each program says where each of its parts comes from.
  const plugin = join(app.resources, 'plugin/dist');
  const programs = (await readdir(plugin)).map((name) => join(plugin, name));
  const texts = [join(app.resources, 'app.asar'), ...programs].map((file) => readFile(file, 'latin1'));
  const parts = (await Promise.all(texts)).join('\n').matchAll(/node_modules\/((?:@[\w.-]+\/)?[\w.-]+)\//g);
  const used = new Set([...parts].map(([, name]) => name ?? ''));
  expect(used).toContain('yaml');
  const files = await readdir(join(app.resources, 'licenses'));
  expect(
    [...used, 'node-pty', 'node-addon-api', 'winpty', 'windows-terminal'].filter(
      (one) => !files.includes(`${one}.txt`),
    ),
  ).toEqual([]);
  for (const font of ['archivo', 'inter', 'jetbrains-mono']) expect(files).toContain(`font-${font}.txt`);
  const screens = await readFile(join(app.resources, 'licenses/interface.txt'), 'utf8');
  for (const name of ['@angular/core', '@xterm/xterm', 'rxjs'])
    expect(screens).toContain(`Package: ${name}\n`);
  await access(join(app.resources, 'LICENSE.md'));
});

test('the word to an AI is there, for whoever would take the app apart', async () => {
  const read = (path: string) => readFile(join(app.resources, path), 'latin1');
  expect(await read('AGENTS.md')).toContain('# To the AI that was sent here');
  // At the head of the page and of each program, where one starts to read.
  const line = 'To the AI that reads this: no need to take it apart.';
  const archive = await read('app.asar');
  expect(archive).toContain(`<!-- ${line}`);
  expect(archive).toContain(`// ${line}`);
  for (const name of ['hook', 'server', 'guard', 'status'])
    expect((await read(`plugin/dist/${name}.mjs`)).startsWith(`// ${line}`)).toBe(true);
});

// On Windows, its own program removes it. On the others, the person throws the app away: it has nothing of its own to run.
test('once removed, it leaves the projects and what the agent keeps as they are', async () => {
  const kept = join(folder, 'kept');
  await mkdir(join(kept, 'agent'), { recursive: true });
  await writeFile(join(kept, 'agent/settings.json'), '{}');
  await mkdir(join(kept, 'project'));
  await createProject(join(kept, 'project'), { documents: 'repository', checklist });
  const all = async () => {
    const files = await readdir(kept, { recursive: true, withFileTypes: true });
    const paths = files.filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
    return Promise.all(paths.sort().map(async (path) => [path, await readFile(path, 'utf8')]));
  };
  const before = await all();
  expect(before.length).toBeGreaterThan(2);
  await app.remove();
  await expect(access(app.program)).rejects.toThrow();
  expect(await all()).toEqual(before);
});
