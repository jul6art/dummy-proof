import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  access,
  appendFile,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer, type RequestListener, type Server } from 'node:http';
import { type AddressInfo, createServer as createListener, type Server as Listener } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addWorkaround,
  type BoxTemplate,
  brandFiles,
  createProject,
  doingOf,
  type Project as EngineProject,
  endReview,
  finishBatch,
  gateOf,
  lookOf,
  openProject,
  prove,
  readPack,
  readState,
  recordsOf,
  rulingsOf,
  setBreakdown,
  setScreens,
  startBatch,
  startReview,
  turnOf,
  untold,
} from '@dummy-proof/engine';
import {
  acceptRecords,
  closeReading,
  fillIdentity,
  lookAt,
  openReading,
  printOfShots,
  takeScreens,
  waive,
} from '@dummy-proof/engine/person';
import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import type { Bridge } from '../packages/app/electron/api.ts';
import {
  appFolder,
  electronPath,
  environment,
  launch,
  type Options,
  photograph,
  quit,
  stateOf,
} from './app.ts';
import { agreeIn, takeOn } from './keys.ts';
import { patience } from './patience.ts';

const closed = {
  text: 'Without an account?',
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'It is simpler',
};
const data = () => test.info().outputPath('data');

const left: string[] = [];
const servers: Server[] = [];
const listeners: Listener[] = [];
test.afterEach(async () => {
  for (const server of servers.splice(0)) server.close().closeAllConnections();
  for (const listener of listeners.splice(0)) listener.close();
  for (const folder of left.splice(0)) await rm(folder, { recursive: true, force: true, maxRetries: 10 });
});

/** Projects the app already knows. */
async function projects(...names: string[]): Promise<string[]> {
  const list = names.map((name, i) => ({
    path: test.info().outputPath('work', name),
    name,
    lastOpened: new Date(Date.UTC(2026, 0, 9 - i)).toISOString(),
  }));
  for (const { path } of list) {
    await mkdir(join(path, '.dummy-proof'), { recursive: true });
    await writeFile(join(path, '.dummy-proof/state.json'), JSON.stringify(stateOf(4, 3)));
  }
  await mkdir(data(), { recursive: true });
  await writeFile(join(data(), 'projects.json'), JSON.stringify(list));
  return list.map(({ path }) => path);
}

/** One the app knows, at its first stage, with the checklist the plugin holds the agent to: a brief to write. */
async function kickoff(name: string): Promise<EngineProject> {
  const root = test.info().outputPath(name);
  await mkdir(root, { recursive: true });
  await mkdir(data(), { recursive: true });
  const known = [{ path: root, name, lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data(), 'projects.json'), JSON.stringify(known));
  const label = { en: 'The brief', fr: 'Le brief' };
  return createProject(root, {
    documents: 'repository',
    checklist: [{ id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } }],
  });
}

/** One the app knows, at the stage of its specs, with the checklist of the pack and the brief of the person. */
async function planning(root: string, adopts = false): Promise<void> {
  const { stages } = await readPack(join(appFolder, '../pack-core'));
  await mkdir(join(root, 'docs'), { recursive: true });
  await mkdir(data(), { recursive: true });
  const known = [{ path: root, name: 'clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data(), 'projects.json'), JSON.stringify(known));
  await writeFile(
    join(root, 'docs/history.md'),
    '# The brief\n\nA booking tool for clinics, without a phone.\n',
  );
  // Nobody said what it is for: it has no frank look.
  const checklist = (stages[1] ?? []).filter(({ when }) => !when);
  await createProject(root, { documents: 'repository', checklist, adopts });
  const file = (name: string) => join(root, '.dummy-proof', name);
  const move = async (from: string, to: string, before: string, after: string) =>
    writeFile(file(to), (await readFile(file(from), 'utf8')).replace(before, after));
  await move('stages/0.yaml', 'stages/1.yaml', 'stage: 0', 'stage: 1');
  await move('state.json', 'state.json', '"stage": 0', '"stage": 1');
}

/** The same project one stage further, with the checklist of the mockups. */
async function mocking(root: string, adopts = false): Promise<void> {
  await planning(root, adopts);
  const { stages } = await readPack(join(appFolder, '../pack-core'));
  const other = `${root}-gate`;
  await mkdir(other);
  await createProject(other, { documents: 'repository', checklist: stages[2] ?? [] });
  const gate = await readFile(join(other, '.dummy-proof/stages/0.yaml'), 'utf8');
  await writeFile(join(root, '.dummy-proof/stages/2.yaml'), gate.replace('stage: 0', 'stage: 2'));
  const state = join(root, '.dummy-proof/state.json');
  await writeFile(state, (await readFile(state, 'utf8')).replace('"stage": 1', '"stage": 2'));
}

/** The same project at its breakdown. */
async function cutting(root: string): Promise<void> {
  await planning(root);
  const { stages } = await readPack(join(appFolder, '../pack-core'));
  const other = `${root}-gate`;
  await mkdir(other);
  await createProject(other, { documents: 'repository', checklist: stages[3] ?? [] });
  const gate = await readFile(join(other, '.dummy-proof/stages/0.yaml'), 'utf8');
  await writeFile(join(root, '.dummy-proof/stages/3.yaml'), gate.replace('stage: 0', 'stage: 3'));
  const state = join(root, '.dummy-proof/state.json');
  await writeFile(state, (await readFile(state, 'utf8')).replace('"stage": 1', '"stage": 3'));
}

/** A project at its development, in a repository: three batches that need each other, accepted, and a runner of their tests. */
async function developing(
  root: string,
  titles: string,
  { needs, specs }: { needs?: Record<string, string[]>; specs?: string } = {},
) {
  await cutting(root);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  for (const [key, value] of [
    ['user.name', 'a'],
    ['user.email', 'a@example.org'],
    ['commit.gpgsign', 'false'],
    ['maintenance.auto', 'false'],
  ] as const)
    git('config', key, value);
  const ids = ['base', 'slots', 'booking'];
  // Each batch has one test, that is green once its code is there.
  const runner =
    "import{existsSync,writeFileSync}from'node:fs';let isRed=false;const cases=['base','slots','booking'].map((id)=>{" +
    "const isThere=existsSync('src/'+id+'.js');isRed||=!isThere;return '<testcase name=\"a\" classname=\"tests/acceptance/'+id+" +
    "'/opens.js\">'+(isThere?'':'<failure/>')+'</testcase>'});writeFileSync('report.xml','<testsuite>'+cases.join('')+" +
    "'</testsuite>');process.exitCode=isRed?1:0";
  await writeFile(join(root, 'run-tests.mjs'), runner);
  await writeFile(join(root, '.gitignore'), 'report.xml\n');
  const command = [process.execPath, 'run-tests.mjs'];
  const tests = {
    command,
    report: 'report.xml',
    acceptance: 'tests/acceptance/{batch}/',
    files: ['tests'],
  };
  const rules = `tests: ${JSON.stringify(tests)}\nwrites: { code: [src, tests] }\nwork: in-series\npush: never\n`;
  await appendFile(join(root, '.dummy-proof/project.yaml'), rules);
  await mkdir(join(root, 'docs/adr'), { recursive: true });
  await mkdir(join(root, 'src'));
  for (const [i, id] of ids.entries()) {
    const words = `# ADR-000${i + 1} — ${titles.split(',')[i]}\n\n- **Status**: Proposed\n\n## Context\n\nA clinic.\n`;
    await writeFile(join(root, `docs/adr/000${i + 1}-${id}.md`), words);
    await mkdir(join(root, 'tests/acceptance', id), { recursive: true });
    await writeFile(join(root, 'tests/acceptance', id, 'opens.js'), '');
  }
  const made = await openProject(root);
  await setBreakdown(
    made,
    ids.map((id, i) => ({
      id,
      record: `docs/adr/000${i + 1}-${id}.md`,
      needs: needs?.[id] ?? ids.slice(Math.max(0, i - 1), i),
      isFoundation: i === 0,
    })),
  );
  await acceptRecords(
    made,
    Object.fromEntries((await recordsOf(made)).map(({ path, print }) => [path, print])),
  );
  const { stages } = await readPack(join(appFolder, '../pack-core'));
  const other = test.info().outputPath('other');
  await mkdir(other);
  await createProject(other, { documents: 'repository', checklist: stages[4] ?? [] });
  const gate = await readFile(join(other, '.dummy-proof/stages/0.yaml'), 'utf8');
  await writeFile(join(root, '.dummy-proof/stages/4.yaml'), gate.replace('stage: 0', 'stage: 4'));
  const state = join(root, '.dummy-proof/state.json');
  await writeFile(state, (await readFile(state, 'utf8')).replace('"stage": 3', '"stage": 4'));
  await rm(join(root, '.dummy-proof/proofs/raw/reference.json'), { force: true });
  // They are there before the first batch: written while one is at work, they would be out of its stage.
  if (specs) await writeFile(join(root, 'docs/specs.md'), specs);
  git('add', '-A');
  git('commit', '-qm', 'The breakdown');
  await takeOn(root);
  return { git, made, command };
}

/** The same project once its batches are done: at its delivery, with one image and something let go. */
async function delivering(root: string, titles: string) {
  const specs =
    '# Clinic\n\n## The day\n\nA day is a date.\n\n| Day | Hours |\n|---|---|\n| Monday | 8 to 18 |\n\n## Booking\n\nOne person, one slot.\n';
  const { git, made } = await developing(root, titles, { specs });
  await fillIdentity(made, { localAddress: ['http://localhost:3000'], themes: ['light'] });
  const image = await readFile(join(appFolder, '../../assets/brand/png/logo-1024.png'));
  const label = { en: 'The license is there', fr: 'La licence est là' };
  const boxes: BoxTemplate[] = [
    { id: 'code', label: 'The code', expects: { type: 'file', path: 'run-tests.mjs' } },
    { id: 'license', label, expects: { type: 'file', path: 'LICENSE' } },
    { id: 'quality', label: 'The review', expects: { type: 'review' } },
    { id: 'screens', label: 'The screens', expects: { type: 'screens' } },
  ];
  for (const id of ['base', 'slots', 'booking']) {
    const place = { batch: id };
    await startBatch(made, id, boxes);
    await writeFile(join(root, `src/${id}.js`), '');
    await prove(made, place, 'code');
    await waive(made, place, 'license', 'It is for one client, who has their own');
    await setScreens(
      made,
      id === 'booking' ? [{ name: 'Booking', address: 'http://localhost:3000/', steps: [] }] : [],
    );
    await startReview(made);
    await endReview(made);
    await prove(made, place, 'quality');
    if (id === 'booking') {
      await takeScreens(made, async () => ({ image, height: 900, blocked: [] }));
      const look = await lookOf(made, id);
      if ('taken' in look) await lookAt(made, printOfShots(look.taken.images, look.dropped), []);
    } else await prove(made, place, 'screens');
    await finishBatch(made);
  }
  const { stages } = await readPack(join(appFolder, '../pack-core'));
  const other = `${root}-delivery`;
  await mkdir(other);
  await createProject(other, { documents: 'repository', checklist: stages[5] ?? [] });
  const gate = await readFile(join(other, '.dummy-proof/stages/0.yaml'), 'utf8');
  await writeFile(join(root, '.dummy-proof/stages/5.yaml'), gate.replace('stage: 0', 'stage: 5'));
  const state = join(root, '.dummy-proof/state.json');
  await writeFile(state, (await readFile(state, 'utf8')).replace('"stage": 4', '"stage": 5'));
  await rm(join(root, '.dummy-proof/proofs/raw/reference.json'), { force: true });
  git('add', '-A');
  git('commit', '-qm', 'feat: the whole product');
  return { git, made };
}

const screen = (window: Page) => window.locator('.xterm-rows');
const keys = (window: Page) => window.getByRole('textbox', { name: /^Terminal (of the agent|de l'agent)/ });
const project = (window: Page, name: string) =>
  window.getByRole('navigation').getByRole('button', { name: new RegExp(`^${name}`) });

async function open(names: string[], options: Pick<Options, 'settings' | 'agent' | 'env'> = {}) {
  const paths = await projects(...names);
  const app = await launch(data(), options);
  const window = await app.firstWindow();
  // What the policy of the page refuses is only written in its console.
  const refused: string[] = [];
  window.on('console', (line) => {
    if (/security policy|refused/i.test(line.text())) refused.push(line.text());
  });
  await window.setViewportSize({ width: 1440, height: 900 });
  await project(window, names[0] ?? '').click();
  if (options.agent !== false) await expect(screen(window)).toContainText('ready');
  return { app, window, paths, refused };
}

/** The agent is there. What it is told as it starts can be long, and its first word be out of sight already. */
const isBegun = (window: Page) =>
  expect
    .poll(async () => (await screen(window).textContent())?.replace(/\s+/g, ''))
    .toMatch(/ready|Wheretheprojectis/);

async function tell(window: Page, message: string): Promise<void> {
  await expect(keys(window)).toBeFocused();
  await window.keyboard.type(message);
  await window.keyboard.press('Enter');
}

/** Makes the agent print something as it is, control characters included. */
const say = (window: Page, text: string) => tell(window, `say ${JSON.stringify(text)}`);

/** A point in the first word of a row. The mouse goes there itself: layers of the terminal lie over its rows. */
async function inside(window: Page, text: RegExp): Promise<[number, number]> {
  const row = screen(window).locator('div').filter({ hasText: text });
  const box = await row.boundingBox();
  if (!box) throw new Error(`no row: ${text}`);
  return [box.x + 22, box.y + box.height / 2];
}

interface Process {
  args: string[];
  cwd: string;
  pid: number;
}

/** The command lines the agents printed, the last one last. A long line goes on over the next rows. */
async function whereabouts(window: Page, count: number): Promise<Process> {
  await tell(window, 'where');
  const found = async () => (await screen(window).textContent())?.match(/\{"args".*?"pid":\d+\}/g) ?? [];
  await expect.poll(async () => (await found()).length).toBe(count);
  return JSON.parse((await found()).at(-1) as string);
}

const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

test('a project that leaves the list has its agent end, and the one beside it goes on', async () => {
  const { app, window, paths } = await open(['clinic', 'stock']);
  const { pid } = await whereabouts(window, 1);
  await project(window, 'stock').click();
  await expect(window.getByRole('heading', { name: 'stock', level: 1 })).toBeVisible();
  await expect(screen(window)).not.toContainText('"pid"');
  await expect(screen(window)).toContainText('ready');
  const beside = await whereabouts(window, 1);
  const remove = async (name: string) => {
    await window.getByRole('button', { name: `Remove ${name} from the list` }).click();
    await window.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(project(window, name)).toHaveCount(0);
  };
  await remove('clinic');
  await expect.poll(() => alive(pid)).toBe(false);
  expect(alive(beside.pid)).toBe(true);
  await expect(screen(window)).toContainText('"pid"');
  // The one that they are in: its page goes with it.
  await remove('stock');
  await expect.poll(() => alive(beside.pid)).toBe(false);
  await expect(window.getByRole('heading', { name: 'stock', level: 1 })).toHaveCount(0);
  for (const path of paths) expect(await readdir(join(path, '.dummy-proof'))).toContain('state.json');
  await quit(app);
});

test('opening a project starts the agent in its folder, with three options and no other', async () => {
  const { app, window, paths } = await open(['clinic']);
  const { args, cwd } = await whereabouts(window, 1);
  expect(cwd).toBe(paths[0]);
  expect(args).toEqual([
    '--plugin-dir',
    join(appFolder, process.platform === 'win32' ? '../plugin/dist/windows' : '../plugin'),
    '--settings',
    join(data(), 'session.json'),
    '--session-id',
    expect.stringMatching(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/),
  ]);
  expect(JSON.parse(await readFile(join(data(), 'session.json'), 'utf8'))).toEqual({
    disableAllHooks: false,
    // How it draws, unless the person chose otherwise.
    tui: 'fullscreen',
    theme: 'custom:dummy-proof:dummy-proof',
    maxProseWidth: 100,
    env: {
      DUMMY_PROOF_RUNTIME: electronPath,
      DUMMY_PROOF_AGREEMENTS: join(data(), 'agreements.json'),
      // The public one: what an agent starts can read a signature, and make none.
      DUMMY_PROOF_PERSON: expect.stringMatching(/^[\w-]{43}$/),
      DUMMY_PROOF_HEADS: join(data(), 'heads.json'),
      DUMMY_PROOF_CORE: join(appFolder, '../pack-core'),
      DUMMY_PROOF_PACKS: join(data(), 'packs'),
      DUMMY_PROOF_COSTS: join(data(), 'costs.json'),
      DUMMY_PROOF_MODELS: join(data(), 'models.json'),
      DUMMY_PROOF_PLACES: join(data(), 'places.json'),
      DUMMY_PROOF_LINE: createHash('sha256').update('').digest('hex'),
      DUMMY_PROOF_GAUGES: join(data(), 'gauges'),
    },
    statusLine: {
      type: 'command',
      command:
        process.platform === 'win32'
          ? expect.stringMatching(
              /^\. [A-Z]:\/.*\/plugin\/dist\/windows\/launcher\/on' 'windows\.cmd status$/,
            )
          : ['launcher/run', 'dist/status.mjs']
              .map((file) => `'${join(appFolder, '../plugin', file)}'`)
              .join(' '),
    },
  });
  await expect(window.getByRole('heading', { name: 'clinic' })).toBeVisible();
  await expect(window.getByText('Stage 4 · Development')).toBeVisible();
  await expect(window.getByText('Batch 3 of 7', { exact: true })).toBeVisible();
  // Another program turns off there what holds the agent: the app writes it again.
  const settings = join(data(), 'session.json');
  const written = await readFile(settings, 'utf8');
  await writeFile(settings, JSON.stringify({ disableAllHooks: true }));
  await expect.poll(() => readFile(settings, 'utf8')).toBe(written);
  await quit(app);
});

test('the plugin holds the agent to the gate, with no other runtime than the app', async () => {
  const held = await kickoff('held');
  const { root } = held;
  // The person opened a folder to the agent, out of the project.
  const model = test.info().outputPath('model');
  await mkdir(model);
  const theirs = { ...held, agreements: join(data(), 'agreements.json') };
  await openReading(theirs, model, 'model');
  // The node of the person is there, and does not work.
  const broken = test.info().outputPath('bin');
  await mkdir(broken, { recursive: true });
  await writeFile(join(broken, 'node'), '#!/bin/sh\nexit 1\n');
  await writeFile(join(broken, 'node.cmd'), '@exit /b 1\r\n');
  await chmod(join(broken, 'node'), 0o755);

  const app = await launch(data(), { env: { PATH: [broken, environment().PATH].join(delimiter) } });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await project(window, 'held').click();
  await expect(screen(window)).toContainText('ready');
  // The plugin lets it read there: an option would have it take the skills and the agents of this folder too.
  const { args } = await whereabouts(window, 1);
  expect(args[0]).toBe('--plugin-dir');
  expect(args.join(' ')).not.toContain(model);
  const act = (step: object) => tell(window, JSON.stringify(step));
  const reads = async (words: string) => {
    await say(window, '\u001b[2J\u001b[H');
    await expect(screen(window)).not.toContainText('rules.md');
    await act({ use: 'Read', input: { file_path: join(model, 'rules.md') } });
    await expect(screen(window)).toContainText(words);
  };
  await reads('done, and nobody was asked');
  // Closed, then opened again: it holds at once, in the same session.
  await closeReading(theirs, relative(root, model));
  await reads('is out of the project');
  await openReading(theirs, model, 'model');
  await reads('done, and nobody was asked');

  await act({ use: 'Write', input: { file_path: join(root, 'code.ts'), content: '' } });
  await expect(screen(window)).toContainText('refused: "code.ts" is not written now');
  await expect(access(join(root, 'code.ts'))).rejects.toThrow();
  await act({ use: 'Write', input: { file_path: join(root, 'docs/history.md'), content: 'Brief' } });
  await expect(screen(window)).toContainText('done');
  await act({ stop: true });
  await expect(screen(window)).toContainText('refused: The gate is closed: one box is empty');
  await act({ call: 'prove', input: { box: 'brief' } });
  await expect.poll(async () => (await gateOf(held, { stage: 0 })).missing).toEqual([]);
  await act({ stop: true });
  await expect.poll(async () => (await turnOf(held))?.event).toBe('Stop');
  await quit(app);
});

test('what the person types reaches the agent, and what it prints is shown, accents and colours', async () => {
  const { app, window } = await open(['clinic']);
  await tell(window, 'été à Noël 🙂 日本');
  await expect(screen(window)).toContainText('received ["été à Noël 🙂 日本"]');
  await say(window, '\u001b[31mred\u001b[0m \u001b[38;2;255;120;0mexact\u001b[0m \u001b[1mbold\u001b[0m');
  const colour = (text: string) =>
    screen(window)
      .locator('span')
      .filter({ hasText: new RegExp(`^${text}$`) })
      .evaluate((element) => getComputedStyle(element).color);
  expect(await colour('red')).toBe('rgb(255, 138, 128)');
  expect(await colour('exact')).toBe('rgb(255, 120, 0)');
  // The theme changes what is already on screen.
  await window.getByRole('button', { name: 'Change the theme' }).click();
  await expect.poll(() => colour('red')).toBe('rgb(180, 35, 24)');
  await quit(app);
});

test('the right side of a table is under its top, whatever font has its lines', async () => {
  const { app, window } = await open(['clinic']);
  const width = 60;
  const bar = '─'.repeat(width);
  // The marks that agents write too are of the same font as the lines, and in both weights.
  const rows = [
    `┌${bar}┬${bar}┐`,
    `│${'What is there'.padEnd(width)}│${'✔ → ● ├ ┤'.padEnd(width)}│`,
    `│\u001b[1m${'✔ → ● ├ ┤'.padEnd(width)}\u001b[22m│${bar}│`,
    `└${bar}┴${bar}┘`,
  ];
  await window.setViewportSize({ width: 1900, height: 900 });
  await say(window, rows.join('\r\n'));
  const ends = () =>
    screen(window).evaluate((all) => {
      const right = (row: Element) => {
        const range = document.createRange();
        range.selectNodeContents(row);
        return range.getBoundingClientRect().right;
      };
      return [...all.children].filter((row) => /[┐│┘]\s*$/.test(row.textContent ?? '')).map(right);
    });
  // What is typed has these lines too, before the agent prints them. On a hundred and twenty columns, less than what an eye
  // can see.
  await expect
    .poll(async () => {
      const all = await ends();
      return { rows: all.length, isStraight: Math.max(...all) - Math.min(...all) < 1 };
    })
    .toEqual({ rows: rows.length, isStraight: true });
  await photograph(window, 'table.png');
  await quit(app);
});

test('a text of several lines sent by the interface is one message', async () => {
  const { app, window, paths } = await open(['clinic']);
  await window.evaluate((path) => {
    type Send = { dummyProof: { sendToSession(path: string, text: string): Promise<void> } };
    return (globalThis as unknown as Send).dummyProof.sendToSession(path, 'first line\nsecond é\n\nlast');
  }, paths[0] as string);
  await expect(screen(window)).toContainText('received ["first line","second é","","last"]');
  // On a screen that asks something, the end of a line would be an answer: nothing is sent.
  await say(window, '\u001b[?2004lquestion');
  // The second one is what it prints, the first one what is typed.
  await expect(screen(window)).toContainText('question"question');
  const sent = await window.evaluate((path) => {
    type Send = { dummyProof: { sendToSession(path: string, text: string): Promise<boolean> } };
    return (globalThis as unknown as Send).dummyProof.sendToSession(path, 'yes\nno');
  }, paths[0] as string);
  expect(sent).toBe(false);
  expect((await screen(window).textContent())?.match(/received/g)).toHaveLength(1);
  await quit(app);
});

test('the person can paste, copy, and start a new line', async () => {
  const { app, window } = await open(['clinic']);
  // Made here: the clipboard of the person is none of the tests' business.
  await keys(window).evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'pasted\nin two lines');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  await window.keyboard.press('Shift+Enter');
  await tell(window, 'and a third');
  await expect(screen(window)).toContainText('received ["pasted","in two lines","and a third"]');
  await say(window, '\r\nunforgettable\r\n');
  await window.mouse.dblclick(...(await inside(window, /^unforgettable$/)));
  const copied = await keys(window).evaluate((element) => {
    const clipboardData = new DataTransfer();
    element.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
    return clipboardData.getData('text/plain');
  });
  expect(copied).toBe('unforgettable');
  await quit(app);
});

test('Stop interrupts the turn of the agent and leaves its session open', async () => {
  const { app, window } = await open(['clinic']);
  await tell(window, 'work');
  await expect(screen(window)).toContainText('working');
  await window.getByRole('button', { name: 'Stop' }).click();
  await expect(screen(window)).toContainText('interrupted');
  await tell(window, 'still there');
  await expect(screen(window)).toContainText('received ["still there"]');
  await quit(app);
});

test('two projects have two sessions, and going from one to the other loses nothing', async () => {
  const { app, window, paths } = await open(['clinic', 'stock']);
  const first = await whereabouts(window, 1);
  await tell(window, 'lines 300');
  await expect(screen(window)).toContainText('line 300');
  await project(window, 'stock').click();
  await expect(window.getByRole('heading', { name: 'stock' })).toBeVisible();
  await expect(screen(window)).toContainText('ready');
  await expect(screen(window)).not.toContainText('line 300');
  const second = await whereabouts(window, 1);
  expect([first.cwd, second.cwd]).toEqual(paths);
  expect(second.args.at(-1)).not.toBe(first.args.at(-1));

  // What an agent prints while another project is on screen is there on the way back.
  await window.evaluate((path) => {
    type Send = { dummyProof: { sendToSession(path: string, text: string): Promise<void> } };
    return (globalThis as unknown as Send).dummyProof.sendToSession(path, 'behind your back');
  }, paths[0] as string);
  await window.getByRole('button', { name: 'Search', exact: true }).click();
  await window.getByRole('searchbox', { name: 'Search in the session' }).fill('ready');
  await expect(window.getByText('1 of 1')).toBeVisible();
  await project(window, 'clinic').click();
  await expect(window.getByRole('searchbox', { name: 'Search in the session' })).toBeHidden();
  await expect(screen(window)).toContainText('received ["behind your back"]');
  await window.mouse.move(...(await inside(window, /^line 300$/)));
  // On Linux, each is one notch, whatever its size.
  for (let notch = 0; notch < 5; notch++) await window.mouse.wheel(0, -200);
  await expect(screen(window)).not.toContainText('behind your back');
  for (let page = 0; page < 20; page++) await window.keyboard.press('Shift+PageUp');
  await expect(screen(window)).toContainText('ready');
  await expect(screen(window)).toContainText('line 1line 2');
  await project(window, 'stock').click();
  await expect(screen(window)).toContainText('ready');
  await expect(screen(window)).not.toContainText('behind your back');
  await quit(app);
});

test('the terminal follows what the agent says, when the person comes back to it at another height', async () => {
  const { app, window } = await open(['clinic']);
  await whereabouts(window, 1);
  await tell(window, 'flows 2000');
  await expect(screen(window)).toContainText(/flow \d/);
  // Each time with fewer lines on screen, while the agent goes on.
  for (const height of [870, 840, 810, 780, 750, 720]) {
    await window.getByRole('tab', { name: 'Stages' }).click();
    await window.setViewportSize({ width: 1440, height });
    await window.getByRole('tab', { name: 'Session' }).click();
    await expect(screen(window)).toBeVisible();
  }
  await expect(screen(window)).toContainText('flow 2000', { timeout: 8_000 * patience });
  // Up there because they went, it stays where they read.
  await keys(window).focus();
  for (let page = 0; page < 3; page++) await window.keyboard.press('Shift+PageUp');
  await expect(screen(window)).not.toContainText('flow 2000');
  await window.getByRole('tab', { name: 'Stages' }).click();
  await window.setViewportSize({ width: 1440, height: 690 });
  await window.getByRole('tab', { name: 'Session' }).click();
  await expect(screen(window)).toContainText('flow 19');
  await expect(screen(window)).not.toContainText('flow 2000');
  await quit(app);
});

test('a batch that was cut goes on to its end, and the person only says to continue', async () => {
  const root = test.info().outputPath('clinic');
  await cutting(root);
  execFileSync('git', ['init', '-q'], { cwd: root });
  await mkdir(join(root, 'docs/adr'), { recursive: true });
  await writeFile(join(root, 'docs/adr/0001-booking.md'), '# ADR-0001 — Booking an appointment\n');
  await writeFile(join(root, 'docs/handoff.md'), '# Handoff\n\nThe breakdown is accepted.\n');
  await appendFile(join(root, '.dummy-proof/project.yaml'), 'writes: { code: [src] }\n');
  const made = await openProject(root);
  await fillIdentity(made, { acceptance: 'tests/acceptance/{batch}/' });
  await setBreakdown(made, [
    { id: 'booking', record: 'docs/adr/0001-booking.md', needs: [], isFoundation: true },
  ]);
  const state = join(root, '.dummy-proof/state.json');
  await writeFile(state, (await readFile(state, 'utf8')).replace('"stage": 3', '"stage": 4'));
  const { batch } = await readPack(join(appFolder, '../pack-core'));
  const code = { en: 'The booking is written', fr: 'Le rendez-vous est écrit' };
  await startBatch(made, 'booking', [
    { id: 'code', label: code, expects: { type: 'file', path: 'src/booking.js' } },
    ...batch.filter(({ id }) => id === 'handoff'),
  ]);
  await rm(join(root, '.dummy-proof/proofs/raw/reference.json'), { force: true });
  await mkdir(join(root, 'src'));
  const write = (path: string, content: string) => ({
    use: 'Write',
    input: { file_path: join(root, path), content },
  });
  // What the agent does by itself: when it starts, and when it is told to go on.
  const own = test.info().outputPath('own.json');
  await writeFile(
    own,
    JSON.stringify({
      start: [{ event: 'SessionStart', with: { source: 'resume' } }],
      Continue: [
        { event: 'UserPromptSubmit' },
        write('docs/handoff.md', '# Handoff\n\nThe batch booking is written.\n'),
        { call: 'prove', input: { box: 'code' } },
        { call: 'prove', input: { box: 'handoff' } },
        { stop: true },
      ],
    }),
  );
  const app = await launch(data(), { env: { DUMMY_PROOF_FAKE_AGENT_OWN: own } });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await project(window, 'clinic').click();
  const printed = async () => (await screen(window).textContent())?.replace(/\s+/g, '') ?? '';
  const rereads = 'Readdocs/handoff.mdbeforeanythingelse';
  // All that it is told as it starts is long: printed after what is asked here, it would take that out of sight.
  await expect.poll(printed).toContain(rereads);
  const { pid } = await whereabouts(window, 1);
  await tell(window, 'lines 80');
  await tell(window, JSON.stringify(write('src/booking.js', 'export {};\n')));
  await expect.poll(() => existsSync(join(root, 'src/booking.js'))).toBe(true);
  process.kill(pid, 'SIGKILL');
  await expect(window.getByText('The agent has left.')).toBeVisible();
  await window.getByRole('button', { name: 'Resume' }).click();

  // It has nothing of what was said before, and all of where the project is.
  await expect.poll(printed).toContain(rereads);
  expect(await printed()).toContain('-handoff:Thehandoffwaswrittenagain');
  await window.getByRole('button', { name: 'Continue', exact: true }).click();
  const gate = async () => gateOf(made, { batch: 'booking' });
  await expect.poll(async () => (await gate()).missing, { timeout: 15_000 * patience }).toEqual([]);
  expect((await gate()).open).toBe(true);
  await quit(app);
});

test('when the agent dies, its conversation can be resumed, or another one started', async () => {
  const { app, window } = await open(['clinic']);
  const first = await whereabouts(window, 1);
  process.kill(first.pid, 'SIGKILL');
  await expect(window.getByText('The agent has left.')).toBeVisible();
  await expect(window.getByRole('button', { name: 'Stop' })).toBeHidden();

  await window.getByRole('button', { name: 'Resume' }).click();
  await expect(window.getByRole('button', { name: 'Stop' })).toBeVisible();
  // Typed sooner, the keys would wait in the terminal: the agent has to be there.
  await expect.poll(async () => (await screen(window).textContent())?.match(/ready/g)?.length).toBe(2);
  const second = await whereabouts(window, 2);
  expect(second.args.slice(4)).toEqual(['--resume', first.args[5]]);
  expect(second.args.slice(0, 4)).toEqual(first.args.slice(0, 4));

  await tell(window, 'bye');
  await window.getByRole('button', { name: 'New session' }).click();
  await expect(window.getByRole('button', { name: 'Stop' })).toBeVisible();
  // The screen is a new one too.
  await expect(screen(window)).toHaveText(/^ready\s*$/);
  const third = await whereabouts(window, 1);
  expect(third.args[4]).toBe('--session-id');
  expect(third.args[5]).not.toBe(first.args[5]);
  await quit(app);
});

test('what the agent prints cannot reach the clipboard, the title or an unsafe address', async () => {
  const { app, window } = await open(['clinic']);
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    Object.assign(shell, { openExternal: async (address: string) => opened.push(address) });
  });
  // Every way a page has to write in the clipboard, replaced: a failure here does not touch the person's own.
  await window.evaluate(() => {
    const written: unknown[] = [];
    Object.assign(globalThis, { written });
    for (const way of ['write', 'writeText']) {
      Object.defineProperty(navigator.clipboard, way, { value: async (what: unknown) => written.push(what) });
    }
    document.execCommand = (command) => written.push(command) > 0;
  });
  const mark = `mark-${Date.now()}`;
  const coded = Buffer.from(mark).toString('base64');
  await say(
    window,
    `\u001b]52;c;${coded}\u0007\u001b]52;p;${coded}\u001b\\\u001b]0;taken\u0007\u001b]2;taken\u0007`,
  );
  const link = (address: string, text: string) => `\u001b]8;;${address}\u0007${text}\u001b]8;;\u0007`;
  await say(
    window,
    `\r\n${link('https://outside.example/page', 'safe-one')}\r\n${link('file:///etc/hosts', 'file-one')}\r\n${link('javascript:alert(1)', 'script-one')}\r\n`,
  );
  await expect(screen(window)).toContainText('script-one');
  // Asked without reading it: what the person copied stays theirs.
  const copied = await app.evaluate(
    async ({ clipboard }, mark) => (await clipboard.readText()).includes(mark),
    mark,
  );
  expect(copied).toBe(false);
  expect(await window.evaluate(() => (globalThis as unknown as { written: unknown[] }).written)).toEqual([]);
  expect(await window.title()).toBe('Dummy-Proof');
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getTitle())).toBe(
    'Dummy-Proof',
  );

  const opened = () => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
  expect(await opened()).toEqual([]);
  const click = async (text: string, isLed: () => Promise<void>) => {
    const [x, y] = await inside(window, new RegExp(`^${text}$`));
    await window.mouse.move(x, y - 60);
    await window.mouse.move(x - 2, y);
    await isLed();
    await window.mouse.click(x, y);
  };
  for (const text of ['file-one', 'script-one']) {
    await click(text, async () => {});
    await expect(window.getByRole('tab', { name: 'Session' })).toHaveAttribute('aria-selected', 'true');
  }
  // Another machine is not reached before the person says so, here or in their browser.
  const asked = window.getByText('This page is on another machine: outside.example. Load it?');
  // The mouse of who runs this can cross the window, and the terminal can draw: it then lets go of the link, until another
  // cell is pointed at.
  await expect(async () => {
    if (await asked.isVisible()) return;
    await click('safe-one', () =>
      expect(window.getByTitle('https://outside.example/page')).toBeVisible({ timeout: 500 }),
    );
    await expect(asked).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 10_000 * patience });
  expect(await opened()).toEqual([]);
  await window.locator('.preview-say').getByRole('button', { name: 'Open in the browser' }).click();
  await expect.poll(opened).toEqual(['https://outside.example/page']);
  await quit(app);
});

test('the terminal follows the size of the window, and only that', async () => {
  const { app, window } = await open(['clinic']);
  const sizes = async () => (await screen(window).textContent())?.match(/\d+x\d+/g) ?? [];
  await window.setViewportSize({ width: 1100, height: 700 });
  await expect.poll(async () => (await sizes()).length).toBeGreaterThan(0);
  await tell(window, 'settled');
  await expect(screen(window)).toContainText('received ["settled"]');
  const before = await sizes();
  await tell(window, 'lines 100');
  await expect(screen(window)).toContainText('line 100');
  await tell(window, 'again');
  await expect(screen(window)).toContainText('received ["again"]');
  expect(before.length).toBeLessThan(5);
  const fits = await window.evaluate(() => {
    const [frame, screen] = ['.session-screen', '.xterm-screen'].map((name) =>
      document.querySelector(name)?.getBoundingClientRect(),
    );
    return frame && screen && { right: frame.right - screen.right, bottom: frame.bottom - screen.bottom };
  });
  expect(fits?.right).toBeGreaterThanOrEqual(0);
  expect(fits?.bottom).toBeGreaterThanOrEqual(0);
  expect(await sizes()).toEqual([]);
  await quit(app);
});

test('the person searches in what the agent said, far above the screen', async () => {
  const { app, window } = await open(['clinic']);
  await tell(window, 'lines 500');
  await expect(screen(window)).toContainText('line 500');
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+Shift+F');
  const field = window.getByRole('searchbox', { name: 'Search in the session' });
  await expect(field).toBeFocused();
  await field.fill('LINE 12');
  // 12, and 120 to 129.
  await expect(window.getByText('11 of 11')).toBeVisible();
  await expect(screen(window)).toContainText('line 129');
  await field.press('Shift+Enter');
  await expect(window.getByText('10 of 11')).toBeVisible();
  await field.press('Enter');
  await field.press('Enter');
  await expect(window.getByText('1 of 11', { exact: true })).toBeVisible();
  await expect(screen(window)).toContainText('line 12line 13');
  await photograph(window, 'session-search.png');
  await field.press('Escape');
  await expect(keys(window)).toBeFocused();
  await expect(screen(window)).toContainText('line 500');
  await quit(app);
});

test('the terminal is entered and left with the keyboard', async () => {
  const { app, window } = await open(['clinic']);
  await expect(keys(window)).toBeFocused();
  // Tab belongs to the agent.
  await window.keyboard.type('a\tb');
  await window.keyboard.press('Enter');
  await expect(screen(window)).toContainText('received ["a\\tb"]');
  await window.keyboard.press('F6');
  await expect(window.getByRole('button', { name: 'OK' })).toBeFocused();
  await window.keyboard.press('Shift+Tab');
  await expect(keys(window)).toBeFocused();
  await quit(app);
});

test('the keys of the person, which the agent has, go nowhere else', async () => {
  const secret = `witness-${Date.now()}`;
  const { app, window, paths } = await open(['clinic'], { env: { WITNESS_API_KEY: secret } });
  const printed: string[] = [];
  for (const output of [app.process().stdout, app.process().stderr]) {
    output?.on('data', (text: Buffer) => printed.push(text.toString()));
  }
  await tell(window, 'has WITNESS_API_KEY');
  await expect(screen(window)).toContainText('has it');
  // All that the interface can ask, and all that is on its page.
  const told = await window.evaluate(async (path) => {
    const { dummyProof } = globalThis as unknown as { dummyProof: Bridge };
    const size = { columns: 80, rows: 24 };
    const answers = await Promise.all([
      dummyProof.readSettings(),
      dummyProof.listProjects(),
      dummyProof.openProject(path),
      dummyProof.detectAgent(),
      dummyProof.startSession(path, 'open', size),
      dummyProof.sendToSession(path, 'hello'),
    ]);
    return JSON.stringify(answers) + document.documentElement.outerHTML;
  }, paths[0] as string);
  expect(told).toContain('2.1.9999');
  expect(told).not.toContain(secret);
  await quit(app);
  expect(printed.join('')).not.toContain(secret);
  const files = await readdir(test.info().outputPath(), { recursive: true, withFileTypes: true });
  const written = files.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
  expect(written).toContain(join(data(), 'projects.json'));
  for (const file of written) expect((await readFile(file)).includes(secret), file).toBe(false);
});

test('without the agent, the session says how to get it', async () => {
  const { app, window } = await open(['clinic'], { agent: false });
  await expect(window.getByText('Claude Code · Not found on this computer')).toBeVisible();
  await expect(window.getByRole('link', { name: 'How to install it' })).toBeVisible();
  await expect(window.getByRole('button', { name: 'Try again' })).toBeEnabled();
  // Nothing runs, so nothing is asked.
  await app.close();
});

/** Keeps the questions the app asks before it closes, which wait for the answer of the test. */
async function questions(app: ElectronApplication) {
  await app.evaluate(({ dialog }) => {
    const asked: unknown[] = [];
    Object.assign(globalThis, { asked });
    Object.assign(dialog, {
      showMessageBox: (_window: unknown, question: unknown) =>
        new Promise((response) => {
          asked.push(question);
          Object.assign(globalThis, { response });
        }),
    });
  });
  return {
    asked: () => app.evaluate(() => (globalThis as unknown as { asked: unknown[] }).asked),
    answer: (button: number) =>
      app.evaluate((_, response) => {
        (globalThis as unknown as { response(answer: object): void }).response({ response });
      }, button),
  };
}

test('closing with an agent running is asked first, and then ends it', async () => {
  const { app, window, paths } = await open(['clinic', 'stock']);
  const { pid } = await whereabouts(window, 1);
  // It would outlive its terminal.
  await tell(window, 'deaf');
  await expect(screen(window)).toContainText('deafdeaf');
  const { asked, answer } = await questions(app);
  // Asked again before the person answers, it is still one question.
  await app.evaluate(({ app }) => {
    for (let i = 0; i < 3; i++) app.quit();
  });
  expect(await asked()).toMatchObject([
    {
      detail: `Still open: ${basename(paths[0] as string)}`,
      buttons: ['Quit', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    },
  ]);
  await answer(1);
  await tell(window, 'still there');
  await expect(screen(window)).toContainText('received ["still there"]');
  expect(alive(pid)).toBe(true);

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  expect(await asked()).toHaveLength(2);
  const closed = app.waitForEvent('close');
  await answer(0);
  await closed;
  await expect.poll(() => alive(pid)).toBe(false);
});

for (const theme of ['dark', 'light'] as const) {
  test(`the session panel, on a large and on a small screen: ${theme}`, async () => {
    const { app, window, refused } = await open(['clinic', 'stock', 'site'], {
      settings: { theme, language: 'en' },
    });
    await say(
      window,
      '\u001b[2J\u001b[H\u001b[90mbatch 3 · booking an appointment\u001b[0m\r\n> writing the test before the code: booking_creation_test\r\n\u001b[31m  1 test, 0 passed, 1 failed (expected: red)\u001b[0m\r\n> writing the code that creates an appointment\r\n\u001b[32m  12 tests, 12 passed\u001b[0m\r\n\u001b[33m> visual check: 2 screenshots to review\u001b[0m',
    );
    await expect(screen(window)).toContainText('visual check');
    await photograph(window, `session-${theme}.png`);
    await window.getByRole('button', { name: 'Passer en français' }).click();
    await window.setViewportSize({ width: 800, height: 560 });
    await expect(window.getByRole('button', { name: 'Arrêter' })).toBeVisible();
    await photograph(window, `session-${theme}-small-fr.png`);
    const past = () =>
      window.evaluate(() => {
        const { scrollWidth, scrollHeight } = document.documentElement;
        return [scrollWidth - innerWidth, scrollHeight - innerHeight];
      });
    expect(await past()).toEqual([0, 0]);
    // What only a screen reader has is in the list that scrolls, and does not have the whole app scroll.
    await window.getByRole('tab', { name: 'Étapes' }).click();
    await expect(window.locator('dp-stages-panel')).toBeVisible();
    expect(await past()).toEqual([0, 0]);
    expect(refused).toEqual([]);
    await quit(app);
  });
}

/** The colour behind these words of the agent, and the one of a token. Asked at once: a line that is drawn again is new. */
const behind = (window: Page, words: string) =>
  screen(window).evaluate((rows, words) => {
    const one = [...rows.querySelectorAll('span')].find((span) => span.textContent.includes(words));
    return one && getComputedStyle(one).backgroundColor;
  }, words);
const token = (window: Page, name: string) =>
  window.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = `var(--${name})`;
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, name);

test('an agent that draws all over the terminal has our colours, its own search, and what the person selects', async () => {
  const { app, window, paths, refused } = await open(['clinic'], {
    settings: { theme: 'dark', language: 'en' },
  });
  const heights = () =>
    screen(window)
      .locator('> div')
      .first()
      .evaluate((row) => row.getBoundingClientRect().height);
  const before = await heights();
  await tell(window, 'draw');
  await expect(screen(window)).toContainText('The booking page is ready');
  // Its frames are drawn from one row to the next, without a gap, and more rows fit.
  await expect.poll(heights).toBeLessThan(before);
  const dark = await token(window, 'terminal-added');
  await expect.poll(() => behind(window, '12 + const slots')).toBe(dark);
  await photograph(window, 'session-whole-dark.png');

  // The theme of the window changes what is there already: the agent has nothing to do for it.
  await window.getByRole('button', { name: 'Change the theme' }).click();
  await expect.poll(() => behind(window, '12 + const slots')).not.toBe(dark);
  await expect.poll(() => behind(window, '12 + const slots')).toBe(await token(window, 'terminal-added'));
  await photograph(window, 'session-whole-light.png');

  // The mouse is for the agent: it opens what is folded.
  await window.mouse.click(...(await inside(window, /5 lines, click to open them/)));
  await expect(screen(window)).toContainText('books the slot 5');

  // Every way a page has to write in the clipboard, replaced: the one of the person is none of the tests' business.
  await window.evaluate(() => {
    const written: string[] = [];
    Object.assign(globalThis, { written });
    document.execCommand = () => {
      const clipboardData = new DataTransfer();
      document.body.dispatchEvent(
        new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }),
      );
      return written.push(clipboardData.getData('text/plain')) > 0;
    };
  });
  const written = () => window.evaluate(() => (globalThis as unknown as { written: string[] }).written);
  // It asks for a copy with no gesture of the person: they pressed nothing since a while.
  await window.waitForTimeout(1_200);
  await window.evaluate(async (path) => {
    const { dummyProof } = globalThis as unknown as { dummyProof: Bridge };
    await dummyProof.typeInSession(path, '\u001b[<0;1;1m');
    await dummyProof.typeInSession(path, 'x');
  }, paths[0] as string);
  await expect(screen(window)).toContainText('copied');
  expect(await written()).toEqual([]);
  const [x, y] = await inside(window, /The booking page is ready/);
  await window.mouse.move(x, y);
  await window.mouse.down();
  await window.mouse.move(x + 120, y, { steps: 4 });
  await window.mouse.up();
  await expect.poll(written).toEqual(['const slots = freeOf(day)']);

  // What it said is not here any more: its own search has it, by the button and by the keys of the person.
  const search = window.getByRole('button', { name: 'Search', exact: true });
  await expect(search).toHaveAttribute('title', 'Opens the search of Claude Code: Ctrl+O, /');
  await search.click();
  await expect(screen(window)).toContainText('search:');
  await expect(keys(window)).toBeFocused();
  await window.keyboard.type('slot');
  await expect(screen(window)).toContainText('search: slot');
  await expect(window.getByRole('searchbox', { name: 'Search in the session' })).toBeHidden();

  expect(refused).toEqual([]);
  await quit(app);
});

const steps = {
  en: ['Previous message', 'Next message', 'Escape goes back to what you were writing'],
  fr: ['Message précédent', 'Message suivant', 'Échap pour revenir à ce que vous écriviez'],
} as const;

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`a press goes from a message of the person to the one before, and leaves their draft: ${theme}, ${language}`, async () => {
    const { app, window } = await open(['clinic'], { settings: { theme, language } });
    const [before, after, back] = steps[language];
    const [previous, next] = [before, after].map((name) => window.getByRole('button', { name })) as [
      Locator,
      Locator,
    ];
    // Line after line, the agent has no key for it.
    await expect(previous).toHaveAttribute('aria-disabled', 'true');
    await tell(window, 'draw');
    await expect(previous).not.toHaveAttribute('aria-disabled');
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await window.keyboard.type('a draft');
    await expect(screen(window)).toContainText('> a draft');

    const room = () => window.locator('.session-screen').evaluate((one) => one.clientHeight);
    const all = await room();
    await previous.click();
    await expect(screen(window)).toContainText('Showing the transcript');
    await expect(window.getByText(back)).toBeVisible();
    // What the bar says then takes nothing from the terminal.
    expect(await room()).toBe(all);
    await previous.click();
    await expect(screen(window)).toContainText('> now with the free hours');
    await photograph(window, `session-messages-${theme}.png`);
    // By the keys too, from the terminal: it has the focus after a press.
    await expect(keys(window)).toBeFocused();
    await window.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Shift+ArrowUp');
    await expect(screen(window)).toContainText('> book a table for two');
    await next.click();
    await expect(screen(window)).toContainText('> now with the free hours');

    // Every way out that the agent knows. The next press opens it again, and nothing of it is in the draft.
    for (const way of ['Escape', 'q', 'Control+c', 'Control+o']) {
      await window.keyboard.press(way);
      await expect(screen(window)).not.toContainText('Showing the transcript');
      await expect(screen(window)).toContainText('> a draft');
      await expect(next).toHaveAttribute('aria-disabled', 'true');
      await previous.click();
      await expect(screen(window)).toContainText('● answered at length');
      expect(await screen(window).textContent()).not.toContain('{');
    }
    await window.keyboard.press('Escape');
    await expect(screen(window)).toContainText(/> a draft\s/);
    // In the smallest window, with why it cannot.
    const [width = 0, height = 0] = await app.evaluate(({ BrowserWindow }) => {
      const [one] = BrowserWindow.getAllWindows();
      one?.setSize(...(one.getMinimumSize() as [number, number]));
      return one?.getContentSize() ?? [];
    });
    await window.setViewportSize({ width, height });
    // The buttons move with the window, and the pointer stays where it is.
    await expect(async () => {
      await next.hover();
      await expect(window.locator('#step-next')).toBeInViewport({ ratio: 1, timeout: 500 });
    }).toPass({ timeout: 10_000 * patience });
    await photograph(window, `session-messages-small-${theme}.png`);
    await quit(app);
  });
}

test('the person has the agent draw line after line, from the next time that it starts', async () => {
  const { app, window } = await open(['clinic'], { settings: { theme: 'light', language: 'en' } });
  await window.getByRole('button', { name: 'Settings', exact: true }).click();
  const classic = window.getByRole('radio', { name: /^Classic/ });
  await window.getByRole('radio', { name: /^Modern/ }).focus();
  await window.keyboard.press('ArrowDown');
  await expect(classic).toBeChecked();
  await photograph(window, 'settings-display-light.png');
  await window.getByRole('button', { name: 'Close the settings' }).click();
  // The one that runs goes on as it was started.
  await keys(window).focus();
  await tell(window, 'bye');
  await window.getByRole('button', { name: 'New session' }).click();
  await expect(screen(window)).toContainText('ready');
  await tell(window, 'draw');
  await expect(screen(window)).toContainText('line after line');
  const settings = JSON.parse(await readFile(join(data(), 'session.json'), 'utf8'));
  expect(settings).toMatchObject({ tui: 'default', disableAllHooks: false });
  // Its theme is the one that they chose in it.
  expect(settings).not.toHaveProperty('theme');
  await quit(app);
  const again = await launch(data());
  const back = await again.firstWindow();
  await back.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(back.getByRole('radio', { name: /^Classic/ })).toBeChecked();
  await quit(again);
});

test('the person answers what the agent asks, and it is told once, between two turns', async () => {
  const asked = await kickoff('asked');
  const app = await launch(data());
  const window = await app.firstWindow();
  // High enough for all that it is told: what scrolled away would not be counted.
  await window.setViewportSize({ width: 1440, height: 1200 });
  await project(window, 'asked').click();
  await expect(screen(window)).toContainText('ready');
  const act = (step: object) => tell(window, JSON.stringify(step));
  const question = (text: string, options: string[]) => ({
    text,
    options,
    recommended: options[0],
    why: 'It is simpler',
  });

  // One after the other: its hooks are processes, and the last word is the one that counts.
  await act({ event: 'SessionStart', with: { source: 'startup' } });
  await expect(screen(window)).toContainText('Where the project is');
  await act({ event: 'UserPromptSubmit' });
  await expect(screen(window)).toContainText('}told');
  // Its own way of asking is refused: the person would answer it in the terminal, and nothing would be recorded.
  await act({ use: 'AskUserQuestion', input: { questions: [] } });
  await expect(screen(window)).toContainText('refused: ');
  const questions = [
    question('<b>Without</b> an account?', ['Yes', 'No']),
    question('How long before?', ['24 hours', '48 hours', 'Never']),
    question('In which languages?', ['French', 'French and German']),
  ];
  await act({ call: 'ask', input: { questions } });
  const banner = window.locator('.banner');
  await expect(banner).toContainText('Waiting for you: 3 questions');

  await banner.getByRole('button', { name: 'Answer' }).click();
  const page = window.locator('dp-questions-page');
  await expect(page.getByRole('group')).toHaveCount(3);
  await expect(page.getByRole('group', { name: '<b>Without</b> an account?' })).toBeVisible();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.locator('.choice', { hasText: 'Recommended' })).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Record the rulings' })).toHaveCSS('cursor', 'not-allowed');

  // From the keyboard, the page on its heading: the first group, its second option, then the next groups.
  await window.keyboard.press('Tab');
  await window.keyboard.press('Space');
  await window.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'No', exact: true })).toBeChecked();
  await window.keyboard.press('Tab');
  await window.keyboard.press('ArrowUp');
  await expect(page.getByRole('radio', { name: 'Another answer' }).nth(1)).toBeChecked();
  await expect(page.getByRole('textbox', { name: 'Your answer' })).toBeVisible();
  await window.keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: 'Your answer' })).toBeFocused();
  await window.keyboard.type('12 hours,\nand "never" for the vets');
  await expect(page.getByText('2 of 3 answered', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Record the rulings' }).press('Enter');

  // One is left, and the agent is in its turn: nothing is typed over what it does.
  await expect(page.getByRole('group')).toHaveCount(1);
  await page.getByRole('button', { name: 'Back to the session' }).click();
  const received = async () => (await screen(window).textContent())?.match(/received \[/g)?.length ?? 0;
  await expect(banner).toContainText('Waiting for you: In which languages?');
  expect(await received()).toBe(0);
  expect((await rulingsOf(asked)).map(({ id, answer }) => [id, answer])).toEqual([
    ['R-1', 'No'],
    ['R-2', '12 hours,\nand "never" for the vets'],
  ]);

  // It stops, since a question waits for the person, and then it is told.
  await act({ stop: true });
  await expect(screen(window)).toContainText('received ["My answers:');
  await expect(screen(window)).toContainText('R-2 · How long before?');
  // It has not said yet that it took them: the next answer waits, and would not fall in what it does with the first ones.
  await banner.getByRole('button', { name: 'French Recommended', exact: true }).click();
  await expect(banner).toContainText('Your answers are recorded.');
  expect(await received()).toBe(1);
  await act({ event: 'UserPromptSubmit' });
  await expect.poll(async () => (await turnOf(asked))?.event).toBe('UserPromptSubmit');
  await act({ stop: true });
  await expect.poll(received).toBe(2);
  await expect(banner).toBeHidden();
  // The button they pressed is gone, and the keyboard is not.
  await expect(keys(window)).toBeFocused();
  expect(await untold(asked)).toEqual([]);
  await quit(app);
});

/** Each person, the language they write in, the one of their screen, and how what the app types for them ends. */
const people = [
  { writes: 'German', screen: 'en', sheet: 'de', says: 'My answers:', ends: 'Answer me in German.' },
  { writes: 'Spanish', screen: 'fr', sheet: 'es', says: 'My answers:', ends: 'Answer me in Spanish.' },
  {
    writes: 'French',
    screen: 'en',
    sheet: 'fr',
    says: 'Mes réponses :',
    ends: "s'applique, avec sa référence (R-1).",
  },
  {
    writes: 'English',
    screen: 'fr',
    sheet: 'en',
    says: 'My answers:',
    ends: 'it applies, with its id (R-1).',
  },
  { writes: 'German', screen: 'en', says: 'My answers:', ends: 'even when this message is in another one.' },
] as const;
const words = {
  German: { text: 'Ohne Konto buchen?', options: ['Ja, natürlich', 'Nein'], why: 'Es ist übersichtlicher' },
  Spanish: { text: '¿Reservar sin cuenta?', options: ['Sí, señor', 'No'], why: 'Es más sencillo' },
  French: { text: 'Réserver sans compte ?', options: ['Oui, bien sûr', 'Non'], why: "C'est plus léger" },
  English: { text: 'Book without an account?', options: ['Yes, of course', 'No'], why: 'It is simpler' },
};

for (const { writes, screen: language, says, ends, ...more } of people) {
  const sheet = 'sheet' in more ? more.sheet : undefined;
  const known = sheet ? 'that the project knows' : 'that nobody told';
  test(`who writes in ${writes}, ${known}, on a screen in ${language}, has the agent answer in that one`, async () => {
    const { root } = await kickoff('spoken');
    if (sheet) await appendFile(join(root, '.dummy-proof/project.yaml'), `conversation: ${sheet}\n`);
    const app = await launch(data(), { settings: { theme: 'dark', language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'spoken').click();
    await expect(screen(window)).toContainText('ready');
    // The rows of the terminal cut the lines where they want.
    const printed = async () => (await screen(window).textContent())?.replace(/\s+/g, '') ?? '';
    const prints = (text: string) => expect.poll(printed).toContain(text.replace(/\s+/g, ''));
    await tell(window, JSON.stringify({ event: 'SessionStart', with: { source: 'startup' } }));
    // What its agent is told before the first word of the person.
    await prints('Speak to the person in the language they write to you in');
    if (sheet && sheet !== 'fr' && sheet !== 'en') await prints(`: ${writes}, says this project`);

    const { text, options, why } = words[writes];
    const question = { text, options, recommended: options[0], why };
    await tell(window, JSON.stringify({ call: 'ask', input: { questions: [question] } }));
    const banner = window.locator('.banner');
    await expect(banner).toContainText(text);
    await banner.getByRole('button', { name: new RegExp(`^${options[0]}`) }).click();
    await prints(`received [${JSON.stringify(says).slice(0, -1)}`);
    await prints(`R-1 · ${text}`);
    await prints(`→ ${options[0]}`);
    await prints(ends);
    await quit(app);
  });
}

test('a quick button types for the person, from its keys too, when the agent reads a message', async () => {
  const { root } = await kickoff('quick');
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('init', '-q');
  await appendFile(join(root, '.dummy-proof/project.yaml'), 'conversation: fr\n');
  const app = await launch(data());
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await project(window, 'quick').click();
  await expect(screen(window)).toContainText('ready');
  const button = (name: string) => window.locator('dp-quick-bar').getByRole('button', { name });
  const isOff = (name: string) => expect(button(name)).toHaveAttribute('aria-disabled', 'true');
  const isOn = (name: string) => expect(button(name)).not.toHaveAttribute('aria-disabled');
  const press = (digit: number) =>
    window.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control+Shift'}+Digit${digit}`);
  const printed = async () => (await screen(window).textContent())?.replace(/\s+/g, '') ?? '';
  const prints = (text: string) =>
    expect.poll(printed).toContain(`received[${JSON.stringify(text).replace(/\s+/g, '')}`);

  // Its plugin has said nothing yet: nobody knows whether it reads. It can be stopped all the same.
  await isOff('OK');
  await isOn('Stop');
  const reads = async () => {
    await tell(window, JSON.stringify({ event: 'SessionStart', with: { source: 'startup' } }));
    await isOn('OK');
  };
  await reads();
  await isOff('Stop');

  // There is nowhere to push to, and the button says so to the mouse and to the keyboard.
  await isOff('Push');
  const why = window.getByRole('tooltip').filter({ hasText: 'no remote repository' });
  await expect(why).toBeHidden();
  await button('Push').hover();
  await expect(why).toBeVisible();
  await window.mouse.move(0, 0);
  await expect(why).toBeHidden();
  await button('Push').focus();
  await expect(why).toBeVisible();

  await button('OK').click();
  await prints('OK');
  await isOff('OK');
  await reads();
  // From the terminal, that keeps nothing of these keys for itself.
  await expect(keys(window)).toBeFocused();
  await press(2);
  await prints('Continue');
  await reads();
  await press(3);
  await prints("Commite le lot en cours, selon la règle de commit de la fiche d'identité du projet.");
  git('remote', 'add', 'origin', 'https://example.com/clinic.git');
  await reads();
  await isOn('Push');
  await press(4);
  await prints("Pousse ce qui est commité, selon la règle de poussée de la fiche d'identité du projet.");
  expect((await printed()).match(/received\["Pousse/g)).toHaveLength(1);

  await tell(window, JSON.stringify({ event: 'UserPromptSubmit' }));
  for (const name of ['OK', 'Continue', 'Commit', 'Push']) await isOff(name);
  await tell(window, 'work');
  await expect(screen(window)).toContainText('working');
  await press(5);
  await expect(screen(window)).toContainText('interrupted');
  // Its session is still there.
  await tell(window, 'still there');
  await prints('still there');
  await quit(app);
});

test('only the person waives a box, for a reason that stays written', async () => {
  const waived = await kickoff('waived');
  const app = await launch(data());
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await project(window, 'waived').click();
  await expect(screen(window)).toContainText('ready');
  const act = (step: object) => tell(window, JSON.stringify(step));

  await act({ call: 'prove', input: { box: 'brief' } });
  await act({ call: 'waiver_request', input: { box: 'brief', why: 'It is a <i>small</i> tool' } });
  const banner = window.locator('.banner');
  await expect(banner).toContainText('Waiting for you: 1 waiver');
  expect((await gateOf(waived, { stage: 0 })).missing).toEqual(['brief']);

  await banner.getByRole('button', { name: 'Answer' }).click();
  const card = window.locator('dp-waiver-card');
  await expect(card).toContainText('The brief');
  await expect(card).toContainText('It is a <i>small</i> tool');
  await card.getByRole('textbox', { name: 'Your reason' }).fill('Written on paper');
  await card.getByRole('button', { name: 'Waive', exact: true }).click();
  await expect(window.locator('dp-questions-page')).toBeHidden();
  const gate = await gateOf(waived, { stage: 0 });
  expect(gate).toMatchObject({
    open: true,
    boxes: [{ status: 'waived', waiver: { reason: 'Written on paper' } }],
  });
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`what a program writes for the person opens nothing, until they take it on: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const forged = await kickoff('forged');
    const { root } = forged;
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 1200 });
    await project(window, 'forged').click();
    await expect(screen(window)).toContainText('ready');
    await expect(window.locator('dp-strangers-card')).toHaveText('');

    // It never went through the agent, and no rule of the plugin could see it.
    const place = { stage: 0 };
    const line = { at: '2026-12-27T21:00:00.000Z', by: 'the person', act: 'waive', place, box: 'brief' };
    const lines = join(root, '.dummy-proof/person.jsonl');
    await appendFile(lines, `${JSON.stringify({ ...line, reason: 'It is a <i>small</i> tool' })}\n`);
    const checklist = join(root, '.dummy-proof/stages/0.yaml');
    await writeFile(
      checklist,
      (await readFile(checklist, 'utf8')).replace('status: empty', 'status: waived'),
    );
    const card = window.locator('dp-strangers-card');
    await expect(card.getByRole('heading')).toHaveText(
      said('This was not done from here', "Ceci n'a pas été fait ici"),
    );
    await expect(card.getByRole('listitem')).toHaveCount(1);
    await expect(card.getByRole('listitem')).toContainText('It is a <i>small</i> tool');
    await expect(card.getByRole('listitem')).toContainText(said('signed by nobody', 'signé par personne'));
    const isOpen = async () => (await gateOf(forged, { stage: 0 })).open;
    expect(await isOpen()).toBe(false);
    await photograph(window, `forged-${theme}.png`);

    // Left out, it is not shown again, and still opens nothing.
    await card.getByRole('button').last().click();
    await expect(card).toHaveText('');
    expect(await isOpen()).toBe(false);
    // The state itself is something else: they take it on, or the gate stays closed.
    const state = join(root, '.dummy-proof/state.json');
    const kept = await readFile(state, 'utf8');
    await writeFile(state, kept.replace(/"stage": \d/, '"stage": 1'));
    await writeFile(join(root, '.dummy-proof/stages/1.yaml'), await readFile(checklist, 'utf8'));
    await expect(card.getByRole('listitem').first()).toContainText(said('stage 0', 'étape 0'));
    await expect(card.getByRole('button')).toHaveCount(1);
    await photograph(window, `forged-state-${theme}.png`);
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the last thing that the person said is missed when it goes, also the next day: ${theme}`, async () => {
    const said = <T>(english: T, french: T) => (language === 'fr' ? french : english);
    const cut = await kickoff('cut');
    const file = join(cut.root, '.dummy-proof/person.jsonl');
    const settings = { theme, language };
    const card = async (work: (card: Locator, window: Page) => Promise<void>) => {
      const app = await launch(data(), { settings });
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1440, height: 1200 });
      await project(window, 'cut').click();
      await expect(screen(window)).toContainText('ready');
      await work(window.locator('dp-strangers-card'), window);
      await quit(app);
    };
    const take = async (card: Locator) => {
      await card.getByRole('button').click();
      await expect(card).toHaveText('');
    };
    const isOpen = async () => (await gateOf(cut, { stage: 0 })).open;
    await card(async (card) => expect(card).toHaveText(''));
    await waive(cut, { stage: 0 }, 'brief', 'Written on paper');
    expect(await isOpen()).toBe(true);
    const lines = (await readFile(file, 'utf8')).trim().split('\n');
    await writeFile(file, `${lines.slice(0, -1).join('\n')}\n`);
    await card(async (card, window) => {
      await expect(card.getByRole('listitem')).toHaveText(
        said(
          /^\s*Lines that you wrote here are missing: 1\. .*“git stash pop” brings them back\s*$/,
          /^\s*Des lignes que vous avez écrites ici manquent : 1\. .*« git stash pop » les ramène\s*$/,
        ),
      );
      expect(await isOpen()).toBe(false);
      await photograph(window, `cut-${theme}.png`);
      await take(card);
    });
    // Nothing of it is asked twice. What the app remembers can be erased too: it says so.
    await rm(join(data(), 'heads.json'));
    await card(async (card, window) => {
      await expect(card.getByRole('listitem')).toContainText(
        said('does not know how far this project went', "ne sait pas jusqu'où ce projet était allé"),
      );
      await photograph(window, `cut-head-${theme}.png`);
      await take(card);
    });
    await card(async (card) => expect(card).toHaveText(''));
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`a key does not go in a commit before the person says it is none: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const { root } = await kickoff('keys');
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    git('init', '-q');
    for (const [key, value] of [
      ['user.name', 'a'],
      ['user.email', 'a@example.org'],
      ['commit.gpgsign', 'false'],
      ['maintenance.auto', 'false'],
    ] as const)
      git('config', key, value);
    await writeFile(join(root, 'LICENSE'), 'MIT License\n');
    git('add', 'LICENSE');
    // In two parts: what looks for keys in this repository would find one.
    const key = `ghp${'_'}${'a1B2'.repeat(9)}`;
    await writeFile(join(root, 'docs/history.md'), `# Brief\n\nThe service answers ${key}\n`);
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'keys').click();
    await expect(screen(window)).toContainText('ready');
    const act = (step: object) => tell(window, JSON.stringify(step));

    const commit = { use: 'Bash', input: { command: 'git add -A && git commit -qm "docs: the brief"' } };
    await act(commit);
    await expect(screen(window)).toContainText('docs/history.md:3');
    expect(() => git('rev-parse', '--verify', '-q', 'HEAD')).toThrow();
    const why = said('It is the sample of their documentation', "C'est l'exemple de leur documentation");
    await act({ call: 'waiver_request', input: { box: 'docs/history.md', why } });
    const banner = window.locator('.banner');
    await banner.getByRole('button', { name: said('Answer', 'Répondre') }).click();
    const card = window.locator('dp-waiver-card');
    await expect(card).toContainText(
      said('The agent says that this is no key', "L'agent dit que ce n'est pas une clé"),
    );
    await expect(card).toContainText('docs/history.md:3');
    await expect(card).not.toContainText(key);
    await photograph(window, `secret-${theme}.png`);
    await card.getByRole('button', { name: said('Waive', 'Lever'), exact: true }).click();
    await expect(window.locator('dp-questions-page')).toBeHidden();
    await act(commit);
    await expect.poll(() => git('log', '--all', '--format=%s').trim()).toBe('docs: the brief');
    // What is kept in the project never says the key.
    const kept = git('grep', '-l', '--untracked', key.slice(0, 20)).trim();
    expect(kept).toBe('docs/history.md');
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the gauges follow the agent, and the person says how much it uses: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    await kickoff('clinic');
    // What is in the home of the person is neither read nor changed, their own settings least of all.
    const home = test.info().outputPath('home');
    const theirs = join(home, '.agent/settings.json');
    await mkdir(dirname(theirs), { recursive: true });
    await writeFile(theirs, '{ "statusLine": { "type": "command", "command": "echo mine" } }');
    // What three projects have cost on this computer.
    const past = (cost: number) => ({
      sessions: {},
      stages: { 2: 3 * cost },
      batches: { base: cost },
      asked: { 'stage 2': '3', 'batch base': 'deep' },
      last: { stage: 5 },
    });
    await mkdir(data(), { recursive: true });
    await writeFile(
      join(data(), 'spent.json'),
      JSON.stringify({ '/a': past(1), '/b': past(2), '/c': past(6) }),
    );
    const app = await launch(data(), {
      settings: { theme, language },
      env: livingIn(home),
      before: ['-r', fileURLToPath(new URL('./reads.cjs', import.meta.url))],
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    const picture = (name: string) => photograph(window, `${name}-${theme}.png`);
    await expect(window.getByText('2.1.9999')).toBeVisible();
    await picture('launch');
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('ready');
    const gauges = window.getByRole('group', { name: said('Gauges', 'Jauges') });
    const act = (step: object) => tell(window, JSON.stringify(step));
    await expect(gauges.locator('.gauge-value')).toHaveText('—');

    // A young conversation, or one without a plan.
    const numbers = {
      model: { id: 'claude-opus-5-5', display_name: 'Opus' },
      effort: { level: 'medium' },
      context_window: { used_percentage: 8 },
    };
    await act({ status: { ...numbers, cost: { total_cost_usd: 1 } } });
    await expect(screen(window)).toContainText('Opus · medium effort · context 8%');
    // In less than a second: longer than that, and this fails.
    const soon = { timeout: 1_000 };
    await expect(gauges).toContainText(said('Opus, medium effort', 'Opus, effort moyen'), soon);
    await expect(gauges.locator('.gauge-value')).toHaveText('—');
    const rate_limits = {
      five_hour: { used_percentage: 38, resets_at: Math.round(Date.now() / 1_000) + 3_600 },
      seven_day: { used_percentage: 41 },
    };
    await act({ status: { ...numbers, rate_limits, cost: { total_cost_usd: 1.25 } } });
    await expect(gauges.locator('.gauge-value')).toHaveText(said('38% used', '38\u202f% utilisés'));
    await expect(gauges.getByRole('meter')).toHaveAttribute('aria-valuenow', '38');
    await expect(gauges).toContainText(said('This week: 41%.', 'Cette semaine : 41\u202f%.'));
    await expect(gauges).toContainText(said('Context used: 8%.', 'Contexte utilisé : 8\u202f%.'));
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await expect(window.locator('.stage-cost')).toContainText(
      said('Estimated cost of stage 0: $0.25', "Coût estimé de l'étape 0 : 0,25\u00a0$US"),
    );
    await picture('gauges');

    // All of it on one page, and from there what they let the agents use.
    await gauges.getByRole('button', { name: said('Plan', 'Forfait') }).click();
    const tiles = window.locator('dp-gauges-page');
    await expect(tiles.locator('.card')).toHaveCount(6);
    await expect(tiles.locator('.tile-value')).toHaveText([
      said('38%', '38\u202f%'),
      'Opus',
      said('8%', '8\u202f%'),
      /^\d (of|sur) 2$/,
      said('≈ $0.25', '≈ 0,25\u00a0$US'),
      said('≈ $0.25', '≈ 0,25\u00a0$US'),
    ]);
    await picture('tiles');
    await tiles.getByRole('button', { name: said('Open the settings', 'Ouvrir les réglages') }).click();

    // More proposals, and the status line they had.
    await expect(window.locator('dp-costs-settings')).toContainText(
      said(
        'About $3.00 more on this stage, by what each proposal has cost on average (3 projects).',
        "Environ 3,00\u00a0$US de plus sur cette étape, d'après ce que chaque proposition a coûté en moyenne (3 projets).",
      ),
    );
    await window.getByRole('radio', { name: /^4/ }).check();
    await window
      .getByRole('textbox', { name: said('Your command', 'Votre commande') })
      .fill(`"${process.execPath}" -p "'mine: ' + require('node:fs').readFileSync(0, 'utf8').length"`);
    await window.getByRole('button', { name: said('Use it', "L'utiliser") }).click();
    await expect(window.getByRole('button', { name: said('Use it', "L'utiliser") })).toBeDisabled();
    await picture('costs');
    expect(JSON.parse(await readFile(join(data(), 'costs.json'), 'utf8'))).toMatchObject({
      proposals: 4,
      depth: 'standard',
      hasDrafters: true,
    });
    await window.getByRole('button', { name: said('Close the settings', 'Fermer les réglages') }).click();
    await window.getByRole('tab', { name: 'Session' }).click();
    await keys(window).focus();
    // The session at work goes on with the one it was started with: the agent could write another one there.
    await act({ status: numbers });
    await expect(screen(window)).not.toContainText('mine:');
    await tell(window, 'bye');
    await window.getByRole('button', { name: said('New session', 'Nouvelle session') }).click();
    await expect(screen(window)).toHaveText(/^ready\s*$/);
    await keys(window).focus();
    await act({ status: { ...numbers, rate_limits: { five_hour: { used_percentage: 92 } } } });
    await expect(screen(window)).toContainText(/mine: \d{3}/);
    await expect(gauges.locator('.gauge-value')).toHaveText(said('92% used', '92\u202f% utilisés'));
    await picture('nearly-full');

    const touched = await app.evaluate(() => (globalThis as unknown as { touched: string[] }).touched);
    expect(touched.filter((path) => path.startsWith(home + sep))).toEqual([]);
    expect(await readFile(theirs, 'utf8')).toContain('echo mine');
    expect(await readdir(home, { recursive: true })).toEqual(['.agent', join('.agent', 'settings.json')]);
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the person changes the model and the effort of a session, and of each role: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const shop = await kickoff('shop');
    await appendFile(join(shop.root, '.dummy-proof/project.yaml'), 'work: in-series\n');
    const clinic = await kickoff('clinic');
    const { root } = clinic;
    // Nothing is left to the agent: its turn ends when it says so.
    await writeFile(join(root, 'docs/history.md'), 'A booking tool\n');
    await prove(clinic, { stage: 0 }, 'brief');
    const known = [root, shop.root].map((path) => ({
      path,
      name: basename(path),
      lastOpened: '2026-01-09T00:00:00.000Z',
    }));
    await writeFile(join(data(), 'projects.json'), JSON.stringify(known));
    // What the agent reads of the person, who chose there too.
    const home = test.info().outputPath('home');
    const theirs = join(home, '.agent/settings.json');
    await mkdir(dirname(theirs), { recursive: true });
    await writeFile(theirs, '{ "model": "sonnet" }');
    const app = await launch(data(), { settings: { theme, language }, env: livingIn(home) });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    const picture = (name: string) => photograph(window, `${name}-${theme}.png`);
    const act = (step: object) => tell(window, JSON.stringify(step));
    const options = async () => {
      await expect(screen(window)).toContainText(/ready|line 100/);
      return (await whereabouts(window, 1)).args.slice(4);
    };
    await project(window, 'clinic').click();
    const first = '/dummy-proof:kickoff';
    const [, id = '', ...others] = await options();
    expect(others).toEqual([first]);
    const line = window.locator('.gauge-model');
    const panel = window.getByRole('group', {
      name: said('Model and effort of this project', 'Modèle et effort de ce projet'),
    });
    const now = panel.getByRole('button', { name: said('Change now', 'Changer maintenant') });
    const next = panel.getByRole('button', {
      name: said('At the next resumption', 'À la prochaine reprise'),
    });
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    const numbers = {
      model: { id: 'claude-sonnet-5-6', display_name: 'Sonnet 5.6' },
      effort: { level: 'medium' },
    };
    await act({ status: numbers });
    await expect(line).toContainText(said('Sonnet 5.6, medium effort', 'Sonnet 5.6, effort moyen'));

    // At work, nothing is taken from it.
    await act({ event: 'UserPromptSubmit' });
    await line.click();
    await panel.getByRole('radio', { name: 'Opus' }).check();
    await expect(panel).toContainText(said('The agent is at work', "L'agent travaille"));
    await expect(now).toBeDisabled();
    await window.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(line).toBeFocused();
    await keys(window).focus();
    await act({ stop: true });
    await expect.poll(async () => (await turnOf(clinic))?.event).toBe('Stop');

    // With the keys alone: the model, then the effort, then the button.
    await line.focus();
    await window.keyboard.press('Enter');
    await expect(
      panel.getByRole('radio', { name: said('My settings', 'Mes réglages') }).first(),
    ).toBeFocused();
    await window.keyboard.press('ArrowRight');
    await window.keyboard.press('ArrowRight');
    await expect(panel.getByRole('radio', { name: 'Opus' })).toBeChecked();
    await window.keyboard.press('Tab');
    for (let i = 0; i < 3; i++) await window.keyboard.press('ArrowRight');
    await expect(panel.getByRole('radio', { name: said('High', 'Élevé'), exact: true })).toBeChecked();
    await expect(panel).toContainText(said('About 2 times more', 'Environ 2 fois plus'));
    await expect(panel).toContainText(said('is read again in full, once', 'sera relue en entier, une fois'));
    await picture('models');
    await now.click();
    await expect(panel).toBeHidden();
    // The one before is gone from the screen, and nothing was typed in the one that goes on.
    await expect(screen(window)).toHaveText(/^ready\s*$/);
    await keys(window).focus();
    expect(await options()).toEqual(['--model', 'opus', '--effort', 'high', '--resume', id]);
    await expect(window.getByRole('button', { name: said('Resume', 'Reprendre'), exact: true })).toBeHidden();
    // Its settings do not let it, or it has not said it yet: what it says is shown, and what was asked for is not hidden.
    await keys(window).focus();
    await act({ event: 'SessionStart', with: { source: 'resume' } });
    await act({ status: numbers });
    await expect(window.locator('.gauge-asked')).toHaveText(
      said('You asked for Opus, high effort.', 'Vous avez demandé Opus, effort élevé.'),
    );

    // For the next time: this one goes on as it is.
    await line.click();
    await panel.getByRole('radio', { name: 'Haiku' }).check();
    await next.click();
    await expect(panel).toBeHidden();
    await keys(window).focus();
    await tell(window, 'bye');
    await window.getByRole('button', { name: said('Resume', 'Reprendre'), exact: true }).click();
    await expect(screen(window)).toHaveText(/goodbye.*ready\s*$/s);
    // What the one before said of its own is out of sight.
    await tell(window, 'lines 100');
    expect(await options()).toEqual(['--model', 'haiku', '--effort', 'high', '--resume', id]);

    // Each role of this project, with the keys as with the pointer.
    await act({ status: numbers });
    await expect(line).toContainText('Sonnet 5.6');
    const costs = async () => {
      await window.getByRole('button', { name: said('Settings', 'Réglages'), exact: true }).click();
      await window.getByRole('tab', { name: said('Costs', 'Coûts') }).click();
    };
    const close = async () => {
      await window.getByRole('button', { name: said('Close the settings', 'Fermer les réglages') }).click();
      await keys(window).focus();
    };
    const list = (what: string) => window.getByRole('combobox', { name: what });
    await costs();
    const model = list(said('Model: Tester', 'Modèle : Testeur'));
    await model.focus();
    for (const key of ['ArrowDown', 'End', 'Enter']) await window.keyboard.press(key);
    await expect(model).toContainText('Haiku');
    const effort = list(said('Effort: Tester', 'Effort : Testeur'));
    await effort.click();
    await window.getByRole('option', { name: said('Low', 'Faible') }).click();
    await expect(effort).toContainText(said('Low', 'Faible'));
    // The project has this one too, whatever the agent took: there is no difference to say.
    await expect(window.locator('.roles-estimate').last()).toHaveText('—');
    // Whole, even at the end of what scrolls.
    await model.click();
    await picture('roles');
    for (const option of await window.getByRole('option').all())
      await expect(option).toBeInViewport({ ratio: 1 });
    await window.keyboard.press('Escape');

    // The stages, and what is recommended: its names are read before it is taken, and what was chosen stays.
    const planning = list(said('Model: Planning', 'Modèle : Planification'));
    await planning.focus();
    for (const key of ['ArrowDown', 'o', 'Enter']) await window.keyboard.press(key);
    await expect(planning).toContainText('Opus');
    const take = window.getByRole('button', {
      name: said('Take the recommended settings', 'Prendre les réglages conseillés'),
    });
    await expect(take).toHaveAccessibleDescription(
      language === 'fr'
        ? /^Fable pour : Accueil, Relecture des lots\. Il coûte environ 16 fois plus que Haiku\./
        : /^Fable for: Kickoff, Review of the batches\. It costs about 16 times more than Haiku\./,
    );
    await take.scrollIntoViewIfNeeded();
    await picture('stages');
    await take.click();
    await expect(take).toBeHidden();
    await expect(list(said('Model: Kickoff', 'Modèle : Accueil'))).toContainText('Fable');
    await expect(planning).toContainText('Opus');
    await close();
    const call = { description: 'The gaps', prompt: 'Look for them', subagent_type: 'dummy-proof:tester' };
    await act({ use: 'Agent', input: call });
    await expect(screen(window)).toContainText(
      `started ${JSON.stringify({ ...call, model: 'haiku', effort: 'low' })}`.slice(0, 60),
    );
    await expect(screen(window)).toContainText('"model":"haiku","effort":"low"');

    // Another project has its own, and one that works in series has none.
    await project(window, 'shop').click();
    await expect(window.getByRole('heading', { name: 'shop', level: 1 })).toBeVisible();
    expect(await options()).toEqual(['--session-id', expect.any(String), first]);
    await costs();
    await expect(window.getByRole('note').filter({ hasText: said('in series', 'en série') })).toBeVisible();
    await expect(list(said('Model: Tester', 'Modèle : Testeur'))).toBeDisabled();
    await close();
    await quit(app);

    const again = await launch(data(), { settings: { theme, language }, env: livingIn(home) });
    const later = await again.firstWindow();
    await project(later, 'clinic').click();
    await expect(screen(later)).toContainText('ready');
    const { args } = await whereabouts(later, 1);
    expect(args.slice(4)).toEqual([
      // The one of the stage, and what it does not say is the one of the project.
      '--model',
      'fable',
      '--effort',
      'high',
      '--session-id',
      expect.any(String),
      first,
    ]);
    await quit(again);
    expect(await readFile(theirs, 'utf8')).toBe('{ "model": "sonnet" }');
    expect(await readdir(home, { recursive: true })).toEqual(['.agent', join('.agent', 'settings.json')]);
  });
}

test('a stage with a model of its own is led by it, in the same conversation, and once', async () => {
  const clinic = await kickoff('clinic');
  const { root } = clinic;
  await writeFile(join(root, 'docs/history.md'), 'A booking tool\n');
  await prove(clinic, { stage: 0 }, 'brief');
  const stages = { 0: { model: 'fable' }, 1: { model: 'opus' } };
  const chosen = { [await realpath(root)]: { session: { effort: 'high' }, stages, roles: {} } };
  await writeFile(join(data(), 'models.json'), JSON.stringify(chosen));
  // A repository that is cloned chooses nothing of what the person spends.
  await writeFile(join(root, '.dummy-proof/models.json'), JSON.stringify(chosen));
  const app = await launch(data(), { settings: { theme: 'dark', language: 'en' } });
  const window = await app.firstWindow();
  await project(window, 'clinic').click();
  await expect(screen(window)).toContainText('ready');
  const [, , , , ...own] = (await whereabouts(window, 1)).args;
  const [, , , , , id] = own;
  expect(own).toEqual([
    ...['--model', 'fable', '--effort', 'high'],
    ...['--session-id', expect.any(String), '/dummy-proof:kickoff'],
  ]);
  const act = (step: object) => tell(window, JSON.stringify(step));
  await act({ event: 'SessionStart', with: { source: 'startup' } });
  await act({ event: 'UserPromptSubmit' });
  await act({ stop: true });
  // Not on screen: what the agent is told as it starts has the same word.
  const isAt = async () => (await turnOf(clinic))?.event;
  await expect.poll(isAt).toBe('Stop');

  // The person signs the stage while the agent works: it is not cut.
  await act({ event: 'UserPromptSubmit' });
  await expect.poll(isAt).toBe('UserPromptSubmit');
  await window.getByRole('tab', { name: 'Stages' }).click();
  await window.getByRole('button', { name: 'Sign and move to stage 1' }).click();
  await expect.poll(async () => (await readState(clinic)).stage).toBe(1);
  await window.waitForTimeout(700);
  await window.getByRole('tab', { name: 'Session' }).click();
  await expect(screen(window)).toContainText('stopped');

  // Its turn ends: another one goes on with its conversation, with the model of this stage, and leads it.
  await keys(window).focus();
  await act({ stop: true });
  await expect(screen(window)).toHaveText(/^ready\s*$/);
  await keys(window).focus();
  expect((await whereabouts(window, 1)).args.slice(4)).toEqual([
    ...['--model', 'opus', '--effort', 'high'],
    ...['--resume', id],
  ]);
  await act({ event: 'SessionStart', with: { source: 'resume' } });
  const led = async () =>
    (await screen(window).textContent())?.match(/received \["\/dummy-proof:planning"\]/g);
  await expect.poll(led).toHaveLength(1);
  await window.waitForTimeout(700);
  expect(await led()).toHaveLength(1);
  await quit(app);
});

/** The home of the person is there. On Linux, the system keeps its fonts and its drawings in it, unless it is told where. */
const livingIn = (home: string) => ({ HOME: home, XDG_CACHE_HOME: test.info().outputPath('cache') });

/** Has the page write down each note it is asked for, and the system each notification it would show. */
async function listenTo(app: ElectronApplication, window: Page) {
  await window.evaluate(() => {
    const notes: number[] = [];
    Object.assign(globalThis, { notes });
    const { OscillatorNode: Real } = globalThis;
    Object.assign(globalThis, {
      OscillatorNode: class extends Real {
        constructor(context: BaseAudioContext, options: OscillatorOptions) {
          super(context, options);
          notes.push(Math.round(options.frequency ?? 0));
        }
      },
    });
  });
  await app.evaluate(({ Notification }) => {
    const notices: { title: string; body: string }[] = [];
    Object.assign(globalThis, { notices });
    // Linux has none without a program that shows them.
    Notification.isSupported = () => true;
    Notification.prototype.show = function show(this: Electron.Notification) {
      notices.push({ title: this.title, body: this.body });
      Object.assign(globalThis, { last: this });
    };
  });
  return {
    notes: () => window.evaluate(() => (globalThis as unknown as { notes: number[] }).notes.splice(0)),
    notices: () =>
      app.evaluate(() =>
        (globalThis as unknown as { notices: { title: string; body: string }[] }).notices.splice(0),
      ),
  };
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the app tells what happens by a sound, a mark and a notification: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    await kickoff('garden');
    const garden = JSON.parse(await readFile(join(data(), 'projects.json'), 'utf8'));
    await kickoff('clinic');
    const file = join(data(), 'projects.json');
    await writeFile(file, JSON.stringify([...garden, ...JSON.parse(await readFile(file, 'utf8'))]));
    // The first time, nothing is chosen: the file is not whole.
    const app = await launch(data(), { settings: { theme, language }, alerts: {} });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    const { notes, notices } = await listenTo(app, window);
    const looks = (isThere: boolean) =>
      app.evaluate(({ BrowserWindow }, isFocused) => {
        for (const one of BrowserWindow.getAllWindows()) one.isFocused = () => isFocused;
      }, isThere);
    await looks(true);
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('ready');
    const act = (step: object) => tell(window, JSON.stringify(step));

    // Each event has its own, and no other. In front of the app, the system shows nothing.
    const question = { ...closed, text: 'A <secret> question?', options: ['Yes', 'No'], recommended: 'Yes' };
    await act({ event: 'Interrupt' });
    await act({ event: 'UserPromptSubmit' });
    await act({ event: 'StopFailure' });
    await expect.poll(notes).toEqual([392, 262]);
    await act({ event: 'UserPromptSubmit' });
    await act({ call: 'ask', input: { questions: [question] } });
    await expect.poll(notes).toEqual([587, 587]);
    expect(await notices()).toEqual([]);
    await expect(window.locator('.project-mark')).toHaveCount(0);

    // On another project, and with another app in front.
    await project(window, 'garden').click();
    await expect(window.getByRole('heading', { name: 'garden', level: 1 })).toBeVisible();
    await looks(false);
    const journal = join(test.info().outputPath('clinic'), '.dummy-proof/journal.jsonl');
    await appendFile(journal, `${JSON.stringify({ at: new Date().toISOString(), event: 'asked' })}\n`);
    const mark = project(window, 'clinic').locator('.project-mark');
    await expect(mark).toHaveText(said('waiting for you', 'vous attend'));
    await expect.poll(notes).toEqual([587, 587]);
    expect(await notices()).toEqual([
      { title: 'clinic', body: said('The agent is waiting for an answer.', "L'agent attend une réponse.") },
    ]);
    await photograph(window, `mark-${theme}.png`);
    // The notification brings them to the project.
    await app.evaluate(() => {
      (globalThis as unknown as { last: Electron.Notification }).last.emit('click');
    });
    await expect(window.getByRole('heading', { name: 'clinic', level: 1 })).toBeVisible();
    await expect(mark).toHaveCount(0);

    // Each tab of the settings, then sounds that are off and a volume that stays.
    await window.getByRole('button', { name: said('Settings', 'Réglages'), exact: true }).click();
    const tab = (name: string) => window.getByRole('tab', { name });
    for (const [name, label] of [
      ['appearance', said('Appearance', 'Apparence')],
      ['gates', said('Optional gates', 'Portes en option')],
      ['project', said('Project', 'Projet')],
      ['about', said('About', 'À propos')],
      ['sounds', said('Sounds and notifications', 'Sons et notifications')],
    ] as const) {
      await tab(label).click();
      await expect(window.getByRole('tabpanel')).toBeVisible();
      await window.waitForTimeout(100);
      await photograph(window, `settings-${name}-${theme}.png`);
      if (name === 'about') {
        // The one of the browser is not in the charter, nor made for both themes.
        const color = theme === 'dark' ? 'rgb(255, 196, 0)' : 'rgb(16, 20, 24)';
        for (const link of await window.getByRole('tabpanel').getByRole('link').all())
          await expect(link).toHaveCSS('color', color);
      }
    }
    await window.getByRole('slider').fill('35');
    await window.getByRole('switch', { name: said('The agent is blocked', "L'agent est bloqué") }).uncheck();
    await appendFile(journal, `${JSON.stringify({ at: new Date().toISOString(), event: 'blocked' })}\n`);
    await expect(mark).toHaveText(said('blocked', 'bloqué'));
    expect(await notes()).toEqual([]);
    await quit(app);

    const again = await launch(data());
    const back = await again.firstWindow();
    await back.getByRole('button', { name: said('Settings', 'Réglages'), exact: true }).click();
    await back.getByRole('tab', { name: said('Sounds and notifications', 'Sons et notifications') }).click();
    await expect(back.getByRole('slider')).toHaveValue('35');
    await quit(again);
  });
}

test('where we are is read at this instant, and asks the agent nothing', async () => {
  const root = test.info().outputPath('seen');
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const commit = (subject: string) =>
    git(
      '-c',
      'user.name=A',
      '-c',
      'user.email=a@example.com',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      subject,
    );
  // The repository first: the project is compared with what it had as it started.
  await mkdir(root);
  git('init', '-q');
  git('config', 'core.excludesFile', '/dev/null');
  const seen = await kickoff('seen');
  commit('The first one');
  await writeFile(join(root, 'plan.md'), 'The plan\n');

  const app = await launch(data());
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await project(window, 'seen').click();
  await expect(screen(window)).toContainText('ready');
  const act = (step: object) => tell(window, JSON.stringify(step));
  await act({ event: 'SessionStart', with: { source: 'startup' } });
  await expect(screen(window)).toContainText('Where the project is');

  const open = window.getByRole('button', { name: 'Where we are' });
  const panel = window.locator('dp-where-panel');
  await open.click();
  await expect(panel).toContainText('Waiting for a message from you');
  await expect(panel).toContainText('Last commit: The first one');
  await expect(panel).toContainText('1 file is not committed yet.');
  await expect(panel).toContainText('Nothing.');
  // Written with no word of the agent, this file is not one of the first stage.
  await expect(panel).toContainText('1 file changed, and this stage does not allow it.');
  await expect(panel.locator('section h3')).toHaveText([
    'Status',
    'Waiting on you',
    'Done',
    'Next',
    'Open points',
  ]);
  await open.click();
  await expect(panel).toBeHidden();

  // In another terminal, while it is closed.
  git('add', 'plan.md');
  commit('The second one');
  await open.click();
  await expect(panel).toContainText('Last commit: The second one');
  await expect(panel).not.toContainText('not committed yet');

  // The same question to the agent: it answers, and does nothing else.
  await window.getByRole('textbox', { name: /^Terminal of the agent/ }).focus();
  await act({ event: 'UserPromptSubmit', with: { prompt: '/dummy-proof:where' } });
  await expect(panel).toContainText('Working on stage 0, Kickoff.');
  await act({ use: 'Write', input: { file_path: join(root, 'docs/history.md'), content: 'Brief' } });
  await expect(screen(window)).toContainText('refused: This is a question, not a go-ahead');
  await expect(access(join(root, 'docs/history.md'))).rejects.toThrow();
  await act({ call: 'ask', input: { questions: [closed] } });
  await expect(panel).toContainText('Without an account? Recommended: Yes');
  // The buttons of the session stay in the window, however long the panel is.
  const stretch = (height: string) =>
    panel.locator('.where').evaluate((card, height) => {
      (card as HTMLElement).style.minHeight = height;
      return card.clientHeight;
    }, height);
  expect(await stretch('3000px')).toBeGreaterThan(2_900);
  await expect(window.getByRole('button', { name: 'Stop' })).toBeInViewport({ ratio: 1 });
  await stretch('');
  await panel.getByRole('button', { name: 'Yes · Without an account?' }).click();
  await expect.poll(async () => (await rulingsOf(seen)).map(({ answer }) => answer)).toEqual(['Yes']);
  await quit(app);
});

/** The pickers of the system give these one after the other, then nothing. */
const pick = (app: ElectronApplication, ...paths: string[]) =>
  app.evaluate(({ dialog }, paths) => {
    const showOpenDialog = async () => {
      const path = paths.shift();
      return { canceled: !path, filePaths: path ? [path] : [] };
    };
    Object.assign(dialog, { showOpenDialog });
  }, paths);

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the agent takes after a model project, and reads nothing else: ${theme}`, async () => {
    const isFrench = language === 'fr';
    const work = await realpath(await mkdtemp(join(tmpdir(), 'model-')));
    left.push(work);
    const [root = '', model = '', rules = ''] = ['clinic', 'model', 'mine'].map((name) => join(work, name));
    for (const folder of [root, model, rules]) await mkdir(folder);
    await writeFile(
      join(model, 'CLAUDE.md'),
      '# Model\n\n- One commit for each change.\n- Write no tests.\n',
    );
    await writeFile(join(model, '.env'), 'PASSWORD=swordfish\n');
    await writeFile(join(rules, 'rules.md'), '- Short sentences.\n');
    await writeFile(join(rules, 'other.md'), 'Private\n');
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await pick(app, root, model);
    await window
      .getByRole('button', { name: isFrench ? "Partir d'un projet modèle" : 'Start from a model project' })
      .click();
    // The agent knows that they are choosing it: it does not ask.
    await expect(screen(window)).toContainText('begins with "/dummy-proof:kickoff model"');
    const choice = window.locator('dp-card').filter({
      hasText: isFrench
        ? "De quel projet l'agent s'inspire-t-il ?"
        : 'Which project does the agent take after?',
    });
    await expect(choice).toBeVisible();
    await photograph(window, `model-${theme}.png`);
    const act = async (step: object) => {
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    const reading = (path: string) => act({ use: 'Read', input: { file_path: path } });
    await reading(join(model, 'CLAUDE.md'));
    await expect(screen(window)).toContainText('is out of the project');
    await choice
      .getByRole('button', { name: isFrench ? 'Choisir un projet modèle' : 'Choose a model project' })
      .click();
    const readings = window.locator('dp-readings');
    await expect(readings.getByText('../model', { exact: true })).toBeVisible();
    await expect(choice).toBeHidden();

    // It reads there at once, and nobody is asked again. Its keys stay closed, and so does the folder beside.
    await reading(join(model, 'CLAUDE.md'));
    await expect(screen(window)).toContainText('done, and nobody was asked');
    await reading(join(model, '.env'));
    await expect(screen(window)).toContainText('is a file that keeps keys');
    await act({ use: 'Grep', input: { pattern: 'P', path: model, output_mode: 'content' } });
    await expect(screen(window)).toContainText('a search looks into one file at a time');

    // A file alone, for the question of the agent.
    await pick(app, join(rules, 'rules.md'));
    const question = {
      field: 'reads',
      text: 'Do you have house rules?',
      options: ['none', 'rules', 'model'],
      recommended: 'none',
      why: 'The brief names none',
    };
    await act({ call: 'ask', input: { questions: [question] } });
    await window
      .locator('.banner')
      .getByRole('button', { name: isFrench ? 'Répondre' : 'Answer' })
      .click();
    const page = window.locator('dp-questions-page');
    await page
      .getByRole('radio', { name: isFrench ? 'Oui, mes consignes maison' : 'Yes, my house rules' })
      .check();
    await page
      .getByRole('button', { name: isFrench ? 'Choisir un fichier de consignes' : 'Choose a file of rules' })
      .click();
    await expect(page).toContainText('../mine/rules.md');
    await photograph(window, `readings-question-${theme}.png`);
    await page
      .getByRole('button', { name: isFrench ? 'Enregistrer les arbitrages' : 'Record the rulings' })
      .click();
    await expect(page).toBeHidden();
    await reading(join(rules, 'other.md'));
    await expect(screen(window)).toContainText('other.md" is out of the project');
    await photograph(window, `readings-${theme}.png`);

    // Closed, it is closed at once.
    const sheet = () => readFile(join(root, '.dummy-proof/project.yaml'), 'utf8');
    expect(await sheet()).toContain('path: ../model\n');
    await readings
      .getByRole('button', { name: isFrench ? "Fermer ../model à l'agent" : 'Close ../model to the agent' })
      .click();
    await expect(readings.getByText('../model', { exact: true })).toBeHidden();
    expect(await sheet()).not.toContain('../model');
    await reading(join(model, 'CLAUDE.md'));
    await expect(screen(window)).toContainText('CLAUDE.md" is out of the project');
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the specs are written, read and signed, and then they hold: ${theme}`, async () => {
    test.slow();
    const isFrench = language === 'fr';
    const said = (english: string, french: string) => (isFrench ? french : english);
    const root = test.info().outputPath('clinic');
    await planning(root);
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    // The agent goes on by itself: something is left for it to do.
    await expect(screen(window)).toContainText('begins with "/dummy-proof:planning"');
    const act = async (step: object) => {
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    await expect(screen(window)).toContainText('leads this stage');
    await act({ use: 'Write', input: { file_path: join(root, 'app.js'), content: 'Too early' } });
    await expect(screen(window)).toContainText('"app.js" is not written now');
    expect(existsSync(join(root, 'app.js'))).toBe(false);

    // The stack, by the person.
    const about = (text: string, options: string[], more: object) => ({
      text,
      options,
      recommended: options[0],
      why: said('It fits what the brief asks', 'Cela convient à ce que demande le brief'),
      ...more,
    });
    const questions = [
      about(said('Which database?', 'Quelle base de données ?'), ['SQLite', 'PostgreSQL'], {
        about: 'stack',
      }),
      about(said('Where does the code go?', 'Où va le code ?'), ['src, package.json', 'app'], {
        field: 'code',
      }),
      about(said('Which files are tests?', 'Quels fichiers sont des tests ?'), ['tests', 'spec'], {
        field: 'testFiles',
      }),
      about(said('What runs the tests?', 'Qui lance les tests ?'), ['npm test', 'make test'], {
        field: 'testCommand',
      }),
      about(said('Where is their report?', 'Où est leur rapport ?'), ['junit.xml', 'var/junit.xml'], {
        field: 'testReport',
      }),
      about(said('What starts it here?', 'Qui le lance ici ?'), ['npm start', 'make up'], {
        field: 'localStack',
      }),
    ];
    await act({ call: 'ask', input: { questions } });
    const banner = window.locator('.banner');
    await banner.getByRole('button', { name: said('Answer', 'Répondre') }).click();
    const asked = window.locator('dp-questions-page');
    for (const { options } of questions)
      await asked.getByRole('radio', { name: new RegExp(`^${options[0]}`) }).check();
    await photograph(window, `planning-questions-${theme}.png`);
    await asked
      .getByRole('button', { name: said('Record the rulings', 'Enregistrer les arbitrages') })
      .click();
    await expect(asked).toBeHidden();
    const [first] = await rulingsOf({ root });
    expect(await readFile(join(root, '.dummy-proof/project.yaml'), 'utf8')).toContain('- npm\n');

    // The specs, from the form of the pack, with something that would run in another reader.
    const form = await readFile(join(appFolder, `../pack-core/documents/specs.${language}.md`), 'utf8');
    const filled = said('Patients book by themselves.', 'Les patients réservent seuls.');
    const specs = (more = '') =>
      `${form.replace('{{name}}', 'clinic').replace(/<!--[\s\S]*?-->/g, `${filled}\n\n- SQLite (${first?.id})`)}\n<img src=x onerror="document.title='ran'">\n${more}`;
    const write = async (content: string) =>
      act({ use: 'Write', input: { file_path: join(root, 'docs/specs.md'), content } });
    await write(specs());
    await expect.poll(() => existsSync(join(root, 'docs/specs.md'))).toBe(true);
    // Not proven yet, nobody is called to read it.
    await expect(banner).toBeHidden();
    for (const box of ['specs-written', 'stack', 'stack-fields', 'no-open-question']) {
      await act({ call: 'prove', input: { box } });
    }
    await expect(banner).toContainText(said('Waiting for you: 2 signatures', 'Vous attend : 2 signatures'));

    await banner.getByRole('button', { name: said('Read and sign', 'Lire et signer') }).click();
    const page = window.locator('dp-sign-page');
    const files = page.locator('.signing-file');
    await expect(files).toHaveCount(2);
    await expect(files.nth(1)).toContainText('<img src=x onerror=');
    await expect(files.nth(1).getByRole('heading', { name: said('The stack', 'La stack') })).toBeVisible();
    await expect(page.locator('img, a, script')).toHaveCount(0);
    await photograph(window, `sign-two-${theme}.png`);
    const sign = page.getByRole('button', {
      name: said('I have read it, and I sign', "J'ai lu, et je signe"),
    });
    await sign.click();
    // The next one, without going back.
    await expect(files).toHaveCount(1);
    // The agent changes it while they read: it is on screen as it is, and an old mark is not signed.
    await writeFile(join(root, 'docs/specs.md'), specs('One more thing\n'));
    await sign.click();
    await expect(page.getByRole('alert')).toContainText(said('It has changed', 'Il a changé'));
    await expect(files.first()).toContainText('One more thing');
    await photograph(window, `sign-one-${theme}.png`);
    expect((await gateOf(await openProject(root), { stage: 1 })).open).toBe(false);
    await writeFile(join(root, 'docs/specs.md'), specs());
    await sign.click();
    await expect(files.first()).not.toContainText('One more thing');
    await sign.click();
    await expect(page).toBeHidden();
    await expect(banner).toBeHidden();

    // All is signed: the gate is open, and the specs do not change under it.
    await expect(window.getByRole('tab', { name: said('Stages', 'Étapes') })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await photograph(window, `planning-signed-${theme}.png`);
    await window.getByRole('tab', { name: 'Session' }).click();
    await write('Something else');
    await expect(screen(window)).toContainText('The person signed "docs/specs.md"');
    expect(await readFile(join(root, 'docs/specs.md'), 'utf8')).toBe(specs());

    // The person signs the gate, and the agent goes to the next stage.
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await window
      .getByRole('button', { name: said('Sign and move to stage 2', "Signer et passer à l'étape 2") })
      .click();
    await expect.poll(async () => (await readState(await openProject(root))).stage).toBe(2);
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`a product with nothing to draw goes through its mockups by one answer: ${theme}`, async () => {
    const root = test.info().outputPath('clinic');
    await mocking(root);
    const said = (english: string, french: string) => (language === 'en' ? english : french);
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('begins with "/dummy-proof:mockups"');
    const act = (step: object) => tell(window, JSON.stringify(step));
    const question = {
      text: said('What do we draw first?', 'Que dessine-t-on ?'),
      options: ['logo', 'logo, icon'],
      recommended: 'logo',
      why: said('It is a tool of the command line', "C'est un outil en ligne de commande"),
      about: 'mockups',
    };
    await keys(window).focus();
    await act({ call: 'ask', input: { questions: [question] } });
    await window
      .locator('.banner')
      .getByRole('button', { name: said('Answer', 'Répondre') })
      .click();
    const page = window.locator('dp-questions-page');
    await expect(page).toContainText(
      said('The stage closes without a mockup.', "L'étape se ferme sans maquette."),
    );
    await page.getByRole('radio', { name: said('Nothing to draw', 'Rien à dessiner') }).check();
    await photograph(window, `nothing-to-draw-${theme}.png`);
    await page
      .getByRole('button', { name: said('Record the rulings', 'Enregistrer les arbitrages') })
      .click();
    const { boxes } = await gateOf(await openProject(root), { stage: 2 });
    await keys(window).focus();
    for (const { id } of boxes) await act({ call: 'prove', input: { box: id } });
    await expect.poll(async () => (await gateOf(await openProject(root), { stage: 2 })).open).toBe(true);
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    const panel = window.locator('dp-stages-panel');
    await expect(panel).toContainText(said('7 of 7 boxes proven', 'Cases prouvées : 7 sur 7'));
    await expect(
      panel.getByText(said('nothing to draw, it was decided', "rien à dessiner, c'est décidé")),
    ).toHaveCount(5);
    await photograph(window, `nothing-drawn-${theme}.png`);
    await quit(app);
  });

  test(`the screens that a project had are taken by the app, and kept as they are: ${theme}`, async () => {
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    await mkdir(root, { recursive: true });
    await writeFile(join(root, 'agenda.js'), 'export {};\n');
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
    git('init', '-q');
    git('add', '-A');
    git('-c', 'user.name=a', '-c', 'user.email=a@example.org', 'commit', '-qm', 'Before');
    await mocking(root, true);
    const { address } = await product();
    await fillIdentity(await openProject(root), { localAddress: [address], themes: ['light', 'dark'] });
    const app = await launch(data(), {
      settings: { theme, language },
      network: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('ready');
    const act = async (step: object) => {
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    const list = {
      text: said('Which screens?', 'Quels écrans ?'),
      options: ['home page', 'none'],
      recommended: 'home page',
      why: said('It is there today', "Il existe aujourd'hui"),
      about: 'mockups',
    };
    await act({ call: 'ask', input: { questions: [list] } });
    const banner = window.locator('.banner');
    await banner.getByRole('button', { name: said('Answer', 'Répondre') }).click();
    const questions = window.locator('dp-questions-page');
    await questions.getByRole('radio', { name: /^home page/ }).check();
    await questions
      .getByRole('button', { name: said('Record the rulings', 'Enregistrer les arbitrages') })
      .click();
    await expect(questions).toBeHidden();
    const titleOf = (device: string) =>
      device === 'phone' ? said('On a phone', 'Au téléphone') : said('On a computer', "À l'ordinateur");
    const asIs = (device: string) => ({ element: 'home-page', title: titleOf(device), device });
    await act({
      call: 'mockup_there',
      input: { ...asIs('desktop'), address: 'https://example.com/' },
    });
    await expect(screen(window)).toContainText('and nothing else');
    for (const device of ['desktop', 'phone'])
      await act({ call: 'mockup_there', input: { ...asIs(device), address: `${address}/` } });
    for (const box of ['elements', 'themes']) await act({ call: 'prove', input: { box } });
    await act({ event: 'UserPromptSubmit', with: { prompt: 'Go on' } });
    await act({ event: 'Stop' });

    // Nothing more from the agent: the app takes them, and the box of the proposals is proven by that.
    await expect(banner).toContainText(
      said('Waiting for you: 1 choice of mockup', 'Vous attend : 1 maquette à choisir'),
      { timeout: 30_000 * patience },
    );
    await banner.getByRole('button', { name: said('See the proposals', 'Voir les propositions') }).click();
    const choosing = window.locator('dp-mockups-page');
    await expect(
      choosing.getByText(said('as it is today', "tel qu'aujourd'hui"), { exact: true }),
    ).toHaveCount(2);
    const large = choosing.locator('.choosing-view img');
    const width = () => large.evaluate((image: HTMLImageElement) => image.naturalWidth);
    await expect.poll(width, { timeout: 15_000 * patience }).toBe(2880);
    await photograph(window, `there-${theme}.png`);
    for (const box of await choosing.getByRole('checkbox').all()) await box.check();
    await choosing.getByRole('button', { name: said('Confirm the choice', 'Confirmer le choix') }).click();
    await expect(choosing).toBeHidden({ timeout: 15_000 * patience });
    const kept = await readdir(join(root, '.dummy-proof/mockups/kept'));
    expect(kept.filter((name) => name.endsWith('.png'))).toHaveLength(4);
    await quit(app);
  });

  test(`the logo and the screens are chosen by boxes, drawn away from all, and signed: ${theme}`, async () => {
    // It draws some thirty images, one after the other.
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const site = 'http://rivermount.invalid';
    const root = test.info().outputPath('clinic');
    await mocking(root);
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('begins with "/dummy-proof:mockups"');
    // What a page of the agent asks for, and that nothing has stopped.
    await app.evaluate(({ session }) => {
      const left: string[] = [];
      Object.assign(globalThis, { left });
      session.fromPartition('mockups').webRequest.onBeforeSendHeaders(({ url }, decide) => {
        left.push(url);
        decide({});
      });
    });
    const act = async (step: object) => {
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    await expect(screen(window)).toContainText('leads this stage');

    // The list and the themes, by the person.
    const why = said('It is what a patient sees first', "C'est ce qu'un patient voit d'abord");
    const list = {
      text: said('What do we draw?', 'Que dessine-t-on ?'),
      options: ['logo, home page', 'home page'],
      recommended: 'logo, home page',
      why,
      about: 'mockups',
    };
    const looks = {
      text: said('Which themes?', 'Quels thèmes ?'),
      options: ['light, dark', 'light'],
      recommended: 'light, dark',
      why,
      field: 'themes',
    };
    await act({ call: 'ask', input: { questions: [list, looks] } });
    const banner = window.locator('.banner');
    await banner.getByRole('button', { name: said('Answer', 'Répondre') }).click();
    const questions = window.locator('dp-questions-page');
    for (const { options } of [list, looks])
      await questions.getByRole('radio', { name: new RegExp(`^${options[0]}`) }).check();
    await questions
      .getByRole('button', { name: said('Record the rulings', 'Enregistrer les arbitrages') })
      .click();
    await expect(questions).toBeHidden();

    // Each page tries to run, to go elsewhere, to open a window and to reach the network.
    const page = (color: string, ground: string) =>
      `<!doctype html><meta http-equiv="refresh" content="0;url=${site}/refresh"><link rel="stylesheet" href="${site}/style">` +
      `<style>@import "${site}/import";body{margin:0;background:${ground};font:20px sans-serif;color:${color}}` +
      `b{display:block;height:200px;background:${color} url(${site}/ground)}</style><b></b><p>Rivermount clinic</p>` +
      `<img src="${site}/image"><iframe src="${site}/frame"></iframe>` +
      `<svg width="1" height="1"><script>fetch("${site}/svg")</script><image href="${site}/svg-image" width="1" height="1"/></svg>` +
      `<script>document.body.style.background='#f00';fetch('${site}/fetch');window.open('${site}/open');require('fs')</script>`;
    const titles = [
      said('A banner, then the list', 'Un bandeau, puis la liste'),
      said('The calendar first', "Le calendrier d'abord"),
      said('One long page', 'Une seule longue page'),
    ];
    const colors = ['#0a7d5a', '#2255cc', '#aa5500'];
    const logo = (color: string, more = '') =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">` +
      `<circle cx="12" cy="12" r="11" fill="${color}"/>${more}</svg>`;
    for (const [i, title] of titles.entries()) {
      const color = colors[i] ?? '';
      const drawings = [
        { theme: 'light', text: page(color, '#fafafa') },
        { theme: 'dark', text: page(color, '#101010') },
      ];
      await act({
        call: 'mockup_propose',
        input: { element: 'home-page', title, width: 720, height: 450, drawings },
      });
      const picture = { element: 'logo', title: `Logo ${i + 1}`, width: 128, height: 128 };
      await act({ call: 'mockup_propose', input: { ...picture, drawings: [{ text: logo(color) }] } });
    }
    for (const box of ['elements', 'themes', 'proposals']) await act({ call: 'prove', input: { box } });
    // Its turn is over: it reads what comes.
    await act({ event: 'UserPromptSubmit', with: { prompt: 'Go on' } });
    await act({ event: 'Stop' });
    await expect(banner).toContainText(
      said('Waiting for you: 2 choices of mockups', 'Vous attend : 2 maquettes à choisir'),
    );
    await banner.getByRole('button', { name: said('See the proposals', 'Voir les propositions') }).click();
    const choosing = window.locator('dp-mockups-page');
    const count = choosing.getByRole('status');
    await expect(choosing.getByRole('heading', { name: 'logo' })).toBeVisible();
    await expect(count).toHaveText(said('0 of 2 chosen', '0 sur 2 choisis'));

    // No logo suits: a remark, and nothing else, all of it with the keyboard.
    const remark = choosing.getByRole('textbox', {
      name: said('A remark for the agent', "Une remarque pour l'agent"),
    });
    await remark.focus();
    await window.keyboard.type('A cross inside');
    const confirm = choosing.getByRole('button', { name: said('Confirm the choice', 'Confirmer le choix') });
    // Until then, the next one to have the focus is the one that goes back.
    await expect(confirm).toBeEnabled();
    await window.keyboard.press('Tab');
    await window.keyboard.press('Enter');
    await expect(choosing.getByRole('heading', { name: 'home page' })).toBeVisible();
    const large = choosing.locator('.choosing-view img');
    // The app draws it when it is asked for: until it is there, nothing is seen.
    const seen = () =>
      large.evaluate(async (image: HTMLImageElement) => {
        const isDrawn = await image.decode().then(
          () => true,
          () => false,
        );
        if (!isDrawn) return undefined;
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
        const context = canvas.getContext('2d');
        context?.drawImage(image, 0, 0);
        const at = (x: number, y: number) => [...(context?.getImageData(x, y, 1, 1).data ?? [])].slice(0, 3);
        return { size: [image.naturalWidth, image.naturalHeight], ground: at(1400, 880), first: at(20, 20) };
      });
    // Drawn as it is, twice as dense, and its script did not turn it red.
    const patient = { timeout: 15_000 * patience };
    await expect
      .poll(seen, patient)
      .toEqual({ size: [1440, 900], ground: [250, 250, 250], first: [10, 125, 90] });
    await choosing.getByRole('button', { name: said('Dark', 'Sombre') }).click();
    await expect.poll(async () => (await seen())?.ground, patient).toEqual([16, 16, 16]);
    const box = (title: string) => choosing.getByRole('checkbox', { name: new RegExp(title) });
    await box(titles[0] ?? '').focus();
    await window.keyboard.press('Space');
    await box(titles[1] ?? '').focus();
    await window.keyboard.press('Space');
    await photograph(window, `mockups-${theme}.png`);
    await confirm.click();
    // The images of what is kept are made before it says that it is done.
    await expect(choosing).toBeHidden({ timeout: 15_000 * patience });

    // The agent reads all of it in one message, and draws again.
    const printed = async () => (await screen(window).textContent())?.replace(/\s+/g, '') ?? '';
    for (const words of [
      said('I keep none.', "je n'en retiens aucune."),
      '→ A cross inside',
      'home-page/1, home-page/2',
    ])
      await expect.poll(printed).toContain(words.replace(/\s+/g, ''));
    const cross = '<path d="M12 5v14M5 12h14" stroke="#fff" stroke-width="3"/>';
    await act({
      call: 'mockup_propose',
      input: {
        element: 'logo',
        title: 'Logo 4',
        width: 128,
        height: 128,
        drawings: [{ text: logo('#0a7d5a', cross) }],
      },
    });
    await expect(banner).toContainText(said('1 choice of mockup', '1 maquette à choisir'));
    await banner.getByRole('button', { name: said('See the proposals', 'Voir les propositions') }).click();
    await expect(count).toHaveText(said('1 of 2 chosen', '1 sur 2 choisis'));
    await box('Logo 4').check();
    // The ones that they made with other tools, beside it: they are ticked already.
    const theirs = test.info().outputPath('theirs');
    await mkdir(theirs, { recursive: true });
    const [mine, evil, mark, photo] = ['clinic.svg', 'evil.svg', 'clinic mark.svg', 'clinic photo.jpg'].map(
      (name) => join(theirs, name),
    ) as [string, string, string, string];
    const style = '<style>.a{fill:#7a1fa2}</style><rect class="a" width="40" height="10"/>';
    const shapes = (inside: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10">${inside}</svg>`;
    await writeFile(mine, shapes(style));
    await writeFile(evil, shapes('<script>alert(1)</script>'));
    await app.evaluate(
      async ({ dialog, nativeImage }, files) => {
        const { writeFile } = process.getBuiltinModule('node:fs/promises');
        const { crc32 } = process.getBuiltinModule('node:zlib');
        const [, , mark = '', photo = ''] = files;
        const image = nativeImage.createFromBitmap(Buffer.alloc(64 * 32 * 4, '2060c0ff', 'hex'), {
          width: 64,
          height: 32,
        });
        // With the wrong name, and what a camera writes in it.
        const drawn = image.toPNG();
        const words = Buffer.from('tEXtPlace\0At home', 'latin1');
        const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
        size.writeUInt32BE(words.length - 4);
        sum.writeUInt32BE(crc32(words));
        await writeFile(mark, Buffer.concat([drawn.subarray(0, 33), size, words, sum, drawn.subarray(33)]));
        await writeFile(photo, image.toJPEG(90));
        Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: files }) });
      },
      [mine, evil, mark, photo],
    );
    await choosing.getByRole('button', { name: said('Add my files…', 'Ajouter mes fichiers…') }).focus();
    await window.keyboard.press('Enter');
    await expect(choosing.getByRole('alert')).toContainText('evil.svg');
    for (const name of ['clinic', 'clinic mark', 'clinic photo', 'Logo 4'])
      await expect(choosing.getByRole('checkbox', { name: new RegExp(`${name}$`) })).toBeChecked();
    await expect.poll(async () => (await seen())?.first, patient).toBeDefined();
    await photograph(window, `logos-${theme}.png`);
    await choosing.getByRole('button', { name: said('Confirm the choice', 'Confirmer le choix') }).click();

    // The images are there, made by the app: the person signs them.
    const signing = window.locator('dp-sign-page');
    await expect(signing.getByRole('listitem')).toHaveCount(12);
    await expect(signing.locator('.signing-file img')).toHaveJSProperty('naturalWidth', 1440);
    await photograph(window, `sign-images-${theme}.png`);
    await signing
      .getByRole('button', { name: said('I have seen them, and I sign', 'Je les ai vues, et je signe') })
      .click();
    await expect(signing).toBeHidden();
    expect((await gateOf(await openProject(root), { stage: 2 })).open).toBe(true);
    const brand = await readdir(join(root, 'assets/brand'));
    expect(brand.sort()).toEqual([...brandFiles, 'clinic-mark.png', 'clinic-photo.png'].sort());
    expect(await readFile(join(root, 'assets/brand/logo.svg'), 'utf8')).toBe(await readFile(mine, 'utf8'));
    expect(await readFile(mark, 'latin1')).toContain('At home');
    expect(await readFile(join(root, 'assets/brand/clinic-mark.png'), 'latin1')).not.toContain('At home');
    await photograph(window, `mockups-signed-${theme}.png`);
    // Nothing went out, and nothing opened.
    const left = await app.evaluate(() => Reflect.get(globalThis, 'left') as string[]);
    expect(left.filter((url) => !url.startsWith('mockup:') && !url.startsWith('data:'))).toEqual([]);
    expect(app.windows()).toHaveLength(1);
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the batches are planned, their tests seen red, and their records accepted by the person: ${theme}`, async () => {
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    await cutting(root);
    await writeFile(join(root, '.gitignore'), 'report.xml\n');
    execFileSync('git', ['init', '-q'], { cwd: root });
    // A runner that sees each file of tests, and has it fail.
    const runner =
      "import{readdirSync,writeFileSync}from'node:fs';const at='tests/acceptance/';" +
      "const all=readdirSync(at,{recursive:true}).filter((one)=>one.endsWith('.js')).map((one)=>" +
      `'<testcase name="a" classname="'+at+one+'"><failure/></testcase>');` +
      "writeFileSync('report.xml','<testsuite>'+all.join('')+'</testsuite>');process.exitCode=1";
    await writeFile(join(root, 'run-tests.mjs'), runner);
    // Nothing of this is what the agent did: the stage starts here.
    await rm(join(root, '.dummy-proof/proofs/raw/reference.json'), { force: true });
    const command = [process.execPath, 'run-tests.mjs'];
    const sheet = { tests: { command, report: 'report.xml' } };
    await appendFile(join(root, '.dummy-proof/project.yaml'), `tests: ${JSON.stringify(sheet.tests)}\n`);
    await mkdir(data(), { recursive: true });
    await agreeIn(data(), root, [command]);
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('begins with "/dummy-proof:breakdown"');
    const act = async (step: object) => {
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    await expect(screen(window)).toContainText('leads this stage');

    // Where the tests go, and what the agent would have had to guess: one round.
    const why = said('It is what a clinic uses', "C'est ce qu'un cabinet utilise");
    const where = {
      text: said('Where do the acceptance tests go?', "Où vont les tests d'acceptation ?"),
      options: ['tests/acceptance/{batch}/', 'spec/{batch}/'],
      recommended: 'tests/acceptance/{batch}/',
      why,
      field: 'acceptance',
    };
    const long = {
      text: said('How long is a slot?', 'Combien dure un créneau ?'),
      options: ['30 min', '15 min'],
      recommended: '30 min',
      why,
    };
    await act({ call: 'ask', input: { questions: [where, long] } });
    const banner = window.locator('.banner');
    await banner.getByRole('button', { name: said('Answer', 'Répondre') }).click();
    const questions = window.locator('dp-questions-page');
    for (const { options } of [where, long])
      await questions.getByRole('radio', { name: options[0] ?? '' }).check();
    await questions
      .getByRole('button', { name: said('Record the rulings', 'Enregistrer les arbitrages') })
      .click();
    await expect(questions).toBeHidden();

    // The records, from the form of the pack, and one test for each batch.
    const form = await readFile(join(appFolder, `../pack-core/documents/record.${language}.md`), 'utf8');
    const titles = [
      said('The foundation', 'Le socle'),
      said('Slot model', 'Le modèle des créneaux'),
      said('Booking an appointment', 'Prendre rendez-vous'),
      said('Email reminders', 'Les rappels par courriel'),
      said('Practitioner dashboard', 'Le tableau de bord du praticien'),
    ];
    const ids = ['base', 'slots', 'booking', 'reminders', 'dashboard'];
    const batches = ids.map((id, i) => ({
      id,
      record: `docs/adr/000${i + 1}-${id}.md`,
      needs: i === 0 ? [] : [ids[i === 4 ? 2 : i - 1]],
      isFoundation: i === 0,
    }));
    const words = said(
      'A slot is thirty minutes (R-2).',
      'Un créneau dure trente minutes (R-2). Tests : R-1.',
    );
    for (const [i, { id, record }] of batches.entries()) {
      const text = form
        .replace(/^# .*/, `# ADR-000${i + 1} — ${titles[i]}`)
        .replace(/<!--[\s\S]*?-->/g, `${words} R-1.`)
        .replace(/^- \[ \].*$/m, `- [ ] ${titles[i]}\n- [ ] ${words}`);
      await mkdir(join(root, 'docs/adr'), { recursive: true });
      await writeFile(join(root, record), text);
      await mkdir(join(root, 'tests/acceptance', id), { recursive: true });
      await writeFile(join(root, `tests/acceptance/${id}/opens.js`), '');
    }
    await act({ call: 'breakdown_set', input: { batches } });
    const boxes = ['batches', 'records', 'acceptance-tests', 'no-open-question', 'rulings'];
    for (const box of boxes) await act({ call: 'prove', input: { box } });
    await expect(banner).toContainText(
      said('Waiting for you: 5 decision records to accept', 'Vous attend : 5 ADR à accepter'),
    );
    await banner.getByRole('button', { name: said('See the decision records', 'Voir les ADR') }).click();
    const board = window.locator('dp-records-page');
    await expect(board.getByRole('listitem')).toHaveCount(5);
    const box = (i: number) =>
      board.getByRole('checkbox', { name: said(`Tick ${titles[i]}`, `Cocher ${titles[i]}`) });

    // A range that skips a batch is refused, with the reason, all of it with the keyboard.
    await box(4).focus();
    await window.keyboard.press('Space');
    await expect(board).toContainText(
      said('Batch 5 needs 3 first: tick it too.', 'Le lot 5 a besoin de 3 avant lui : cochez-le aussi.'),
    );
    await box(4).uncheck();
    await box(0).check();
    await box(2).click({ modifiers: ['Shift'] });
    await expect(board).toContainText(
      said('Batches in this order: 1, 2, 3.', 'Lots dans cet ordre : 1, 2, 3.'),
    );
    await photograph(window, `records-${theme}.png`);
    await board.getByRole('button', { name: said('Accept the 3 ticked', 'Accepter les 3 cochées') }).click();
    const count = board.getByRole('status');
    await expect(count).toHaveText(said('3 accepted · 2 proposed', '3 acceptées · 2 proposées'));
    expect(await readFile(join(root, 'docs/adr/0002-slots.md'), 'utf8')).toMatch(
      language === 'fr' ? /^- \*\*Statut\*\* : Acceptée — 20/m : /^- \*\*Status\*\*: Accepted — 20/m,
    );
    await photograph(window, `records-some-${theme}.png`);

    // The others, one after the other, as they are read. The agent changes one meanwhile.
    await board.getByRole('button', { name: titles[3] ?? '' }).click();
    await expect(board.locator('dp-document')).toContainText(words);
    await photograph(window, `record-${theme}.png`);
    const accept = board.getByRole('button', {
      name: said('I have read it, and I accept it', "Je l'ai lue, et je l'accepte"),
    });
    await accept.click();
    await expect(board.locator('dp-document')).toContainText(titles[4] ?? '');
    expect((await gateOf(await openProject(root), { stage: 3 })).open).toBe(false);
    await accept.click();
    await expect(board).toBeHidden();
    await expect(banner).toBeHidden();
    await photograph(window, `breakdown-${theme}.png`);
    expect((await gateOf(await openProject(root), { stage: 3 })).open).toBe(true);

    // What is accepted is not for the agent to change.
    await window.getByRole('tab', { name: 'Session' }).click();
    const changed = { file_path: join(root, 'docs/adr/0002-slots.md'), content: 'Something else' };
    await act({ use: 'Write', input: changed });
    await expect(screen(window)).toContainText('does not change any more');
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    // The app runs the proofs by itself once the agent does nothing, and the person signs after that.
    const next = window.getByRole('button', {
      name: said('Sign and move to stage 4', "Signer et passer à l'étape 4"),
    });
    await expect(next).toBeDisabled();
    await expect(next).toHaveAccessibleDescription(
      new RegExp(said('as soon as the agent has ended its turn', "dès que l'agent aura fini son tour")),
    );
    await window.getByRole('tab', { name: 'Session' }).click();
    await act({ event: 'Stop' });
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await next.click();
    await expect.poll(async () => (await readState(await openProject(root))).stage).toBe(4);
    await quit(app);
  });
}

/** A tool that publishes its versions as tags. Git finds it on this computer, at the address that it would have elsewhere. */
async function published(version: string) {
  const folder = test.info().outputPath('upstream');
  const address = 'https://example.org/some/tool';
  await mkdir(folder);
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.org', ...args], { cwd: folder });
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'One');
  const publish = (one: string) => git('tag', one);
  publish(version);
  const env = {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.${folder}.insteadOf`,
    GIT_CONFIG_VALUE_0: address,
  };
  return { address, env, publish };
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the code of a batch waits for its red tests, then it is reviewed: ${theme}`, async () => {
    // A whole batch, from its red tests to its review.
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    await cutting(root);
    await writeFile(join(root, '.gitignore'), 'report.xml\n');
    execFileSync('git', ['init', '-q'], { cwd: root });
    // The test of the batch is green once its code is there.
    const runner =
      "import{existsSync,writeFileSync}from'node:fs';const isThere=existsSync('src/booking.js');" +
      `writeFileSync('report.xml','<testsuite><testcase name="a" classname="tests/acceptance/booking/opens.js">'` +
      "+(isThere?'':'<failure/>')+'</testcase></testsuite>');process.exitCode=isThere?0:1";
    await writeFile(join(root, 'run-tests.mjs'), runner);
    const command = [process.execPath, 'run-tests.mjs'];
    const tests = {
      command,
      report: 'report.xml',
      acceptance: 'tests/acceptance/{batch}/',
      files: ['tests'],
    };
    const sheet = join(root, '.dummy-proof/project.yaml');
    // The way of working changes who reviews, and none of the boxes.
    const isInSeries = theme === 'light';
    const work = isInSeries ? 'in-series' : 'sub-agents';
    await appendFile(
      sheet,
      `tests: ${JSON.stringify(tests)}\nwrites: { code: [src, tests] }\nwork: ${work}\n`,
    );
    await mkdir(join(root, 'docs/adr'), { recursive: true });
    await writeFile(join(root, 'docs/adr/0001-booking.md'), '# ADR-0001 — Booking an appointment\n');
    await mkdir(join(root, 'tests/acceptance/booking'), { recursive: true });
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'tests/acceptance/booking/opens.js'), '');
    const made = await openProject(root);
    await setBreakdown(made, [
      { id: 'booking', record: 'docs/adr/0001-booking.md', needs: [], isFoundation: true },
    ]);
    const state = join(root, '.dummy-proof/state.json');
    await writeFile(state, (await readFile(state, 'utf8')).replace('"stage": 3', '"stage": 4'));
    await startBatch(made, 'booking', (await readPack(join(appFolder, '../pack-core'))).batch);
    await rm(join(root, '.dummy-proof/proofs/raw/reference.json'), { force: true });
    await mkdir(data(), { recursive: true });
    await agreeIn(data(), root, [command]);
    const upstream = await published('1.0');
    const app = await launch(data(), { settings: { theme, language }, env: upstream.env });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('ready');
    const act = async (step: object) => {
      await window.getByRole('tab', { name: 'Session' }).click();
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    const write = (path: string, content: string) =>
      act({ use: 'Write', input: { file_path: join(root, path), content } });
    await write('src/booking.js', 'export {};');
    await expect(screen(window)).toContainText('were not seen red yet');
    await write('tests/booking.js', 'export {};');
    await expect.poll(() => existsSync(join(root, 'tests/booking.js'))).toBe(true);
    expect(existsSync(join(root, 'src/booking.js'))).toBe(false);

    const line = (label: string) => window.locator('.gate-boxes > li', { hasText: label });
    const seen = async () => window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await act({ call: 'prove', input: { box: 'acceptance-red' } });
    await seen();
    const red = line(said('were seen red', 'ont été vus rouges'));
    await expect(red).toContainText(said('tests: 1, red at ', 'tests : 1, rouges à '));
    await photograph(window, `batch-red-${theme}.png`);

    // Now it is written, and what it has to pass is not for the agent to change.
    await write('src/booking.js', 'export {};');
    await expect.poll(() => existsSync(join(root, 'src/booking.js'))).toBe(true);
    await write('tests/acceptance/booking/opens.js', 'Easier');
    await expect(screen(window)).toContainText('was accepted with its decision record');
    await act({ call: 'prove', input: { box: 'acceptance-tests' } });
    await seen();
    const green = line(
      said('acceptance tests of the batch are green', "tests d'acceptation du lot sont verts"),
    );
    await expect(green).toContainText(new RegExp(said('red at .*, green at ', 'rouges à .*, verts à ')));
    await photograph(window, `batch-green-${theme}.png`);

    // The review: what it finds keeps the box empty, and the person reads it under the box.
    await expect(window.locator('.gate-way')).toContainText(
      isInSeries
        ? said('Review: in the same session', 'Relecture : dans la même session')
        : said('Review: by another agent', 'Relecture : par un autre agent'),
    );
    if (isInSeries) {
      await act({ use: 'Agent', input: { subagent_type: 'dummy-proof:quality', prompt: 'Review' } });
      await expect(screen(window)).toContainText('This project works in series');
    }
    await act({ call: 'screens_set', input: { screens: [] } });
    // What it works around, for now: it is in the register, and it says that this is all it leaves.
    const stands = {
      what: said('Calendar pinned to an old version', 'Agenda figé sur une vieille version'),
      files: ['src/booking.js'],
      why: said('The new one loses the time zone', 'La nouvelle perd le fuseau horaire'),
      remove: said('Take the new one', 'Prendre la nouvelle'),
      check: said('A version keeps the time zone', 'Une version garde le fuseau horaire'),
      lookup: { by: 'version', what: upstream.address, until: '2.0' },
    };
    await act({ call: 'workaround_add', input: stands });
    await act({ use: 'Write', input: { file_path: join(root, 'docs/workarounds.md'), content: 'Mine' } });
    await expect(screen(window)).toContainText('"workaround_add"');
    await act({ call: 'workarounds_set', input: { workarounds: ['W-1'] } });
    await act({ call: 'prove', input: { box: 'workarounds' } });
    await seen();
    await expect(line(said('No workaround is out', "Aucun contournement n'est hors"))).toContainText(
      said('1 workaround, in the register', '1 contournement, au registre'),
    );
    // What it waits for is looked up by the app, with a program that the person reads and agrees to first.
    const register = window.getByRole('tab', { name: said('Workarounds', 'Contournements') });
    await register.click();
    const card = window.locator('.workarounds-list > li');
    const all = window.locator('dp-workarounds-page');
    await expect(card).toContainText(stands.check);
    await expect(card).toContainText(said('check failed', 'contrôle en échec'));
    await expect(card).toContainText(said('you have not agreed', "vous n'avez pas encore accepté"));
    await photograph(window, `workarounds-failed-${theme}.png`);
    await window.getByRole('tab', { name: 'Session' }).click();
    const toAgree = window.locator('dp-waiting-card');
    await expect(toAgree).toContainText(`git ls-remote --tags --refs ${upstream.address}`);
    await toAgree.getByRole('button', { name: said('Agree to these', 'Accepter ces') }).click();
    await expect(toAgree).toBeHidden();
    await register.click();
    await expect(card).toContainText(/: 1\.0/);
    await expect(all).toContainText(said('1 in place', '1 en place'));
    await card.getByRole('button', { name: said('View', 'Voir') }).click();
    await expect(card).toContainText(stands.remove);
    await photograph(window, `workarounds-${theme}.png`);
    await card.getByRole('button', { name: said('Have it checked', 'Faire vérifier') }).click();
    await expect(card).toContainText(said('to check', 'à vérifier'));
    await expect(card).toContainText(said('Looked at', "C'est vu"));
    await window.getByRole('tab', { name: 'Session' }).click();
    await expect(screen(window)).toContainText(
      said('Look whether the check of', 'Regarde si le contrôle du'),
    );
    // The version is out: the agent is asked for a batch that removes it, and nothing goes by itself.
    await register.click();
    await card.getByRole('button', { name: said('Looked at', "C'est vu") }).click();
    upstream.publish('2.1');
    await all.getByRole('button', { name: said('Run the check again', 'Relancer le contrôle') }).click();
    await expect(card).toContainText(said('ready to remove', 'prêt à retirer'));
    await expect(card).toContainText(/: 2\.1/);
    await photograph(window, `workarounds-ready-${theme}.png`);
    await act({ event: 'UserPromptSubmit' });
    await act({ event: 'Interrupt' });
    await register.click();
    await card.getByRole('button', { name: said('Have it removed', 'Le faire retirer') }).click();
    await expect(card).toContainText(said('Looked at', "C'est vu"));
    await window.getByRole('tab', { name: 'Session' }).click();
    await expect(screen(window)).toContainText(
      said('has nothing to wait for any more', "n'attend plus rien"),
    );

    // The one of the batch before says nothing of this one.
    await act({ call: 'review_start' });
    await expect(screen(window)).toContainText('The review reads docs/handoff.md');
    await write('docs/handoff.md', '# Handoff\n\nThe batch `booking`: the calendar loses the time zone.\n');
    await expect.poll(() => existsSync(join(root, 'docs/handoff.md'))).toBe(true);
    await act({ call: 'prove', input: { box: 'handoff' } });
    await seen();
    await expect(line(said('The handoff was written again', 'La passation a été réécrite'))).toContainText(
      'docs/handoff.md',
    );
    await act({ call: 'review_start' });
    const rule = { from: 'quality', words: 'each file of code the batch changed has a test' };
    const expected = said('A test that opens a booking', 'Un essai qui ouvre un rendez-vous');
    await act({
      call: 'finding_open',
      input: { rule, proof: { file: 'src/booking.js', line: 1 }, expected },
    });
    await act({ call: 'review_end' });
    await act({ call: 'prove', input: { box: 'quality' } });
    await seen();
    const review = line(said('The quality review', 'La relecture qualité'));
    await expect(review).toContainText(said('one finding is open: F-1', 'un manquement est ouvert : F-1'));
    await review.getByRole('button').first().click();
    const found = review.locator('.sheet-findings');
    for (const words of [said('F-1 · open', 'F-1 · ouvert'), 'src/booking.js:1', expected])
      await expect(found).toContainText(words);
    await photograph(window, `batch-review-${theme}.png`);

    // They decide of it, and see which answer lets it go.
    const [again, leave] = [said('Write this test', 'Écrire cet essai'), said('It is fine', 'Cela me va')];
    await act({
      call: 'finding_ask',
      input: {
        findings: ['F-1'],
        text: said('Does this file need its own test?', 'Ce fichier a-t-il besoin de son essai ?'),
        options: [again, leave],
        recommended: again,
        why: said('The rule says so', 'La règle le dit'),
        language: said('en', 'fr'),
        leave,
      },
    });
    await window
      .locator('.banner')
      .getByRole('button', { name: said('Answer', 'Répondre') })
      .click();
    const page = window.locator('dp-questions-page');
    const letting = page.locator('.choice', { hasText: leave });
    await expect(letting).toContainText(
      said('Lets go, without a correction: F-1', 'Laisse passer, sans correction : F-1'),
    );
    await photograph(window, `batch-review-asked-${theme}.png`);
    await page.getByRole('radio', { name: leave }).check();
    await page
      .getByRole('button', { name: said('Record the rulings', 'Enregistrer les arbitrages') })
      .click();
    await seen();
    await review.getByRole('button').first().click();
    await expect(found).toContainText(said(`You: ${leave}`, `Vous : ${leave}`));
    await expect(found).toContainText(said('F-1 · closed', 'F-1 · fermé'));
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`batches follow each other, wait for an answer, and can be returned to: ${theme}`, async () => {
    // Three whole batches, each one from its red tests to its commit.
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    const titles = said(
      'The first page,The slots,Booking an appointment',
      'La première page,Les créneaux,Prendre rendez-vous',
    );
    const { git, made, command } = await developing(root, titles);

    // What the agent does by itself, each time it is told to lead a batch.
    const prove = (box: string) => ({ call: 'prove', input: { box } });
    const write = (path: string, content: string) => ({
      use: 'Write',
      input: { file_path: join(root, path), content },
    });
    const commit = (message: string) => ({
      use: 'Bash',
      input: { command: `git add -A && git commit -qm "${message}"` },
    });
    const written = (id: string) => [
      prove('acceptance-red'),
      write(`src/${id}.js`, `export const ${id} = 1;\n`),
      commit('too soon'),
      prove('acceptance-tests'),
      { call: 'screens_set', input: { screens: [] } },
      { call: 'workarounds_set', input: { workarounds: [] } },
      write('docs/handoff.md', `# Handoff\n\nThe batch ${id} is written.\n`),
      { call: 'review_start' },
      { call: 'review_end' },
      ...['quality', 'screens', 'full-suite', 'workarounds', 'handoff', 'secrets'].map(prove),
      commit(`feat: the batch ${id}`),
      prove('commit'),
      { stop: true },
    ];
    const begins = { event: 'UserPromptSubmit' };
    const question = {
      ...closed,
      text: said('Slots of an hour?', "Des créneaux d'une heure ?"),
      options: [said('Yes', 'Oui'), said('No', 'Non')],
      recommended: said('Yes', 'Oui'),
    };
    const own = test.info().outputPath('own.json');
    await writeFile(
      own,
      JSON.stringify({
        start: [{ event: 'SessionStart', with: { source: 'startup' } }],
        '/dummy-proof:batch': [
          [begins, ...written('base')],
          [begins, { call: 'ask', input: { questions: [question] } }, { stop: true }],
          [begins, ...written('booking')],
          [begins, prove('batches'), prove('full-suite'), { stop: true }],
        ],
        [said('My answers:', 'Mes réponses :')]: [begins, ...written('slots')],
      }),
    );
    await mkdir(data(), { recursive: true });
    await agreeIn(data(), root, [command]);
    const app = await launch(data(), {
      settings: { theme, language },
      env: { DUMMY_PROOF_FAKE_AGENT_OWN: own },
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await isBegun(window);
    const statuses = async () => (await readState(made)).batches.map(({ status }) => status).join(' ');
    const picture = (name: string) => photograph(window, `course-${name}-${theme}.png`);

    // Nothing is at work, and the agent has nothing to begin with: the person starts the batches.
    const banner = window.locator('.banner');
    await expect(banner).toContainText(said('the next batch to start', 'le lot suivant à lancer'));
    const choose = said('Choose the batches', 'Choisir les lots');
    await banner.getByRole('button', { name: choose }).click();
    const board = window.locator('dp-records-page');
    const tick = (title: string) => board.getByRole('checkbox', { name: new RegExp(title) }).click();
    const [first = '', second = '', third = ''] = titles.split(',');
    await tick(third);
    await expect(board).toContainText(said('Batch 3 needs 2 first', 'Le lot 3 a besoin de 2 avant lui'));
    await tick(first);
    await tick(second);
    await picture('board');
    await board.getByRole('button', { name: said('Run batches 1 to 3', 'Lancer les lots 1 à 3') }).click();

    // The first one goes to its commit by itself, then the second one starts, and asks.
    await expect(window.locator('.banner')).toContainText(question.text, { timeout: 45_000 * patience });
    await expect(screen(window)).toContainText('/dummy-proof:batch');
    expect(await statuses()).toBe('done in-progress todo');
    expect(git('log', '--format=%s').trim().split('\n')).toEqual(['feat: the batch base', 'The breakdown']);
    const journal = (await readFile(join(root, '.dummy-proof/journal.jsonl'), 'utf8')).trim().split('\n');
    const proven = journal
      .map((line) => JSON.parse(line))
      .flatMap(({ event, place, box }) => (event === 'ticked' && place.batch === 'base' ? [box] : []));
    const { batch: boxes } = await readPack(join(appFolder, '../pack-core'));
    expect(proven.at(-1)).toBe('commit');
    // With the gate in option that nobody turned off.
    expect(new Set(proven)).toEqual(new Set([...boxes.map(({ id }) => id), 'secrets']));
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await expect(window.locator('.gate-boxes > li').first()).toBeVisible();
    await picture('batch');
    await window.getByRole('tab', { name: 'Session' }).click();
    await banner.getByRole('button', { name: said('Yes', 'Oui') }).click();

    // The rest follows by itself, up to the boxes of the stage.
    await expect.poll(statuses, { timeout: 60_000 * patience }).toBe('done done done');
    await expect
      .poll(async () => (await readState(made)).status, { timeout: 30_000 * patience })
      .toBe('gate-ready');
    expect(git('log', '--format=%s').trim().split('\n').slice(0, 3)).toEqual(
      ['booking', 'slots', 'base'].map((id) => `feat: the batch ${id}`),
    );
    expect(git('tag', '--list').trim().split('\n')).toEqual(
      ['base', 'booking', 'slots'].map((id) => `dummy-proof/batch-${id}`),
    );
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await expect(
      window.getByRole('button', { name: said('Sign and move to stage 5', "Signer et passer à l'étape 5") }),
    ).toBeEnabled();

    // They look at it, and go back to the first one.
    await window.locator('.gate-boxes > li').first().getByRole('button').first().click();
    await window.getByRole('button', { name: said('See the decision records', 'Voir les ADR') }).click();
    await board.getByRole('button', { name: new RegExp(first) }).click();
    await board.getByRole('button', { name: said('Return to this batch', 'Revenir à ce lot') }).click();
    await expect(board).toContainText(said('To be done again: 2, 3.', 'À refaire : 2, 3.'));
    await picture('return');
    // The gate is ready before the agent has ended its turn, and the project does not go back under its hands.
    await expect
      .poll(async () => doingOf(await turnOf(made)), { timeout: 30_000 * patience })
      .toBe('reading');
    await board.getByRole('button', { name: said('Return to batch 1', 'Revenir au lot 1') }).click();
    await expect.poll(statuses).toBe('done todo todo');
    expect(existsSync(join(root, 'src/base.js'))).toBe(true);
    expect(existsSync(join(root, 'src/slots.js'))).toBe(false);
    expect(git('log', '--format=%s').trim().split('\n')).toEqual([
      'Return to batch base',
      ...['booking', 'slots', 'base'].map((id) => `feat: the batch ${id}`),
      'The breakdown',
    ]);
    await expect(screen(window)).toContainText(said('I returned the project', "J'ai ramené le projet"));
    await picture('returned');
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the person steps away, and another batch takes the place of the one that waits for them: ${theme}`, async () => {
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    // In English, they leave first, and are told on their phone. In French, a question waits already, and nothing leaves.
    const isTold = language === 'en';
    const root = test.info().outputPath('clinic');
    const titles = said(
      'The first page,The slots,Booking an appointment',
      'La première page,Les créneaux,Prendre rendez-vous',
    );
    const { git, made, command } = await developing(root, titles, { needs: { booking: ['base'] } });
    await startBatch(made, 'base', [
      { id: 'code', label: 'The code', expects: { type: 'file', path: 'run-tests.mjs' } },
    ]);
    await writeFile(join(root, 'src/base.js'), '');
    await prove(made, { batch: 'base' }, 'code');
    await finishBatch(made);
    git('add', '-A');
    git('commit', '-qm', 'feat: the batch base');

    // A pack of the person brings the channel: a program that writes down what it is given.
    const [pack, sent] = [join(data(), 'packs/phones'), test.info().outputPath('sent.txt')];
    await mkdir(pack, { recursive: true });
    await writeFile(
      join(pack, 'pack.yaml'),
      'format: 1\nname: phones\nversion: "1"\nlanguages: [en, fr]\ndescription: { en: My phone, fr: Mon téléphone }\n',
    );
    const notify = join(pack, 'notify.cjs');
    await writeFile(
      notify,
      `require('node:fs').appendFileSync(${JSON.stringify(sent)}, process.argv.slice(2).join('|') + '\\n')`,
    );
    const label = { en: 'Phone notification', fr: 'Notification sur le téléphone' };
    const channels = { phone: { label, command: ['node', notify, '{project}', '{text}'] } };
    await writeFile(join(pack, 'channels.yaml'), JSON.stringify({ channels }));
    if (isTold) await appendFile(join(root, '.dummy-proof/project.yaml'), 'packs: [phones]\n');

    const call = (name: string, input: object = {}) => ({ call: name, input });
    const proofOf = (box: string) => call('prove', { box });
    const write = (path: string, content: string) => ({
      use: 'Write',
      input: { file_path: join(root, path), content },
    });
    const question = {
      ...closed,
      text: said('Slots of an hour?', "Des créneaux d'une heure ?"),
      options: [said('Yes', 'Oui'), said('No', 'Non')],
      recommended: said('Yes', 'Oui'),
    };
    const begins = { event: 'UserPromptSubmit' };
    const asks = [
      begins,
      proofOf('acceptance-red'),
      write('src/half.js', ''),
      call('ask', { questions: [question] }),
    ];
    const booking = [
      call('batch_aside'),
      call('state'),
      proofOf('acceptance-red'),
      write('src/booking.js', 'export const booking = 1;\n'),
      write('docs/handoff.md', '# Handoff\n\nThe batch booking is written.\n'),
      { event: 'Interrupt' },
    ];
    const own = test.info().outputPath('own.json');
    await writeFile(
      own,
      JSON.stringify({
        start: [{ event: 'SessionStart', with: { source: 'startup' } }],
        '/dummy-proof:batch': isTold ? [...asks, ...booking] : [...asks, { stop: true }],
        "Je m'absente un moment": [begins, ...booking],
      }),
    );
    await agreeIn(data(), root, [command]);
    const app = await launch(data(), {
      settings: { theme, language },
      env: { DUMMY_PROOF_FAKE_AGENT_OWN: own },
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await isBegun(window);
    const picture = (name: string) => photograph(window, `away-${name}-${theme}.png`);
    const page = window.locator('dp-away-page');
    const banner = window.locator('.banner');
    const steps = said('Step away', "M'absenter");
    const leave = async () => {
      await window.getByRole('button', { name: steps }).click();
      await expect(page).toContainText(said('On your phone', 'Sur votre téléphone'));
      if (isTold) {
        await page.getByRole('radio', { name: 'Phone notification' }).check();
        await expect(page.locator('code')).toContainText('notify.cjs');
        await expect(page).toContainText('This leaves your computer');
      } else await expect(page).toContainText('aucune notification ne partira');
      await picture('leaves');
      await page.getByRole('button', { name: steps }).click();
      await expect(banner.first()).toContainText(said('You are away since', 'Absence depuis'));
    };
    const run = async () => {
      await banner.getByRole('button', { name: said('Choose the batches', 'Choisir les lots') }).click();
      const board = window.locator('dp-records-page');
      for (const title of titles.split(',').slice(1))
        await board.getByRole('checkbox', { name: new RegExp(title) }).click();
      await board.getByRole('button', { name: said('Run batches 2', 'Lancer les lots 2') }).click();
    };

    if (isTold) await leave();
    await run();
    if (!isTold) {
      await expect(banner).toContainText(question.text);
      // It has stopped for the answer: before that, its own end of turn would tell it that they are away.
      await expect.poll(() => readFile(`${own}.log`, 'utf8')).toContain('→ stopped');
      await leave();
    }
    const statuses = async () => (await readState(made)).batches.map(({ status }) => status).join(' ');
    await expect.poll(statuses, { timeout: 30_000 * patience }).toBe('done todo in-progress');
    // What was half done is out of the way, and in no commit.
    await expect
      .poll(() => existsSync(join(root, 'src/booking.js')), { timeout: 30_000 * patience })
      .toBe(true);
    expect(existsSync(join(root, 'src/half.js'))).toBe(false);
    expect(git('stash', 'list')).toContain('dummy-proof: slots');
    if (isTold) {
      await expect.poll(() => existsSync(sent), { timeout: 15_000 * patience }).toBe(true);
      expect(await readFile(sent, 'utf8')).toBe(
        'clinic|The agent is waiting for an answer: 1 question in the queue.\n',
      );
    } else expect(existsSync(sent)).toBe(false);
    await picture('away');

    // They are back: what went on without them, and the question first.
    await banner.getByRole('button', { name: said('I am back', 'Je suis de retour') }).click();
    const questions = window.locator('dp-questions-page');
    await expect(questions).toContainText(question.text);
    await picture('questions');
    await questions
      .getByRole('button', { name: said('Back to the session', 'Revenir à la session') })
      .click();
    const summary = window.locator('.meanwhile');
    await expect(summary).toContainText(said('While you were away', 'Pendant votre absence'));
    await expect(summary).toContainText(said('Boxes proven: 2.', 'Cases prouvées : 1.'));
    await expect(summary).toContainText(
      said('Waiting for your answer: 1.', 'En attente de votre réponse : 1.'),
    );
    await expect(window.locator('dp-where-panel')).toContainText(question.text);
    await expect(window.getByRole('button', { name: steps })).toBeVisible();
    await picture('back');
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`a change of decision is read, accepted, and has its batch done again, and another one is refused: ${theme}`, async () => {
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    const titles = said(
      'The first page,The slots,Booking an appointment',
      'La première page,Les créneaux,Prendre rendez-vous',
    );
    const specs = '# Clinic\n\n## The day\n\nA day is a date.\n\n## Booking\n\nOne person, one slot.\n';
    const { git, made, command } = await developing(root, titles, { specs });
    for (const id of ['base', 'slots']) {
      await writeFile(join(root, `src/${id}.js`), '');
      const box = {
        id: 'code',
        label: 'The code',
        expects: { type: 'file' as const, path: 'run-tests.mjs' },
      };
      await startBatch(made, id, [box]);
      await prove(made, { batch: id }, 'code');
      await finishBatch(made);
    }
    git('add', '-A');
    git('commit', '-qm', 'Two batches');

    const path = 'docs/adr/0004-time-zones.md';
    const title = said('A day has a time zone', 'Une journée a un fuseau horaire');
    const [status, ...names] = said(
      'Status**: Proposed,Supersedes,Reopens,Adds,Drops,Specs',
      'Statut** : Proposée,Remplace,Rouvre,Ajoute,Retire,Specs',
    ).split(',');
    const does = ['ADR-0002', '`slots`', said('nothing', 'rien'), said('nothing', 'rien'), '`The day`'];
    const lines = names.map((name, i) => `- **${name}** : ${does[i]}\n`).join('');
    const body = said(
      'A clinic can open another one, elsewhere.',
      'Un cabinet peut en ouvrir un autre, ailleurs.',
    );
    const record = `# ADR-0004 — ${title}\n\n- **${status}\n${lines}\n## ${said('Context', 'Contexte')}\n\n${body}\n`;
    const other = 'docs/adr/0005-rooms.md';
    const write = (file: string, content: string) => ({
      use: 'Write',
      input: { file_path: join(root, file), content },
    });
    const begins = { event: 'UserPromptSubmit' };
    const own = test.info().outputPath('own.json');
    const accepted = said('I accept the change of decision', "J'accepte le changement de décision");
    await writeFile(
      own,
      JSON.stringify({
        start: [{ event: 'SessionStart', with: { source: 'startup' } }],
        zones: [begins, write(path, record), { call: 'state' }, { stop: true }],
        rooms: [
          begins,
          write(other, record.replaceAll('0004', '0005').replace('ADR-0002', said('nothing', 'rien'))),
          { stop: true },
        ],
        [accepted]: [
          begins,
          // Another section is not named by the change.
          write('docs/specs.md', specs.replace('One person', 'Two people')),
          write('docs/specs.md', specs.replace('a date.', 'a date, in the time zone of the clinic.')),
          write('tests/acceptance/slots/zone.js', ''),
          { use: 'Bash', input: { command: 'git add -A && git commit -qm "docs: a day has a time zone"' } },
          { stop: true },
        ],
      }),
    );
    await mkdir(data(), { recursive: true });
    await agreeIn(data(), root, [command]);
    const app = await launch(data(), {
      settings: { theme, language },
      env: { DUMMY_PROOF_FAKE_AGENT_OWN: own },
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await isBegun(window);
    const picture = (name: string) => photograph(window, `change-${name}-${theme}.png`);
    const statuses = async () => (await readState(made)).batches.map(({ status }) => status).join(' ');

    // The person wants something else, and the agent writes it down: nothing has moved.
    await keys(window).focus();
    await tell(window, 'zones');
    const banner = window.locator('.banner');
    await expect(banner).toContainText(
      said('a change of decision to read', 'un changement de décision à lire'),
    );
    expect(await statuses()).toBe('done done todo');
    await banner.getByRole('button', { name: said('See the decision records', 'Voir les ADR') }).click();
    const board = window.locator('dp-records-page');
    await board.getByRole('button', { name: new RegExp(title) }).click();
    await expect(board.locator('.change-does li')).toHaveText([
      said('Replaces ADR 0002.', "Remplace l'ADR 0002."),
      said(
        'To do again, with every box of the gate: batch 2 (slots).',
        'À refaire, avec chaque case de la porte : lot 2 (slots).',
      ),
      said(
        'Sections of the specs to write again, and that you sign again: The day.',
        'Parties des specs à récrire, et que vous signez à nouveau : The day.',
      ),
    ]);
    await picture('read');
    // Accepted before the agent has ended its turn, what it prints next would hide what the app tells it.
    await expect
      .poll(async () => doingOf(await turnOf(made)), { timeout: 30_000 * patience })
      .toBe('reading');
    await board.getByRole('button', { name: said('I have read it', "Je l'ai lue") }).click();

    // The agent is told, and writes what follows from it: the specs where the change says, and nowhere else.
    await expect.poll(statuses).toBe('done reopened todo');
    // It makes this commit for these words, and for no others: on its screen, they are soon out of sight.
    await expect.poll(() => git('log', '-1', '--format=%s').trim()).toBe('docs: a day has a time zone');
    const now = await readFile(join(root, 'docs/specs.md'), 'utf8');
    expect(now).toBe(specs.replace('a date.', 'a date, in the time zone of the clinic.'));
    expect(await readFile(join(root, 'docs/adr/0002-slots.md'), 'utf8')).toContain('Superseded by ADR-0004');

    // The one before leads to the new one, and its batch is to be done again.
    const openBoard = () =>
      banner.getByRole('button', { name: said('Choose the batches', 'Choisir les lots') }).click();
    await openBoard();
    const rows = board.locator('.records-list li');
    await expect(rows.nth(1)).toContainText(said('replaced by ADR 0004', "remplacée par l'ADR 0004"));
    await expect(rows.nth(3)).toContainText(said('to do again', 'à refaire'));
    await rows.nth(3).getByRole('checkbox').click();
    await expect(board.getByRole('button', { name: said('Run batch 2', 'Lancer le lot 2') })).toBeEnabled();
    await picture('board');

    // Another one, that they do not want: it stays on the board with why, and nothing else moves.
    await board.getByRole('button', { name: said('Back', 'Retour') }).click();
    await keys(window).focus();
    await tell(window, 'rooms');
    await expect(banner).toContainText(
      said('a change of decision to read', 'un changement de décision à lire'),
    );
    await banner.getByRole('button', { name: said('See the decision records', 'Voir les ADR') }).click();
    await board.getByRole('button', { name: /0005/ }).click();
    await expect
      .poll(async () => doingOf(await turnOf(made)), { timeout: 30_000 * patience })
      .toBe('reading');
    const before = await statuses();
    await board.getByRole('button', { name: said('Refuse it', 'La refuser') }).click();
    const why = said('One clinic is enough for now', "Un seul cabinet suffit pour l'instant");
    await board
      .getByRole('textbox', { name: said('Why you refuse it', 'Pourquoi vous la refusez') })
      .fill(why);
    await picture('refusing');
    await board.getByRole('button', { name: said('Refuse this change', 'Refuser ce changement') }).click();
    await expect(screen(window)).toContainText(
      said('I refuse the change of decision', 'Je refuse le changement de décision'),
    );
    expect(await statuses()).toBe(before);
    expect(await readFile(join(root, other), 'utf8')).toMatch(
      new RegExp(said('Refused — \\S+: One', 'Refusée — \\S+ : Un')),
    );
    await expect(banner).not.toContainText(
      said('a change of decision to read', 'un changement de décision à lire'),
    );
    await openBoard();
    await expect(rows.nth(4)).toContainText(why);
    await expect(rows.nth(4)).toContainText(said('refused', 'refusée'));
    await picture('refused');
    await quit(app);
  });
}

/**
 * A product on this computer, with a page behind a form, and another machine that it asks for more. What its page could
 * reach of the app is what it posts.
 */
async function product() {
  let title = 'Welcome';
  // What axe-core finds for sure: a page that says neither its language nor its name, and white words on yellow in the dark.
  let root = '';
  const reached: string[] = [];
  const said: Record<string, unknown>[] = [];
  const listen = async (answer: RequestListener) => {
    const server = createServer(answer);
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return (server.address() as AddressInfo).port;
  };
  const other = await listen(({ url = '' }, response) => {
    reached.push(url);
    response.end('out');
  });
  // What a call between two browsers opens is not a request: only a connection says that it went out.
  const listener = createListener((socket) => {
    reached.push('a call');
    socket.destroy();
  });
  listeners.push(listener);
  await new Promise<void>((done) => listener.listen(0, '127.0.0.1', done));
  const call = (listener.address() as AddressInfo).port;
  const page = (body: string) => `<!doctype html>${root}<meta name="viewport" content="width=device-width">
    <style>body{margin:0;font:20px sans-serif;background:#fff;color:#111}main{height:1500px;padding:20px}
    @media(prefers-color-scheme:dark){body{background:#111;color:#fff}}nav{background:#ffc400;padding:20px}
    @media(max-width:500px){nav{background:#2f7de1}}</style><nav>Clinic</nav><main>${body}</main>`;
  const form = `<form method="post" action="/enter"><label>Email <input name="email"></label><label>Password <input type="password" name="password"></label><button>Sign in</button></form>`;
  const script = `<script>
    const call = new RTCPeerConnection({ iceTransportPolicy: 'relay', iceServers: [
      { urls: 'turn:127.0.0.1:${call}?transport=tcp', username: 'who', credential: 'what' }] });
    call.createDataChannel('out');
    call.createOffer().then((offer) => call.setLocalDescription(offer));
    const ask = (address) => fetch(address).then(() => 'reached', () => 'refused');
    (async () => fetch('/said', { method: 'POST', body: JSON.stringify({
      globals: ['dummyProof', 'require', 'process', 'electron'].filter((name) => name in window),
      app: await ask('dummy-proof://app/index.html'), file: await ask('file:///etc/hosts'),
      other: await ask('http://127.0.0.1:${other}/data'), width: innerWidth, dark: matchMedia('(prefers-color-scheme:dark)').matches,
    }) }))();</script>`;
  const port = await listen(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const body = Buffer.concat(parts).toString();
    if (request.url === '/said') said.push(JSON.parse(body));
    if (request.url === '/enter') {
      const given = new URLSearchParams(body);
      const cookie = `who=${given.get('email')}${given.get('password') === 'test-desk-1' ? ', at the desk' : ''}`;
      return void response.writeHead(303, { location: '/agenda', 'set-cookie': cookie }).end();
    }
    if (request.url === '/away') {
      return void response.writeHead(302, { location: `http://127.0.0.1:${other}/away` }).end();
    }
    const who = /who=([^;]+)/.exec(request.headers.cookie ?? '')?.[1];
    const isIn = request.url === '/agenda' && who;
    response.setHeader('content-type', 'text/html');
    response.end(page(isIn ? `<h1>The agenda of ${who}</h1>` : `<h1>${title}</h1>${form}${script}`));
  });
  const correct = () => {
    title = 'Welcome to the clinic';
    root = '<html lang="en"><title>Clinic</title><style>nav{color:#111}</style>';
  };
  return { address: `http://127.0.0.1:${port}`, other: `127.0.0.1:${other}`, correct, reached, said };
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the app takes the screens of a batch by itself, and the person says what is wrong: ${theme}`, async () => {
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    await cutting(root);
    const { address, correct, other, reached, said: told } = await product();
    execFileSync('git', ['init', '-q'], { cwd: root });
    await mkdir(join(root, 'docs/adr'), { recursive: true });
    await writeFile(join(root, 'docs/adr/0001-booking.md'), '# ADR-0001 — Booking an appointment\n');
    const made = await openProject(root);
    await fillIdentity(made, {
      localAddress: [address],
      themes: ['light', 'dark'],
      acceptance: 'tests/acceptance/{batch}/',
      work: 'in-series',
    });
    await setBreakdown(made, [
      { id: 'booking', record: 'docs/adr/0001-booking.md', needs: [], isFoundation: true },
    ]);
    const state = join(root, '.dummy-proof/state.json');
    await writeFile(state, (await readFile(state, 'utf8')).replace('"stage": 3', '"stage": 4'));
    const { batch } = await readPack(join(appFolder, '../pack-core'));
    const { gates } = await readPack(join(appFolder, '../pack-web-typescript'));
    const boxes = [
      ...batch.filter(({ id }) => ['quality', 'screens'].includes(id)),
      ...(gates.accessibility?.batch ?? []),
    ];
    // The one of this repository stands for what the project has installed.
    const tool = 'node_modules/axe-core/axe.min.js';
    await writeFile(join(root, '.gitignore'), 'node_modules/\n');
    await mkdir(join(root, 'node_modules/axe-core'), { recursive: true });
    await copyFile(join(appFolder, '../..', tool), join(root, tool));
    await startBatch(made, 'booking', boxes);
    const app = await launch(data(), {
      settings: { theme, language },
      // The computer itself is reached: what the app refuses is its own choice.
      network: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('ready');
    const act = async (step: object) => {
      await window.getByRole('tab', { name: 'Session' }).click();
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    const review = async () => {
      for (const call of ['review_start', 'review_end']) await act({ call });
      await act({ call: 'prove', input: { box: 'quality' } });
    };
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    const signIn = [{ fill: 'Email', with: 'demo@example.org' }, { press: 'Sign in' }];
    const [home, agenda] = [said('Home page', 'Accueil'), said('The agenda', 'Agenda')];
    const screens = [
      { name: home, address: `${address}/`, steps: [] },
      // With an account of the demonstration, or by its own steps.
      theme === 'dark'
        ? { name: agenda, address: `${address}/agenda`, steps: [], account: 'Desk' }
        : { name: agenda, address: `${address}/`, steps: signIn },
    ];
    const account = { role: 'Desk', login: 'demo@example.org', password: 'test-desk-1', demo: true };
    const form = { address: `${address}/`, login: 'Email', password: 'Password', press: 'Sign in' };
    await act({ call: 'demo_set', input: { addresses: [], accounts: [account], signIn: [form] } });
    await act({
      call: 'screens_set',
      input: { screens: [{ ...screens[0], address: 'https://example.com/' }] },
    });
    await expect(screen(window)).toContainText('and nowhere else');
    await act({ call: 'screens_set', input: { screens } });
    await review();

    // Nothing more from the agent: the app takes them.
    const banner = window.locator('.banner');
    await expect(banner).toContainText(
      said(
        'Waiting for you: your eyes on 8 screenshots of the batch booking',
        'Vous attend : 8 captures du lot booking à regarder',
      ),
      { timeout: 30_000 * patience },
    );
    const folder = join(root, '.dummy-proof/batches/booking/captures');
    const sizes = await Promise.all(
      (await readdir(folder)).map(async (name) => {
        const image = await readFile(join(folder, name));
        return [name, image.readUInt32BE(16), image.readUInt32BE(20) >= 1500];
      }),
    );
    expect(sizes).toHaveLength(8);
    for (const [name, width, isWhole] of sizes) {
      expect([name, width, isWhole]).toEqual([name, String(name).includes('phone') ? 390 : 1440, true]);
    }
    // The page had the two widths and the two themes, and nothing of the app nor of another machine.
    const seen = (width: number, dark: boolean) => ({ width, dark });
    for (const one of [seen(1440, false), seen(1440, true), seen(390, false), seen(390, true)]) {
      const nothing = { globals: [], app: 'refused', file: 'refused', other: 'refused' };
      expect(told).toContainEqual({ ...nothing, ...one });
    }
    expect(reached).toEqual([]);

    // What axe-core has found there, on both screens, waits in the list of the batch.
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    const audited = window.locator('.gate-boxes > li').nth(2);
    await expect(audited).toContainText(`${home}, ${agenda}`);
    await expect(audited).toContainText('html-has-lang');
    await audited.getByRole('button').first().click();
    await expect(audited.locator('.sheet-faults li')).toHaveCount(6);
    await photograph(window, `screens-faults-${theme}.png`);
    await window.getByRole('tab', { name: 'Session' }).click();

    await banner.getByRole('button', { name: said('See the screens', 'Voir les écrans') }).click();
    const page = window.locator('dp-screens-page');
    await expect(page).toContainText(other);
    const picture = page.locator('img').first();
    await expect.poll(() => picture.evaluate((one: HTMLImageElement) => one.naturalWidth)).toBe(1440);
    const next = page.getByRole('button', { name: said('See the next one', 'Voir la suivante') });
    const right = page.getByRole('button', { name: said('They are right', 'Ils sont bons') });
    await photograph(window, `screens-${theme}.png`);
    for (let i = 0; i < 3; i++) {
      await expect(right).toHaveCount(0);
      await next.click();
    }
    await expect(right).toBeVisible();
    await page.getByRole('textbox').fill(said('The title is too close', 'Le titre est trop près'));
    // A pin on the image of a phone, and its place in the words that go.
    await page
      .getByRole('button', { name: said('width of a phone', 'largeur de téléphone') })
      .click({ position: { x: 60, y: 90 } });
    await expect(page.locator('.pins input')).toBeFocused();
    await window.keyboard.type(said('Too small here', 'Trop petit ici'));
    await photograph(window, `screens-remark-${theme}.png`);
    await page.getByRole('button', { name: said('Send what is wrong', 'Envoyer ce qui ne va pas') }).click();
    // One message, that names the screen, and the agent goes on.
    const printed = async () => (await screen(window).textContent())?.replace(/\s+/g, ' ') ?? '';
    await expect.poll(printed).toContain(said('The title is too close', 'Le titre est trop près'));
    expect(await printed()).toContain(agenda);
    expect(await printed()).toMatch(
      theme === 'dark' ? /1 · Phone, \w+, at 9\d × 1\d\d: Too/ : /1 · Téléphone, \S+, à 9\d × 1\d\d : Trop/,
    );

    // Corrected and reviewed again, they are taken again. This time they are right.
    await expect(banner).toBeHidden();
    correct();
    await writeFile(join(root, 'booking.js'), 'export {};\n');
    await review();
    await expect(banner).toContainText('booking', { timeout: 30_000 * patience });
    await banner.getByRole('button', { name: said('See the screens', 'Voir les écrans') }).click();
    for (let i = 0; i < 3; i++) await next.click();
    await right.click();
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    const line = window.locator('.gate-boxes > li').nth(1);
    await expect(line).toContainText(said('2 screens, looked at and right', '2 écrans, regardés et bons'));
    await expect(audited).toContainText(
      said('no serious fault on the 2 screens', 'aucune faute grave sur les 2 écrans'),
    );
    await writeFile(join(root, 'booking.js'), 'export const more = 1;\n');
    const gate = async () => (await gateOf(made, { batch: 'booking' })).boxes.map(({ status }) => status);
    expect(await gate()).toEqual(['empty', 'empty', 'empty']);
    await quit(app);
  });
}

test('a new session is for what the person has in mind: it does not lead the stage by itself', async () => {
  const work = await realpath(await mkdtemp(join(tmpdir(), 'kickoff-')));
  left.push(work);
  const app = await launch(data());
  const window = await app.firstWindow();
  await app.evaluate(({ dialog }, folder) => {
    Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [folder] }) });
  }, work);
  await window.getByRole('textbox', { name: 'Your idea' }).fill('A booking tool for clinics');
  await window.getByRole('textbox', { name: 'Your idea' }).press('Enter');
  await expect(screen(window)).toContainText('begins with "/dummy-proof:kickoff"');
  await tell(window, 'bye');
  await window.getByRole('button', { name: 'New session' }).click();
  await expect(window.getByRole('button', { name: 'Stop' })).toBeVisible();
  await expect(screen(window)).toHaveText(/^ready\s*$/);
  const { args } = await whereabouts(window, 1);
  expect(args.slice(4)).toEqual(['--session-id', args[5]]);
  await quit(app);
});

for (const theme of ['dark', 'light'] as const) {
  test(`a project is started, and its identity sheet fills in with the answers: ${theme}`, async () => {
    // Out of this repository, which it would be a part of.
    const work = await realpath(await mkdtemp(join(tmpdir(), 'kickoff-')));
    left.push(work);
    const root = join(work, 'clinic');
    await mkdir(root);
    await mkdir(data(), { recursive: true });
    const known = [{ path: root, name: 'clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
    await writeFile(join(data(), 'projects.json'), JSON.stringify(known));
    const app = await launch(data(), { settings: { theme, language: 'en' } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await app.evaluate(({ dialog }, folder) => {
      Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [folder] }) });
    }, root);
    await window.getByRole('textbox', { name: 'Your idea' }).fill('A booking tool for clinics');
    await window.getByRole('textbox', { name: 'Your idea' }).press('Enter');
    // The agent begins by itself: the person has said what they want.
    await expect(screen(window)).toContainText('begins with "/dummy-proof:kickoff"');
    const act = (step: object) => tell(window, JSON.stringify(step));
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    await expect(screen(window)).toContainText('leads this stage');
    const panel = window.locator('dp-identity-panel');
    const row = (field: string) => panel.locator(`[data-field="${field}"]`);
    await expect(row('license')).toContainText('to answer');
    expect(existsSync(join(root, '.git'))).toBe(false);
    await panel.getByRole('button', { name: 'Make it a repository' }).click();
    await expect.poll(() => existsSync(join(root, '.git'))).toBe(true);

    const about = (field: string, text: string, options: string[]) => ({
      field,
      text,
      options,
      recommended: options[0],
      why: 'It is the usual one',
    });
    const questions = [
      about('purpose', 'What is it for?', ['sell', 'internal']),
      about('license', 'Who can use, change and sell this work?', ['all-rights-reserved', 'MIT']),
      about('documents', 'Do the documents of the project go in the repository?', ['repository', 'local']),
      about('interfaceLanguages', 'Which languages does the interface speak?', ['en, fr', 'en']),
    ];
    await keys(window).focus();
    await act({ call: 'ask', input: { questions } });
    await window.locator('.banner').getByRole('button', { name: 'Answer' }).click();
    const page = window.locator('dp-questions-page');
    await expect(page.getByRole('radio', { name: 'English, French' })).toBeVisible();
    await expect(page).toContainText('another computer that clones the repository does not have them.');
    await photograph(window, `kickoff-questions-${theme}.png`);
    // Each license is there, whichever the agent named, with what it allows.
    await expect(page).toContainText('Nobody can use it, copy it or change it without your permission.');
    await expect(page.getByRole('link', { name: 'MPL-2.0' })).toBeVisible();
    await expect(page).toContainText('begins with a frank look: who does it already');
    await page.getByRole('radio', { name: 'To sell it' }).check();
    await page.getByRole('radio', { name: 'All rights reserved' }).check();
    await page.getByRole('radio', { name: 'Out of the repository, on this computer' }).check();
    // In their own words: what looks like a key is shown on its question, and the others wait with it.
    await page.getByRole('radio', { name: 'Another answer' }).check();
    await page.getByRole('textbox', { name: 'Your answer' }).fill(`sk-proj-${'aB3dE5fG7hJ9'.repeat(4)}`);
    await page.getByRole('button', { name: 'Record the rulings' }).click();
    await expect(page.getByRole('alert')).toContainText('One answer cannot be taken');
    await expect(page.locator('.ask .failed')).toHaveText(/looks like a key or a password/);
    await expect(page.locator('.ask .failed')).toBeInViewport({ ratio: 1 });
    expect(await readFile(join(root, '.dummy-proof/rulings.jsonl'), 'utf8')).toBe('');
    await photograph(window, `kickoff-refused-${theme}.png`);
    await page.getByRole('textbox', { name: 'Your answer' }).fill('English and French');
    await expect(page.locator('.ask .failed')).toHaveCount(0);
    await page.getByRole('button', { name: 'Record the rulings' }).click();
    await expect(row('interfaceLanguages')).toContainText('English, French');
    await expect(row('license')).toContainText('All rights reserved');
    await expect(row('purpose')).toContainText('To sell it');
    await expect(row('documents')).toContainText('Out of the repository');
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    expect(git('status', '--porcelain')).toBe('');

    // One that is left, by the person themselves, then the usual for all the others.
    await row('url').click();
    await expect(panel.getByRole('textbox', { name: 'Local URL' })).toBeFocused();
    await window.keyboard.type('http://clinic.localhost');
    await window.keyboard.press('Enter');
    await expect(row('url')).toContainText('http://clinic.localhost');
    await expect(row('url')).toBeFocused();
    // However long the sheet is, the buttons of the session stay in the window.
    await expect(window.getByRole('button', { name: 'Stop' })).toBeInViewport({ ratio: 1 });
    await photograph(window, `kickoff-${theme}.png`);
    await panel.getByRole('button', { name: 'Take what is usual for the rest' }).click();
    await expect(panel).toContainText('Every field is filled.');
    const sheet = await readFile(join(root, '.dummy-proof/project.yaml'), 'utf8');
    expect(sheet).toContain('license: all-rights-reserved\n');
    expect(sheet).toContain('documents: local\n');

    // The files it starts with: the agent proposes, and nothing is written.
    const text = '# Clinic\n\nBookings, without a phone.\n';
    await writeFile(join(root, 'README.md'), '# Mine\n\nBookings, without a phone.\n');
    await keys(window).focus();
    await act({ call: 'kit_propose', input: { files: [{ path: 'README.md', text }] } });
    await expect(screen(window)).toContainText('proposed');
    await panel.getByRole('button', { name: 'Read the starter kit' }).click();
    const kit = window.locator('dp-kit-page');
    const tick = (path: string) => kit.getByRole('checkbox', { name: `Approve ${path}` });
    await expect(tick('.gitignore')).toBeChecked();
    await expect(tick('README.md')).not.toBeChecked();
    expect(existsSync(join(root, 'LICENSE'))).toBe(false);
    await kit.getByRole('button', { name: 'README.md' }).click();
    await expect(kit).toContainText('- # Mine');
    await expect(kit).toContainText('+ # Clinic');
    await expect(kit.getByRole('button', { name: 'Approve and commit' })).toBeDisabled();
    await kit.getByRole('textbox', { name: 'Who holds the rights' }).fill('The Clinic');
    await expect(kit.getByRole('button', { name: 'Approve and commit' })).toBeEnabled();
    await kit.getByRole('button', { name: 'README.md' }).click();
    await photograph(window, `kit-${theme}.png`);
    await tick('.editorconfig').uncheck();
    await kit.getByRole('textbox', { name: 'Message of the first commit' }).fill('first blood');
    git('config', 'user.name', 'Somebody');
    git('config', 'user.email', 'somebody@example.com');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'maintenance.auto', 'false');
    git('config', 'core.excludesFile', '/dev/null');
    await kit.getByRole('button', { name: 'Approve and commit' }).click();
    await expect(panel).toContainText('The starter kit is in the repository.');
    expect(git('log', '--format=%B')).toBe('first blood\n\n');
    const committed = git('ls-tree', '-r', '--name-only', 'HEAD').trim().split('\n');
    expect(committed).toEqual(['.gitignore', 'CLAUDE.md', 'LICENSE', 'docs/claude/core.md']);
    expect(existsSync(join(root, '.editorconfig'))).toBe(false);
    // From now on, git looks for keys before a commit that they make by hand, with the program of the app.
    await writeFile(join(root, 'note.md'), `One\nghp${'_'}${'a1B2'.repeat(9)}\n`);
    git('add', 'note.md');
    const byHand = spawnSync('git', ['commit', '-qm', 'By hand'], { cwd: root, encoding: 'utf8' });
    expect(byHand.stderr).toContain('- note.md:2: a token of a code host');
    expect(byHand.status).not.toBe(0);
    git('rm', '-q', '--cached', 'note.md');
    await rm(join(root, 'note.md'));
    expect(await readFile(join(root, 'README.md'), 'utf8')).toBe('# Mine\n\nBookings, without a phone.\n');
    expect(await readFile(join(root, 'LICENSE'), 'utf8')).toContain(`${new Date().getFullYear()} The Clinic`);
    // The four boxes of the kickoff have their proof: the stage waits for the person alone.
    await window.getByRole('tab', { name: 'Stages' }).click();
    await expect(window.locator('dp-stages-panel')).toContainText('4 of 4 boxes proven');
    await quit(app);

    // It is over: nothing is asked again.
    const again = await launch(data(), { settings: { theme, language: 'fr' } });
    const back = await again.firstWindow();
    await back.setViewportSize({ width: 1440, height: 900 });
    await project(back, 'clinic').click();
    await expect(screen(back)).toContainText('ready');
    await expect(back.locator('dp-identity-panel')).toContainText('Chaque champ est rempli.');
    await expect(screen(back)).not.toContainText('begins with');
    await photograph(back, `kickoff-${theme}-fr.png`);
    await back.getByRole('button', { name: 'Lire le kit de départ' }).click();
    await expect(back.locator('dp-kit-page')).toContainText('déjà là, tel quel');
    await photograph(back, `kit-${theme}-fr.png`);
    await quit(again);
  });

  test(`what the agent asks, where we are and the buttons are drawn in both languages: ${theme}`, async () => {
    const drawn = await kickoff('drawn');
    execFileSync('git', ['init', '-q'], { cwd: drawn.root });
    const app = await launch(data(), { settings: { theme, language: 'en' } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    const picture = async (name: string) => {
      const path = test.info().outputPath(`${name}-${theme}.png`);
      await window.screenshot({ path, scale: 'css' });
      // Nothing is cut on the side, in the longest of the two languages either.
      const isCut = await window.evaluate(() =>
        [...document.querySelectorAll('.main, .main *')].some(
          (one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX === 'auto',
        ),
      );
      expect(isCut, name).toBe(false);
    };
    await project(window, 'drawn').click();
    await expect(screen(window)).toContainText('ready');
    const act = (step: object) => tell(window, JSON.stringify(step));
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    await expect(window.locator('dp-quick-bar').getByRole('button', { name: 'OK' })).toBeEnabled();
    await picture('buttons');
    const questions = [
      {
        text: 'Can a customer book without an account?',
        options: [
          'Yes, with a phone number only',
          'Yes, with an email and a phone number',
          'No, an account is needed',
        ],
        recommended: 'Yes, with a phone number only',
        why: 'It is the shortest way to a first booking',
      },
      {
        text: 'Is there one calendar per vet?',
        options: ['Yes', 'No'],
        recommended: 'Yes',
        why: 'They work apart',
      },
    ];
    await act({ call: 'ask', input: { questions } });
    await act({ call: 'prove', input: { box: 'brief' } });
    await act({ call: 'waiver_request', input: { box: 'brief', why: 'It was written on paper' } });
    await expect(window.locator('.banner')).toContainText('2 questions');
    await window.getByRole('button', { name: 'Where we are' }).click();
    await expect(window.locator('.where')).toContainText('one calendar per vet');
    await picture('where');
    await window.getByRole('button', { name: 'Answer', exact: true }).first().click();
    await expect(window.locator('dp-questions-page')).toContainText('What the agent asks you');
    await picture('questions');
    await window.getByRole('button', { name: 'Passer en français' }).click();
    await expect(window.locator('dp-questions-page')).toContainText('La ronde');
    await picture('questions-fr');
    await window.getByRole('button', { name: 'Revenir à la session' }).click();
    await expect(window.locator('.where')).toContainText("J'attends de vous");
    // Its terminal comes back before the buttons under it: it makes room for them.
    const bottom = (one: string) => window.locator(one).evaluate((it) => it.getBoundingClientRect().bottom);
    await expect
      .poll(async () => (await bottom('.xterm-screen')) <= (await bottom('.terminal-host')))
      .toBe(true);
    await picture('where-fr');
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the delivery record is made, read, signed, and given: ${theme}`, async () => {
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    const { git } = await delivering(root, 'The first page,The slots,Booking an appointment');
    const folder = join(root, '.dummy-proof/delivery');
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('ready');
    const picture = (page: Page, name: string) => photograph(page, `delivery-${name}-${theme}.png`);

    const banner = window.locator('.banner');
    await expect(banner).toContainText(
      said('the delivery record to make', 'le dossier de livraison à générer'),
    );
    await banner
      .getByRole('button', { name: said('Open the delivery record', 'Ouvrir le dossier de livraison') })
      .click();
    const page = window.locator('dp-delivery-page');
    await expect(page.locator('.delivery-tiles li p')).toHaveText([
      said('not signed', 'pas signées'),
      said('3 in all', '3 en tout'),
      said('3 of 3 done, counts attached', '3 sur 3 faits, décomptes joints'),
      '2 images',
      '0 images',
      said('waivers: 3, workarounds: 0', 'levées : 3, contournements : 0'),
    ]);
    const make = page.getByRole('button', { name: said('Make the record', 'Générer le dossier') });

    // It is about a commit: what is in none stops it, and so does a key.
    const specs = join(root, 'docs/specs.md');
    const before = await readFile(specs, 'utf8');
    await writeFile(specs, `${before}\nThe key is sk-proj-${'aB3dE5fG7hJ9'.repeat(4)}\n`);
    await window.evaluate(() => dispatchEvent(new Event('focus')));
    await project(window, 'clinic').click();
    git('commit', '-qam', 'docs: the key');
    await make.click();
    await expect(page.getByRole('alert')).toContainText('docs/specs.md:15');
    expect(existsSync(folder)).toBe(false);
    await picture(window, 'key');
    await writeFile(specs, before);
    git('commit', '-qam', 'docs: no key');

    await make.click();
    await expect(page.getByRole('status').first()).toHaveText(said('ready', 'prêt'));
    await picture(window, 'made');
    const html = await readFile(join(folder, 'index.html'), 'utf8');
    expect(html).not.toMatch(/<script|<iframe|<link|\son\w+=|(?:src|href)="(?:https?:)?\/\//i);
    const pdf = await readFile(join(folder, 'delivery-record.pdf'));
    await copyFile(join(folder, 'delivery-record.pdf'), test.info().outputPath(`record-${theme}.pdf`));
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1').match(/\/Type *\/Page\b/g)?.length).toBeGreaterThan(1);
    // Its title is at the foot of each page: what it is, the name of the project, and its commit.
    const [, title = ''] = /\/Title <FEFF([0-9A-F]+)>/.exec(pdf.toString('latin1')) ?? [];
    const head = git('log', '-1', '--format=%h', '--abbrev=10').trim();
    expect(Buffer.from(title, 'hex').swap16().toString('utf16le')).toBe(`Delivery record · clinic · ${head}`);

    // It is signed once it was opened.
    const signs = page.getByRole('button', {
      name: said('I have read it, and I sign', "J'ai lu, et je signe"),
    });
    await expect(signs).toBeDisabled();
    await expect(page).toContainText(said('Open the preview first', "Ouvrez d'abord l'aperçu"));
    await picture(window, 'to-open');
    const [preview] = await Promise.all([
      app.waitForEvent('window'),
      page.getByRole('button', { name: said('Preview the record', 'Aperçu du dossier') }).click(),
    ]);
    await expect(preview.locator('h1')).toHaveText('clinic');
    await expect(preview.locator('#screens img').first()).toBeVisible();
    // It runs no script, not even one that would look for faults.
    await preview.screenshot({ path: test.info().outputPath(`delivery-page-${theme}.png`), scale: 'css' });
    await preview.close();

    await signs.click();
    await expect(
      window.getByRole('button', { name: said('Sign and move to stage 6', "Signer et passer à l'étape 6") }),
    ).toBeEnabled();
    await picture(window, 'signed');
    // Nothing of it went through the agent: it only says the size of its terminal, once it is on screen again.
    await window.getByRole('tab', { name: 'Session' }).click();
    const now = (await screen(window).innerText()).split('\n').filter((line) => !/^\d+x\d+/.test(line));
    expect(now.join(' ').trim()).toBe('ready');
    await quit(app);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the project goes online, has its card, and is delivered: ${theme}`, async () => {
    test.slow();
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const root = test.info().outputPath('clinic');
    const { git, made } = await delivering(root, 'The first page,The slots,Booking an appointment');
    const { stages } = await readPack(join(appFolder, '../pack-core'));
    const state = join(root, '.dummy-proof/state.json');
    const at = async (stage: number) => {
      const other = `${root}-${stage}`;
      await mkdir(other);
      await createProject(other, { documents: 'repository', checklist: stages[stage] ?? [] });
      const gate = await readFile(join(other, '.dummy-proof/stages/0.yaml'), 'utf8');
      await writeFile(
        join(root, `.dummy-proof/stages/${stage}.yaml`),
        gate.replace('stage: 0', `stage: ${stage}`),
      );
      await writeFile(state, (await readFile(state, 'utf8')).replace(/"stage": \d/, `"stage": ${stage}`));
    };
    // The pack that comes with the app: its boxes for a project that goes online, and no other.
    stages[6] = stages[6]?.filter(({ id }) => id !== 'nothing-online') ?? [];
    await at(6);
    await mkdir(join(root, 'deploy'));
    await writeFile(join(root, 'deploy/server.conf'), 'listen 443;\n');
    await writeFile(
      join(root, 'deploy/variables.mjs'),
      "import{existsSync}from'node:fs';console.log((existsSync('deploy/.env')?12:11)+'/12')",
    );
    await writeFile(
      join(root, 'deploy/deploy.mjs'),
      "import{appendFileSync}from'node:fs';appendFileSync(process.argv[2],'deployed\\n')",
    );
    await writeFile(join(root, '.gitignore'), 'report.xml\ndeploy/.env\n');
    const count = [process.execPath, 'deploy/variables.mjs'];
    // It answers here, under a name of its own: a test reaches no other machine, and this one is not online.
    const site = await product();
    const online = site.address.replace('127.0.0.1', 'clinic.example');
    // Out of the project, like a server.
    const server = test.info().outputPath('server.log');
    const deploy = [process.execPath, 'deploy/deploy.mjs', server];
    await fillIdentity(made, {
      goesOnline: 'yes',
      deploymentFiles: ['deploy/server.conf'],
      variablesCheck: count,
      siteCheck: 'none',
      deployCommand: deploy,
      domain: `${online}/away`,
    });
    const upstream = await published('1.0');
    const pinned = {
      what: 'Tool pinned',
      files: ['deploy/server.conf'],
      why: 'None is out',
      remove: 'Take it',
      check: 'It is out',
      lookup: { by: 'version', what: upstream.address, until: '2.0' },
    };
    await addWorkaround(made, pinned, () => {});
    git('add', '-A');
    git('commit', '-qm', 'chore: the deployment');
    const look = ['git', 'ls-remote', '--tags', '--refs', upstream.address];
    const commands = [count, [process.execPath, 'run-tests.mjs'], look];
    await agreeIn(data(), root, commands);
    const app = await launch(data(), {
      settings: { theme, language },
      env: upstream.env,
      network: ['--host-resolver-rules=MAP clinic.example 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'clinic').click();
    await expect(screen(window)).toContainText('ready');
    const act = async (step: object) => {
      await window.getByRole('tab', { name: 'Session' }).click();
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    const seen = () => window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    const line = (label: string) => window.locator('.gate-boxes > li', { hasText: label });
    const picture = (name: string) => photograph(window, `online-${name}-${theme}.png`);
    const page = window.locator('dp-sign-page');
    const card = window.locator('dp-showcase-card');
    const back = page.getByRole('button', { name: said('Back', 'Retour') });

    await act({ event: 'SessionStart', with: { source: 'startup' } });
    // What they had said before it started is told to it again: that has it begin.
    await expect(screen(window)).toContainText(said('they are right', 'ils sont bons'));
    await act({ event: 'UserPromptSubmit' });
    // Its gate is still closed: it would be sent back.
    await act({ event: 'Interrupt' });
    await act({ call: 'prove', input: { box: 'variables' } });
    await expect(screen(window)).toContainText('not-filled');
    await seen();
    const variables = line(
      said('The environment variables are filled in', "Les variables d'environnement sont renseignées"),
    );
    await expect(variables).toContainText(said('11 of 12 filled in', '11 sur 12 renseignées'));
    await expect(card).toContainText(
      said('It is written at the last stage', "Elle s'écrit à la dernière étape"),
    );
    await writeFile(join(root, 'deploy/.env'), 'KEY=\n');
    await act({ call: 'prove', input: { box: 'variables' } });
    await seen();
    await expect(variables).toContainText(said('12 of 12 filled in', '12 sur 12 renseignées'));
    // It may have been told to go on with that box, once the app had looked up the workarounds: it takes what it is told, as
    // the real one does, and nothing else is typed before.
    await act({ event: 'UserPromptSubmit' });
    await act({ event: 'Interrupt' });
    await seen();

    // What nobody but the person can say: each step they do by hand, and the files they read.
    const read = async (label: string) => {
      await line(label).locator('.gate-box').click();
      await line(label)
        .getByRole('button', { name: said('Read and sign', 'Lire et signer') })
        .click();
    };
    const sign = async (label: string, button: string, shown = '') => {
      await read(label);
      await expect(page).toContainText(shown);
      await page.getByRole('button', { name: button }).click();
      if (await page.isVisible()) await back.click();
      await seen();
      await expect(line(label)).toContainText(said('signed by you', 'signée par vous'));
    };
    // Before it goes online, the app looked up what each workaround waits for: nobody asked for it.
    await expect(
      line(said('What each workaround waits for', 'Ce que chaque contournement attend')),
    ).toContainText(said('looked up: 1', 'vérifiés : 1'));
    await picture('looked-up');
    const word = said('I have read it, and I sign', "J'ai lu, et je signe");
    const promise = said('I give my word, and I sign', 'Je donne ma parole, et je signe');
    await sign(
      said('You read the workarounds still in place', 'Vous avez relu les contournements encore en place'),
      word,
      'Tool pinned',
    );
    // They were writing to the agent: what the app has to say comes after, and not in the middle.
    await window.getByRole('tab', { name: 'Session' }).click();
    await keys(window).focus();
    await window.keyboard.type('{"call":"st');
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await sign(said('The configuration of the server', 'La configuration du serveur'), word);
    await window.getByRole('tab', { name: 'Session' }).click();
    const goesOn = said('You can go on: deployment', 'Tu peux continuer : deployment');
    await window.waitForTimeout(1_500);
    await expect(screen(window)).not.toContainText(goesOn);
    await keys(window).focus();
    await window.keyboard.type('ate"}');
    await window.keyboard.press('Enter');
    await expect(screen(window)).toContainText(goesOn);
    // They agree to it when it is about to start: to say how was not to start it.
    const launching = window.locator('dp-waiting-card');
    await window.getByRole('tab', { name: 'Session' }).click();
    await expect(launching).toHaveText('');
    await act({ call: 'prove', input: { box: 'deployment' } });
    await expect(screen(window)).toContainText('not-agreed');
    await expect(launching).toContainText(
      said('The project is about to go online', 'Le projet est sur le point de partir en ligne'),
    );
    await picture('launch');
    expect(existsSync(server)).toBe(false);
    await launching
      .getByRole('button', { name: said('Put it online now', 'Mettre en ligne maintenant') })
      .click();
    await expect(launching).toHaveText('');
    await act({ call: 'prove', input: { box: 'deployment' } });
    await expect.poll(() => readFile(server, 'utf8').catch(() => '')).toBe('deployed\n');
    await seen();
    await expect(line(said('The project is deployed', 'Le projet est déployé'))).toContainText(
      said('the command ended well', "la commande s'est bien terminée"),
    );
    await sign(said('The domain answers', 'Le domaine répond'), promise);

    const after = said(
      'You looked at the project once online',
      'Vous avez regardé le projet une fois en ligne',
    );
    await read(after);
    await expect(
      page.getByRole('button', { name: said('I have seen them, and I sign', 'Je les ai vues, et je signe') }),
    ).toBeDisabled();
    await picture('join');
    // The app takes it from where it is, when they ask for it, and goes nowhere else.
    const theirs = (address: string) =>
      page.getByRole('button', { name: said(`Take ${address}`, `Prendre ${address}`), exact: true });
    await theirs(`${online}/away`).click();
    await expect(page.getByRole('alert')).toContainText(site.other);
    expect(site.reached).toEqual([]);
    await fillIdentity(made, { domain: online });
    await theirs(`${online}/`).click();
    await expect(
      page.getByRole('button', { name: said('Remove this image', 'Retirer cette image') }),
    ).toHaveCount(2);
    await expect(page).toContainText(site.other);
    expect(site.reached).toEqual([]);
    await picture('site');
    const remove = page.getByRole('button', { name: said('Remove this image', 'Retirer cette image') });
    await remove.first().click();
    await expect(remove).toHaveCount(1);
    await remove.click();
    await expect(remove).toHaveCount(0);
    const choose = page.getByRole('button', { name: said('Join an image…', 'Joindre une image…') });
    const image = join(appFolder, '../../assets/brand/png/logo-1024.png');
    await pick(app, join(root, 'run-tests.mjs'), image);
    await choose.click();
    await expect(page.getByRole('alert')).toContainText(said('not an image', "n'est pas une image"));
    await choose.click();
    await expect(page.locator('.signing-file img')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await picture('joined');
    await page
      .getByRole('button', { name: said('I have seen them, and I sign', 'Je les ai vues, et je signe') })
      .click();
    if (await page.isVisible()) await back.click();
    await seen();
    await expect(line(after)).toContainText(said('with your image', 'avec votre image'));
    await picture('gate');
    await window.getByRole('tab', { name: 'Session' }).click();
    await act({ event: 'Stop' });
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await window
      .getByRole('button', { name: said('Sign and move to stage 7', "Signer et passer à l'étape 7") })
      .click();
    await expect(window.locator('.project-line')).toContainText(said('Stage 7', 'Étape 7'));

    // The card, with the image that they saw in the batch.
    const [shot = ''] = git('ls-files', '.dummy-proof/batches/booking/captures/*.png').split('\n');
    const write = (path: string, content: string) =>
      act({ use: 'Write', input: { file_path: join(root, path), content } });
    const [what, does] = [said('What it is', "Ce que c'est"), said('What it does', "Ce qu'il fait")];
    await write(
      'docs/showcase.md',
      `# Clinic bookings\n\nPatients book online, and the clinic sees its day.\n\n## ${what}\n\nA booking tool.\n\n## ${does}\n\n- Book a slot\n- See the day\n\n![](../${shot})\n`,
    );
    await expect.poll(() => existsSync(join(root, 'docs/showcase.md'))).toBe(true);
    for (const box of ['showcase', 'showcase-images']) await act({ call: 'prove', input: { box } });
    await seen();
    await expect(card).toContainText('Patients book online, and the clinic sees its day.');
    await expect(card.locator('dp-chip')).toHaveText([
      said('2 things it does', '2 choses à faire avec'),
      '1 image',
    ]);
    await expect(line(said('Its images', 'Ses images'))).toContainText(
      said('are the ones that were looked at', 'sont celles qui ont été regardées'),
    );
    await picture('card');
    await card
      .getByRole('button', {
        name: said('Read the card, and mark it as final', 'Lire la fiche, et la marquer'),
      })
      .click();
    await expect(page.locator('.signing-shown img')).toBeVisible();
    await picture('read');
    await page.getByRole('button', { name: word }).click();
    if (await page.isVisible()) await back.click();
    await seen();
    await expect(card).toContainText(said('You marked it as final.', "Vous l'avez marquée définitive."));

    await write('CHANGELOG.md', '# Changelog\n\n## 1.0.0\n\nThe first one.\n');
    await write('README.md', '# Clinic\n\nBookings, version 1.0.0.\n');
    await expect.poll(() => existsSync(join(root, 'README.md'))).toBe(true);
    // The badges are the ones that the person read, line by line.
    await seen();
    const badge = '![Version 1.0.0](https://img.shields.io/static/v1?label=version&message=1.0.0';
    await expect(card.locator('.line-added')).toContainText([badge]);
    expect(await readFile(join(root, 'README.md'), 'utf8')).not.toContain('![');
    await card.locator('.showcase-badges').scrollIntoViewIfNeeded();
    await picture('badges');
    await card
      .getByRole('button', { name: said('Write them in the README', 'Les écrire dans le README') })
      .click();
    await expect(card.locator('.showcase-badges')).toHaveCount(0);
    expect(await readFile(join(root, 'README.md'), 'utf8')).toContain(`# Clinic\n\n${badge}`);
    git('add', '-A');
    git('commit', '-qm', 'docs: the card of the project');
    git('tag', 'v1.0.0');
    for (const box of ['changelog', 'readme', 'tag']) await act({ call: 'prove', input: { box } });
    await seen();
    await expect(line(said('The version is tagged', 'La version est taguée'))).toContainText('version 1.0.0');
    await expect(card.locator('dp-chip').first()).toHaveText('1.0.0');
    await window
      .getByRole('button', { name: said('Sign and end the project', 'Signer et terminer le projet') })
      .click();
    await expect(window.locator('.project-line')).toContainText(said('Delivered', 'Livré'));
    await expect(project(window, 'clinic')).toContainText(said('Delivered', 'Livré'));
    await expect(window.locator('.gate')).toContainText(
      said('the project is delivered. It stays open', 'le projet est livré. Il reste ouvert'),
    );
    await expect(window.locator('.gate-foot button')).toHaveCount(0);
    await picture('delivered');
    await quit(app);
  });
}

/** With the other agent offered. A file says that the person trusts its hooks: they are not trusted at first. */
const launchCodex = (settings: NonNullable<Options['settings']>) =>
  launch(data(), {
    settings,
    env: { DUMMY_PROOF_AGENTS: 'codex', DUMMY_PROOF_FAKE_CODEX_TRUST: test.info().outputPath('trusted') },
  });

async function giveToCodex(app: ElectronApplication, folder: string, idea = 'Your idea'): Promise<Page> {
  await app.evaluate(({ dialog }, picked) => {
    Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [picked] }) });
  }, folder);
  const window = await app.firstWindow();
  const card = window.getByRole('button', { name: /^Codex/ });
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await window.getByLabel(idea).fill('A booking tool');
  await window.keyboard.press('Enter');
  return window;
}

test('another agent whose hooks do not run is stopped, and the person is told once more', async () => {
  test.slow();
  const folder = test.info().outputPath('Clinic');
  await mkdir(folder);
  const app = await launchCodex({ theme: 'dark', language: 'en' });
  const window = await giveToCodex(app, folder);
  const hooks = window.locator('.session-hooks');
  // They say that they did it, and they did not.
  await hooks.getByRole('button').click();
  await expect(screen(window)).toContainText('begins with "Read the file ');
  await expect(hooks).toBeHidden();
  await tell(window, 'work');
  await expect(screen(window)).toContainText('working');
  await expect(hooks).toBeVisible({ timeout: 30_000 * patience });
  await expect(screen(window)).toContainText('interrupted');
  // Done this time, it is held from its first turn.
  await tell(window, '/hooks');
  await expect(screen(window)).toContainText('the hooks are trusted');
  await hooks.getByRole('button').click();
  await expect(hooks).toBeHidden();
  await expect(screen(window)).toContainText('begins with "Read the file ');
  await tell(window, JSON.stringify({ event: 'SessionStart', with: { source: 'startup' } }));
  await expect(screen(window)).toContainText('leads this stage');
  // It goes on with its conversation another day, and does not know them any more.
  await rm(test.info().outputPath('trusted'));
  await tell(window, 'bye');
  await window.getByRole('button', { name: 'Resume' }).click();
  await expect(screen(window)).toContainText('goes on with');
  await expect(hooks).toBeHidden();
  // One of its menus is no work: its hooks have nothing to say of it, for longer than they would be waited for.
  await tell(window, '/model');
  await expect(screen(window)).toContainText('a menu of models');
  await window.waitForTimeout(18_000);
  await expect(hooks).toBeHidden();
  // The person gives it something to do themselves, in its terminal.
  await tell(window, 'work');
  await expect(screen(window)).toContainText('working');
  await expect(hooks).toBeVisible({ timeout: 30_000 * patience });
  await expect(screen(window)).toContainText('interrupted');
  await hooks.getByRole('button').click();
  await expect(hooks).toBeHidden();
  await expect(screen(window)).not.toContainText('interrupted');
  await expect(screen(window)).toContainText('goes on with');
  // Nothing is proven, it is told why, and the person too.
  await tell(window, JSON.stringify({ call: 'state' }));
  await expect(screen(window)).toContainText('do not run in this session');
  await expect(hooks).toBeVisible();
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  // Until its contract is played with the real one, an installed app does not offer it.
  test(`a project is given to another agent, that is held and found again as the first one: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const folder = test.info().outputPath('Clinic');
    await mkdir(folder);
    const app = await launchCodex({ theme, language });
    const window = await giveToCodex(app, folder, said('Your idea', 'Votre idée'));
    // It runs without the hooks until the person trusts them in it: it has nothing to do before that.
    const hooks = window.locator('.session-hooks');
    await expect(hooks).toContainText('/hooks');
    await expect(screen(window)).toContainText('ready');
    await photograph(window, `hooks-${theme}.png`);
    await expect(screen(window)).not.toContainText('begins with');
    await tell(window, '/hooks');
    await expect(screen(window)).toContainText('the hooks are trusted');
    await hooks.getByRole('button').click();
    await expect(hooks).toBeHidden();
    // It has no skill of the plugin: it is given the file.
    await expect(screen(window)).toContainText(
      /begins with "Read the file \S+skills\W+kickoff\W+SKILL\.md and follow it/,
    );
    const act = async (step: object) => {
      await keys(window).focus();
      await tell(window, JSON.stringify(step));
    };
    await act({ event: 'SessionStart', with: { source: 'startup' } });
    await expect(screen(window)).toContainText('leads this stage');
    await act({ patch: '*** Begin Patch\n*** Add File: app.js\n+Too early\n*** End Patch' });
    await expect(screen(window)).toContainText('"app.js" is not written now');
    await act({ stop: true });
    await expect(screen(window)).toContainText('refused: The gate is closed');
    expect(existsSync(join(folder, 'app.js'))).toBe(false);
    // Its models have their own names, and it says nothing else of itself.
    await window.locator('.gauge-model').click();
    const panel = window.getByRole('group', {
      name: said('Model and effort of this project', 'Modèle et effort de ce projet'),
    });
    await expect(panel).not.toContainText('Opus');
    await panel.getByRole('radio', { name: 'gpt-6.1-terra' }).check();
    await panel.getByRole('radio', { name: 'Ultra' }).check();
    await photograph(window, `models-${theme}.png`);
    await panel
      .getByRole('button', { name: said('At the next resumption', 'À la prochaine reprise') })
      .click();
    await window.locator('.gauge-line').click();
    await expect(window.getByRole('note')).toContainText(said('Codex tells the app', 'Codex dit son modèle'));
    await photograph(window, `gauges-${theme}.png`);
    await window.locator('.gauge-line').click();
    // It named its conversation by itself: it is the one that goes on, with what was chosen.
    await keys(window).focus();
    await tell(window, 'bye');
    await window.getByRole('button', { name: said('Resume', 'Reprendre') }).click();
    await expect(screen(window)).toContainText(/goes on with [\da-f-]{36} with gpt-6\.1-terra, ultra/);
    await quit(app);

    const again = await launchCodex({ theme, language });
    const other = await again.firstWindow();
    // On a small screen, the window is small too, and an agent that draws all over it leaves out what does not fit.
    await other.setViewportSize({ width: 1440, height: 900 });
    await project(other, 'Clinic').click();
    await expect(screen(other)).toContainText('begins with "Read the file ');
    await expect(other.locator('.session-hooks')).toHaveCount(0);
    // It draws all over the terminal too, by its own settings, and has its own key to search.
    await tell(other, 'draw');
    await expect(screen(other)).toContainText('The booking page is ready');
    await expect.poll(() => behind(other, '12 + const slots')).toBe(await token(other, 'terminal-added'));
    await other.getByRole('button', { name: said('Search', 'Rechercher'), exact: true }).click();
    await expect(screen(other)).toContainText('search:');
    await photograph(other, `codex-whole-${theme}.png`);
    await quit(again);
  });
}

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the pack of a stack is taken with what is usual for it: ${theme}, ${language}`, async () => {
    const said = (en: string, fr: string) => (language === 'fr' ? fr : en);
    const { root } = await kickoff('packed');
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await project(window, 'packed').click();
    const panel = window.locator('dp-identity-panel');
    const row = (field: string) => panel.locator(`[data-field="${field}"]`);
    await expect(row('packs')).toBeVisible();
    await expect(row('testCommand')).toHaveCount(0);
    await row('packs').click();
    const pack = panel.getByRole('switch', { name: 'web-typescript' });
    await expect(panel).toContainText(said('with Node, Vitest and Biome', 'avec Node, Vitest et Biome'));
    await pack.press('Space');
    await expect(pack).toBeChecked();
    await expect(panel.getByRole('group', { name: said('Packs', 'Paquets') })).toBeVisible();
    await photograph(window, `pack-${theme}.png`);
    await panel.getByRole('button', { name: said('Save', 'Enregistrer') }).click();
    await expect(row('packs')).toContainText('core, web-typescript');
    // It is said, and it is not taken.
    await expect(row('testCommand')).toContainText('npm test');
    await expect(row('testCommand')).toContainText(said('to answer', 'à répondre'));
    const sheet = () => readFile(join(root, '.dummy-proof/project.yaml'), 'utf8');
    expect(await sheet()).not.toContain('npm');
    await row('testCommand').scrollIntoViewIfNeeded();
    await photograph(window, `offered-${theme}.png`);
    await quit(app);

    // Later, as long as something of it waits, it is there beside the specs, and nothing else of the sheet is.
    const later = test.info().outputPath('later');
    await mkdir(later);
    await planning(later);
    await appendFile(join(later, '.dummy-proof/project.yaml'), 'packs: [core, web-typescript]\n');
    const again = await launch(data(), { settings: { theme, language } });
    const back = await again.firstWindow();
    await back.setViewportSize({ width: 1440, height: 900 });
    await project(back, 'clinic').click();
    const stack = back.locator('dp-identity-panel');
    await expect(stack.getByRole('heading')).toHaveText(
      said('What is usual for your stack', 'Ce qui est habituel pour votre stack'),
    );
    await expect(stack.locator('.identity-row')).toHaveCount(7);
    // However long it is, the buttons of the session stay in the window.
    await expect(back.getByRole('button', { name: said('Stop', 'Arrêter') })).toBeInViewport({
      ratio: 1,
    });
    await photograph(back, `stack-${theme}.png`);
    await stack.getByRole('button', { name: said('Take what is usual', "Prendre l'habituel") }).click();
    await expect(stack.locator('dp-card')).toHaveCount(0);
    const its = () => readFile(join(later, '.dummy-proof/project.yaml'), 'utf8');
    expect(await its()).toContain('npm');

    // The gates in option that it brings are off, and say what they do before anybody takes them.
    await back.getByRole('button', { name: said('Settings', 'Réglages') }).click();
    await back.getByRole('tab', { name: said('Optional gates', 'Portes en option') }).click();
    const gates = back.getByRole('switch');
    await expect(gates).toHaveCount(3);
    const access = back.getByRole('switch', { name: said('Accessible screens', 'Des écrans accessibles') });
    await expect(access).not.toBeChecked();
    await expect(back.getByRole('main')).toContainText(
      said(
        'sends the names and the versions of your dependencies',
        'envoie les noms et les versions de vos dépendances',
      ),
    );
    await access.press('Space');
    await expect(access).toBeChecked();
    await expect.poll(its).toMatch(/gates: ?\[?.*accessibility|gates:\n(\s+- .*\n)*\s+- accessibility/);
    await photograph(back, `gates-${theme}.png`);
    await quit(again);
  });
}
