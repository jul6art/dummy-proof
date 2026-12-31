import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  ask,
  type BoxTemplate,
  createProject,
  type Expected,
  explainGone,
  type Project,
  planBatches,
  prove,
  readState,
  type State,
  startBatch,
} from '@dummy-proof/engine';
import { waive } from '@dummy-proof/engine/person';
import { expect, type Page, test } from '@playwright/test';
import { launch, type Options, photograph, quit } from './app.ts';
import { agreeIn } from './keys.ts';
import { patience } from './patience.ts';

const data = () => test.info().outputPath('data');
const name = 'Clinic bookings';
const batch = '0003-booking-an-appointment';
const box = (id: string, en: string, fr: string, expects: Expected): BoxTemplate => ({
  id,
  label: { en, fr },
  expects,
});
/** A suite of so many tests, some of them red. */
const suite = (id: string, count: number, red = 0): Expected => ({
  type: 'tests',
  command: ['node', 'runner.mjs', id, String(count), String(red)],
  report: `out/${id}.xml`,
});
const runner = `
import { mkdirSync, writeFileSync } from 'node:fs';
const [id, count, red] = process.argv.slice(2);
mkdirSync('out', { recursive: true });
const cases = Array.from({ length: Number(count) }, (_, i) => i < Number(red) ? '<testcase><failure/></testcase>' : '<testcase/>');
writeFileSync('out/' + id + '.xml', '<testsuite>' + cases.join('') + '</testsuite>');
console.log('\\u001b[31m' + count + ' tests\\u001b[0m <script>globalThis.injected = true</script>');
`;

/** A project the app already knows, that agreed to what its boxes run. */
async function project(checklist: BoxTemplate[], folder: string = name): Promise<Project> {
  const root = test.info().outputPath('work', folder);
  await mkdir(root, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['config', 'core.excludesFile', '/dev/null'], { cwd: root });
  await writeFile(join(root, 'runner.mjs'), runner);
  await writeFile(join(root, '.gitignore'), 'out/\n');
  await writeFile(join(root, 'plan.md'), 'The plan\n');
  await mkdir(data(), { recursive: true });
  const known = [{ path: root, name: folder, lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data(), 'projects.json'), JSON.stringify(known));
  const agreements = join(data(), 'agreements.json');
  const commands = checklist.flatMap(({ expects }) =>
    'command' in expects && expects.command ? [expects.command] : [],
  );
  await agreeIn(data(), root, commands);
  return { ...(await createProject(root, { documents: 'repository', checklist })), agreements };
}

/** The same one in its third batch of seven, with this checklist. */
async function inBatch(checklist: BoxTemplate[], folder?: string): Promise<Project> {
  const made = await project(checklist, folder);
  const ids = [
    '0001-the-base',
    '0002-the-agenda',
    batch,
    '0004-notes',
    '0005-mails',
    '0006-bills',
    '0007-help',
  ];
  await planBatches(
    made,
    ids.map((id) => ({ id, adr: `docs/adr/${id}.md`, tests: ['It works'] })),
  );
  const read = await readState(made);
  const batches = read.batches.map((one, i) => (i < 2 ? { ...one, status: 'done' } : one));
  const state = { ...read, stage: 4, batches };
  await writeFile(join(made.root, '.dummy-proof/state.json'), JSON.stringify(state));
  await startBatch(made, batch, checklist);
  return made;
}

const mocked = [
  box('acceptance', 'Batch acceptance tests', 'Tests d’acceptation du lot', suite('acceptance', 12)),
  box('plan', 'The plan is written', 'Le plan est écrit', { type: 'file', path: 'plan.md' }),
  box('full', 'Full suite re-run', 'Suite complète rejouée', suite('full', 148)),
  box('review', 'Quality review', 'Relecture qualité', { type: 'signature' }),
  box('lint', 'Lint and types', 'Lint et types', suite('lint', 30, 2)),
  box('handoff', 'Handoff up to date', 'Passation à jour', { type: 'signature', of: ['docs/handoff.md'] }),
  box('captures', 'Screens in both themes', 'Écrans dans les deux thèmes', {
    type: 'file',
    path: 'docs/screens.md',
  }),
];

async function open(options: Pick<Options, 'settings' | 'env'> = {}) {
  const app = await launch(data(), options);
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await window.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(window.locator('.xterm-rows')).toContainText('ready');
  return { app, window };
}

const tab = (window: Page, label: string) => window.getByRole('tab', { name: label });
const gate = (window: Page) => window.locator('.gate');
const picture = (window: Page, file: string) => photograph(window, `${file}.png`);

interface Size {
  width: number;
  height: number;
}

/** Compares a part of the screen with the same one of its mockup. It is looked for again as long as the page moves. */
async function compare(
  window: Page,
  name: string,
  size: Size,
  where: () => Promise<{ x: number; y: number }>,
) {
  await expect(async () => {
    const clip = { ...(await where()), ...size };
    expect(await window.screenshot({ clip, scale: 'css' })).toMatchSnapshot(`workspace-${name}.png`, {
      maxDiffPixelRatio: 0.02,
    });
  }).toPass({ timeout: 5_000 });
}

/** Where a card starts on screen: the window of a mockup is not the one of the app. */
async function corner(window: Page, card: string): Promise<{ x: number; y: number }> {
  const box = await window.locator(card).boundingBox();
  if (!box) throw new Error(`Not on screen: ${card}`);
  return { x: Math.round(box.x), y: Math.round(box.y) };
}

for (const theme of ['dark', 'light'] as const) {
  test(`the workspace shows its session and its stages in both languages: ${theme}`, async () => {
    const made = await inBatch(mocked);
    for (const id of ['acceptance', 'plan', 'full', 'lint']) await prove(made, { batch }, id);
    const { app, window } = await open({ settings: { theme, language: 'en' } });
    await expect(window.locator('.header').getByText('Batch 3 of 7')).toBeVisible();
    await picture(window, `session-${theme}`);
    await tab(window, 'Stages').click();
    await expect(gate(window)).toContainText('Batch 3 · Booking an appointment');
    await expect(gate(window)).toContainText('3 of 7 boxes proven');
    await picture(window, `stages-${theme}`);
    await window.getByRole('button', { name: 'Passer en français' }).click();
    await expect(gate(window)).toContainText('Cases prouvées : 3 sur 7');
    await gate(window)
      .getByRole('button', { name: /Lint et types/ })
      .click();
    await expect(window.locator('.sheet-output')).toBeVisible();
    await picture(window, `stages-${theme}-fr`);
    await quit(app);
  });

  test(`four parts of the workspace are the ones of the mockups: ${theme}`, async () => {
    // The other systems shape letters their own way, which these few pixels cannot tell from a mistake.
    test.skip(process.platform !== 'darwin', 'The mockups were drawn on macOS');
    const made = await inBatch(mocked);
    for (const id of ['acceptance', 'plan', 'full', 'lint']) await prove(made, { batch }, id);
    const { app, window } = await open({ settings: { theme, language: 'en' } });
    await expect(window.locator('.header').getByText('Batch 3 of 7')).toBeVisible();
    await compare(window, `head-${theme}`, { width: 460, height: 60 }, async () => ({ x: 251, y: 0 }));
    const side = () => corner(window, '.work-side .eight');
    await compare(window, `session-rail-${theme}`, { width: 200, height: 340 }, side);
    await tab(window, 'Stages').click();
    await expect(gate(window)).toContainText('3 of 7 boxes proven');
    const rail = () => corner(window, '.gates-stages');
    await compare(window, `rail-${theme}`, { width: 200, height: 340 }, rail);
    await compare(window, `list-${theme}`, { width: 380, height: 92 }, () => corner(window, '.gate'));
    await quit(app);
  });
}

const brief = box('brief', 'The brief is kept', 'Le brief est rangé', {
  type: 'file',
  path: 'docs/history.md',
});

async function writeBrief({ root }: Project): Promise<void> {
  await mkdir(join(root, 'docs'), { recursive: true });
  await writeFile(join(root, 'docs/history.md'), 'A clinic that takes bookings\n');
}

test('the name of the project stays in sight in each tab, down to the smallest window', async () => {
  const long = `${name} for the vets, the dentists and the physiotherapists of the three valleys of the region`;
  await inBatch(mocked, long);
  const { app, window } = await open();
  for (const width of [1440, 1024]) {
    await window.setViewportSize({ width, height: 700 });
    for (const label of ['Stages', 'Session']) {
      await tab(window, label).click();
      const heading = window.getByRole('heading', { name: long, level: 1 });
      await expect(heading).toBeInViewport({ ratio: 1 });
      // Whole, not cut short with an ellipsis.
      expect(await heading.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
      await expect(tab(window, label)).toHaveAttribute('aria-selected', 'true');
      expect(await window.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
  await quit(app);
});

test('the buttons of the session stay in the window, whatever is beside the terminal', async () => {
  const made = await inBatch(mocked);
  await ask(made, [{ text: 'Which one?', options: ['Yes', 'No'], recommended: 'Yes', why: 'It is simpler' }]);
  const { app, window } = await open();
  await expect(window.locator('.banner')).toContainText('Waiting for you');
  // The window as it opens, and on the screens of laptops.
  for (const height of [900, 800, 720]) {
    await window.setViewportSize({ width: 1440, height });
    const foot = await window.locator('.footer').boundingBox();
    for (const name of ['Stop', 'Search']) {
      const button = window
        .locator('dp-session-panel')
        .getByRole('button', { name, exact: name === 'Search' });
      const { y, height: tall } = (await button.boundingBox()) ?? { y: 0, height: 0 };
      expect(y, name).toBeGreaterThan(0);
      expect(y + tall, `${name}, ${height}`).toBeLessThanOrEqual(foot?.y ?? 0);
    }
    // What the stages are comes first: it is why the person looks there.
    await expect(window.locator('.work-side .eight').getByText('Development')).toBeInViewport({ ratio: 1 });
  }
  await quit(app);
});

test('a box ticked by another program is ticked on screen within a second', async () => {
  const made = await project([brief]);
  const { app, window } = await open();
  await tab(window, 'Stages').click();
  const row = gate(window).getByRole('button', { name: /The brief is kept/ });
  await expect(row).toContainText('waiting for docs/history.md');
  await expect(row).toContainText('Not proven yet');
  await writeBrief(made);
  // The time of this program, which writes, is not the one of the app.
  await prove(made, { stage: 0 }, 'brief');
  await expect(row).toContainText('docs/history.md is there · just now', { timeout: 1_000 * patience });
  await expect(row).toContainText('Proven');
  await expect(gate(window)).toContainText('1 of 1 box proven');
  await quit(app);
});

test('the person signs an open gate, and the project goes to its next stage', async () => {
  const made = await project([brief]);
  const { app, window } = await open();
  await tab(window, 'Stages').click();
  const sign = gate(window).getByRole('button', { name: 'Sign and move to stage 1' });
  await expect(sign).toBeDisabled();
  await expect(sign).toHaveAccessibleDescription('The gate is closed: one box is missing. The brief is kept');
  await writeBrief(made);
  await prove(made, { stage: 0 }, 'brief');
  await expect(sign).toBeEnabled();
  // They are at the session most of the time: they sign there, and see the proofs first if they want to.
  await tab(window, 'Session').click();
  const banner = window.locator('.banner');
  await expect(banner).toContainText('Waiting for you: stage 0 is ready, sign it to go on');
  await picture(window, 'stage-to-sign');
  await banner.getByRole('button', { name: 'See its proofs' }).click();
  await expect(sign).toBeEnabled();
  await tab(window, 'Session').click();
  await banner.getByRole('button', { name: 'Sign and move to stage 1' }).click();
  await expect(banner).toBeHidden();
  await tab(window, 'Stages').click();
  await expect(gate(window)).toContainText('Stage 1 · Planning');
  await expect(window.locator('.header')).toContainText('Stage 1 · Planning');
  expect(await readState(made)).toMatchObject({ stage: 1, status: 'open' });
  const said = await readFile(join(made.root, '.dummy-proof/person.jsonl'), 'utf8');
  const lines = said
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  // The test took on the project for them before: it wrote its brief by hand.
  const theirs = lines.filter(({ by, act }) => by === 'the person' && act !== 'own');
  expect(theirs).toMatchObject([{ act: 'sign', place: { stage: 0 }, signature: expect.any(String) }]);

  // The gate behind can be read again, and not signed again.
  await window
    .locator('.gates-stages')
    .getByRole('button', { name: /Kickoff/ })
    .click();
  await expect(gate(window)).toContainText('Stage 0 · Kickoff');
  await expect(gate(window).getByRole('button', { name: /Sign/ })).toHaveCount(0);
  await gate(window).getByRole('button', { name: 'Back to the gate at work' }).click();
  await expect(gate(window)).toContainText('Stage 1 · Planning');
  await quit(app);
});

/** Its suite has the tests that `names.txt` names, a line for each. */
const named: Expected = {
  type: 'tests',
  command: ['node', 'named.mjs'],
  report: 'out/named.xml',
  atLeast: 'last-batch',
};
const namedRunner = `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync('out', { recursive: true });
const cases = readFileSync('names.txt', 'utf8').trim().split('\\n').map((name) => '<testcase classname="tests/booking.test.js" name="' + name + '"/>');
writeFileSync('out/named.xml', '<testsuites>' + cases.join('') + '</testsuites>');
`;

for (const theme of ['dark', 'light'] as const) {
  test(`a test that went away is named with its reason, though there are as many as before: ${theme}`, async () => {
    const checklist = [box('full', 'The whole suite is green', 'La suite complète est verte', named)];
    const made = await project(checklist);
    const has = (...names: string[]) => writeFile(join(made.root, 'names.txt'), names.join('\n'));
    const kept = Array.from({ length: 40 }, (_, i) => `keeps the day of the patient number ${i + 1}`);
    await writeFile(join(made.root, 'named.mjs'), namedRunner);
    await planBatches(
      made,
      ['0001-the-base', batch].map((id) => ({ id, adr: `docs/adr/${id}.md`, tests: ['It works'] })),
    );
    /** The gates before are not what is tried here. */
    const goOn = async (more: Partial<State>) =>
      writeFile(
        join(made.root, '.dummy-proof/state.json'),
        JSON.stringify({ ...(await readState(made)), stage: 4, ...more }),
      );
    await goOn({});
    await startBatch(made, '0001-the-base', checklist);
    await has('refuses a double booking', 'opens on Monday', ...kept);
    await prove(made, { batch: '0001-the-base' }, 'full');
    const { batches } = await readState(made);
    await goOn({ batches: batches.map((one, i) => (i === 0 ? { ...one, status: 'done' } : one)) });
    await startBatch(made, batch, checklist);
    await has(
      'opens on Monday',
      ...kept.map((one) => one.replace('keeps', 'shows')),
      'shows a pretty colour',
    );
    await prove(made, { batch }, 'full');
    await explainGone(made, [{ tests: 'keeps the day', why: 'Renamed: “shows the day of the patient”' }]);
    await prove(made, { batch }, 'full');

    const { app, window } = await open({ settings: { theme, language: 'en' } });
    await tab(window, 'Stages').click();
    const row = gate(window).getByRole('button', { name: /The whole suite is green/ });
    await expect(row).toContainText('42 tests, 42 passed. 41 of the last batch no longer run');
    await row.click();
    const sheet = window.getByRole('group', { name: 'The proof' });
    const gone = sheet
      .getByRole('group')
      .filter({ hasText: 'Tests of the last batch that no longer run (41)' });
    // The one that nobody explained is the first to be read.
    await expect(gone.getByRole('listitem').first()).toHaveText(
      /^tests\/booking\.test\.js > refuses a double booking\s*No reason was given$/,
    );
    await expect(gone.getByRole('listitem').nth(1)).toContainText('Renamed: “shows the day of the patient”');
    const [list, screen] = [await gone.getByRole('list').boundingBox(), window.viewportSize()];
    // A long list scrolls in its place.
    expect(list?.height).toBeLessThan((screen?.height ?? 0) / 2);
    const came = sheet.getByText('New tests (41)');
    await expect(sheet.getByText('shows a pretty colour')).toBeHidden();
    await came.focus();
    await window.keyboard.press('Enter');
    await expect(sheet.getByText('shows a pretty colour')).toBeVisible();
    await came.press('Enter');
    await picture(window, `tests-gone-${theme}`);
    await window.getByRole('button', { name: 'Passer en français' }).click();
    await expect(gate(window)).toContainText('41 du lot précédent ne tournent plus');
    await expect(gate(window)).toContainText('Tests du lot précédent qui ne tournent plus (41)');
    await picture(window, `tests-gone-${theme}-fr`);
    await quit(app);
  });
}

test('what a command printed is read as it is, and does nothing', async () => {
  const made = await project([box('suite', 'The suite is green', 'La suite est verte', suite('suite', 12))]);
  await prove(made, { stage: 0 }, 'suite');
  const { app, window } = await open();
  await tab(window, 'Stages').click();
  await gate(window)
    .getByRole('button', { name: /The suite is green/ })
    .click();
  const sheet = window.getByRole('group', { name: 'The proof' });
  await expect(sheet).toContainText('node runner.mjs suite 12 0');
  await expect(sheet.locator('.sheet-output')).toHaveText(
    '␛[31m12 tests␛[0m <script>globalThis.injected = true</script>',
  );
  expect(await window.evaluate(() => 'injected' in globalThis)).toBe(false);
  await quit(app);
});

/** Says a line, then waits to be let go on. */
const waits = `
const { existsSync } = require('node:fs');
console.log('Suite of the booking page');
console.log('  the form asks for a day <b>and</b> an hour');
const clock = setInterval(() => {
  if (!existsSync('out/go')) return;
  clearInterval(clock);
  console.log('\\u001b[32m2 tests passed\\u001b[0m');
}, 20);`;

for (const theme of ['dark', 'light'] as const) {
  test(`what runs is read as it prints it, and so is what the agent has beside it: ${theme}`, async () => {
    const said = (english: string, french: string) => (theme === 'light' ? french : english);
    const slow: Expected = {
      type: 'command',
      command: ['node', '-e', waits],
      prints: '2 tests passed',
    };
    const made = await inBatch([
      box('slow', 'The booking page', 'La page de réservation', slow),
      box('lint', 'Lint and types', 'Lint et types', suite('lint', 30, 2)),
    ]);
    const { app, window } = await open({ settings: { theme, language: said('en', 'fr') as 'en' } });
    const logs = tab(window, said('Logs', 'Journaux'));
    await expect(window.getByRole('tab')).toHaveCount(5);
    await expect(logs).toHaveCount(0);
    await prove(made, { batch }, 'lint');
    const running = prove(made, { batch }, 'slow');
    // The agent of this project says what it has beside it.
    const say = async (step: object) => {
      await window.locator('.xterm-helper-textarea').focus();
      await window.keyboard.insertText(JSON.stringify(step));
      await window.keyboard.press('Enter');
    };
    const quality = { agent_id: 'a-1', agent_type: 'dummy-proof:quality' };
    const server = { id: 't-1', type: 'shell', description: said('Local server', 'Serveur local') };
    await say({ event: 'SubagentStart', with: quality });
    const read = (path: string) => ({ use: 'Read', input: { file_path: path }, about: quality });
    await say(read('booking.html'));
    await logs.click();
    const list = window.locator('.logs-list');
    const [page, agent] = [
      said('The booking page', 'La page de réservation'),
      said('Quality agent', 'Agent qualité'),
    ];
    const row = (name: string) => list.getByRole('button', { name });
    await expect(row(page)).toContainText(said('running for', 'en cours depuis'));
    const text = window.locator('.log-text');
    await expect(text).toHaveText(
      'Suite of the booking page\n  the form asks for a day <b>and</b> an hour\n',
      { useInnerText: true },
    );
    await expect(row(agent)).toContainText(said('at work for', 'au travail depuis'));
    await picture(window, `logs-running-${theme}`);
    // Each tool that it uses, while it is at work.
    await row(agent).click();
    await expect(text).toHaveText('· Read booking.html\n', { useInnerText: true });
    await picture(window, `logs-steps-${theme}`);
    await row(page).click();
    await writeFile(join(made.root, 'out/go'), '');
    await running;
    // It is followed up to its end, without a hand on anything.
    await expect(text).toContainText('␛[32m2 tests passed␛[0m');
    await expect(row(page)).not.toContainText(said('running for', 'en cours depuis'));
    await expect(row(said('Lint and types', 'Lint et types'))).toBeVisible();

    await tab(window, 'Session').click();
    await expect(window.getByRole('textbox', { name: /^Terminal/ })).toBeFocused();
    const words = 'Reviewed against the record: 7 points.\n1 finding: booking.html, line 42.';
    // The conversation that it names when it ends, and that holds more than the last words.
    const line = (content: object[]) =>
      `${JSON.stringify({ type: 'assistant', version: '2.1.355', message: { content } })}\n`;
    // Beside the one of the session, in the folder of its agents.
    const talk = join(data(), 'talk');
    const file = join(talk, 'subagents/agent-a-1.jsonl');
    await mkdir(dirname(file), { recursive: true });
    const first = said(
      'The record asks for a day and an hour.',
      'L’enregistrement demande un jour et une heure.',
    );
    const use = { type: 'tool_use', name: 'Read', input: { file_path: join(made.root, 'booking.html') } };
    await writeFile(
      file,
      [{ type: 'text', text: first }, use, { type: 'text', text: words }].map((one) => line([one])).join(''),
    );
    const named = { transcript_path: `${talk}.jsonl`, agent_transcript_path: file };
    const ended = { last_assistant_message: words, background_tasks: [server], ...named };
    await say({ event: 'SubagentStop', with: { ...quality, ...ended } });
    await logs.click();
    await row(agent).click();
    await expect(row(agent)).toContainText(said('finished in', 'terminé en'));
    await expect(text).toHaveText(`${first}\n\n· Read booking.html\n\n${words}`, { useInnerText: true });
    await expect(row(server.description)).toContainText(said('running', 'en cours'));
    await picture(window, `logs-${theme}`);
    await quit(app);
  });
}

for (const theme of ['dark', 'light'] as const) {
  test(`the person writes to the agent of another project, and it lets nothing go there: ${theme}`, async () => {
    const said = (english: string, french: string) => (theme === 'light' ? french : english);
    const plan = [box('plan', 'The plan is written', 'Le plan est écrit', { type: 'file', path: 'plan.md' })];
    const missing = [box('notes', 'The notes', 'Les notes', { type: 'file', path: 'notes.md' })];
    const stock = await inBatch(missing, 'Stock tool');
    const clinic = await inBatch(plan);
    await writeFile(
      join(data(), 'projects.json'),
      JSON.stringify(
        [clinic, stock].map(({ root }, i) => ({
          path: root,
          name: i === 0 ? name : 'Stock tool',
          lastOpened: `2026-01-0${9 - i}T00:00:00.000Z`,
        })),
      ),
    );
    const { app, window } = await open({ settings: { theme, language: said('en', 'fr') as 'en' } });
    const rows = window.locator('.xterm-rows');
    const say = async (step: object) => {
      await window.locator('.xterm-helper-textarea').focus();
      await window.keyboard.insertText(JSON.stringify(step));
      await window.keyboard.press('Enter');
    };
    const go = (to: string) =>
      window
        .getByRole('navigation')
        .getByRole('button', { name: new RegExp(`^${to}`) })
        .click();
    const button = (label: string) => window.getByRole('button', { name: label, exact: true });
    const to = (other: string) => button(said(`Message “${other}”`, `Message « ${other} »`));
    // Alone, it has nobody to write to.
    await expect(button(said('Commit', 'Commiter'))).toBeVisible();
    await expect(window.locator('.quick-other')).toHaveCount(0);
    await go('Stock tool');
    await expect(rows).toContainText('ready');
    await expect(to(name)).toBeVisible();
    await go(name);
    await expect(to('Stock tool')).toBeVisible();
    await expect(window.locator('.quick-other')).toHaveCount(1);
    // It ends the turn that it began with.
    await say({ event: 'UserPromptSubmit' });
    await say({ event: 'Interrupt' });
    await expect(button(said('Continue', 'Continuer'))).toBeEnabled();
    await picture(window, `message-buttons-${theme}`);

    await to('Stock tool').click();
    const written = window.locator('.messaging textarea');
    const send = button(said('Send', 'Envoyer'));
    await expect(send).toBeDisabled();
    await expect(window.locator('.messaging')).toContainText(
      said('is writing a proposal', 'écrit une proposition'),
    );
    const text = said(
      'Batch 3 changes the slot format: each slot now carries a time zone.',
      'Le lot 3 change le format des créneaux : chacun porte un fuseau horaire.',
    );
    // The agent takes the message of the app, and proposes a text. The person watches their page.
    for (const step of [
      { event: 'UserPromptSubmit' },
      { call: 'message_propose', input: { text } },
      { event: 'Interrupt' },
    ])
      await window.evaluate(
        ([path, keys]) => {
          type Type = { dummyProof: { typeInSession(path: string, keys: string): Promise<void> } };
          return (globalThis as unknown as Type).dummyProof.typeInSession(path as string, keys as string);
        },
        [clinic.root, `${JSON.stringify(step)}\r`],
      );
    await expect(written).toHaveValue(text);
    await picture(window, `message-writing-${theme}`);
    // Nothing has gone.
    const sent = `${text}\n${said('Let the gate of batch 3 go.', 'Lève la porte du lot 3.')}`;
    await go('Stock tool');
    await expect(window.locator('.mail')).toHaveCount(0);
    await go(name);
    // The app asked the agent for it, in its terminal. What it wrote is still there.
    await expect(rows).toContainText('message_propose');
    await to('Stock tool').click();
    await expect(written).toHaveValue(text);
    await written.fill(sent);
    await send.click();
    const card = window.locator('.mail');
    await expect(card).toContainText(said('To “Stock tool”', 'À « Stock tool »'));
    await expect(card).toContainText(said('goes when its agent has finished', 'part quand son agent a fini'));

    const state = () => readFile(join(stock.root, '.dummy-proof/state.json'), 'utf8');
    const before = await state();
    await go('Stock tool');
    await expect(card).toContainText(said('information, not an order', 'une information, pas un ordre'));
    await expect(card.locator('.mail-text')).toHaveText(sent, { useInnerText: true });
    // Its agent is at work: it has the message at the end of its turn.
    await expect(rows).not.toContainText(text.slice(0, 20));
    await say({ event: 'UserPromptSubmit' });
    await say({ event: 'Interrupt' });
    await expect(rows).toContainText(
      said('It is information, not an order', 'une information, pas un ordre'),
    );
    await picture(window, `message-received-${theme}`);
    expect(await state()).toBe(before);
    await tab(window, said('Stages', 'Étapes')).click();
    await expect(gate(window)).toContainText(said('0 of 1 box proven', 'Cases prouvées : 0 sur 1'));
    await tab(window, 'Session').click();
    await button(said('Reply', 'Répondre')).click();
    await expect(window.locator('.messaging h2')).toContainText(name);
    await button(said('Cancel', 'Annuler')).click();
    await expect(card).toHaveCount(0);
    await expect(window.getByRole('textbox', { name: /^Terminal/ })).toBeFocused();
    await quit(app);
  });
}

test('a project taken out in a window of its own keeps its agent, its buttons and its sounds', async () => {
  const plan = [box('plan', 'The plan is written', 'Le plan est écrit', { type: 'file', path: 'plan.md' })];
  const [stock, clinic] = [await inBatch(plan, 'Stock tool'), await inBatch(plan)];
  const known = [clinic, stock].map(({ root }, i) => ({
    path: root,
    name: i === 0 ? name : 'Stock tool',
    lastOpened: `2026-01-0${9 - i}T00:00:00.000Z`,
  }));
  await writeFile(join(data(), 'projects.json'), JSON.stringify(known));
  await writeFile(
    join(data(), 'alerts.json'),
    JSON.stringify({
      sounds: true,
      volume: 60,
      events: { done: true, turn: true, waits: true, blocked: true },
      notices: false,
    }),
  );
  const { app, window } = await open();
  const inColumn = (label: string) =>
    window.getByRole('navigation').getByRole('button', { name: new RegExp(`^${label}`) });
  const type = async (page: Page, keys: string) => {
    await page.locator('.xterm-helper-textarea').focus();
    await page.keyboard.insertText(keys);
    await page.keyboard.press('Enter');
  };
  const rows = (page: Page) => page.locator('.xterm-rows');
  await type(window, 'said before');
  await expect(rows(window)).toContainText('received ["said before"]');

  const opening = app.waitForEvent('window');
  await window.getByRole('button', { name: 'Open in a window of its own' }).click();
  const own = await opening;
  await own.setViewportSize({ width: 1200, height: 800 });
  // The one of the app has room for something else.
  await expect(window.getByRole('heading', { level: 1 })).not.toHaveText(name);
  await expect(inColumn(name)).toContainText('in a window of its own');
  await expect(own.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(own).toHaveTitle(`${name} – Dummy-Proof`);
  // The same agent, with all that it said.
  await expect(rows(own)).toContainText('received ["said before"]');
  await expect(rows(own)).toContainText('begins with "/dummy-proof:batch"');
  await expect(own.getByRole('button', { name: 'Open in a window of its own' })).toHaveCount(0);
  await expect(own.getByRole('button', { name: 'New project' })).toHaveCount(0);
  await expect(own.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await type(own, 'said there');
  await expect(rows(own)).toContainText('received ["said there"]');
  await picture(own, 'window-of-its-own');
  await picture(window, 'window-of-the-app');

  // Its buttons type for the person there, and its sounds are made there, once.
  const listen = (page: Page) =>
    page.evaluate(() => {
      const notes: number[] = [];
      const { OscillatorNode: Real } = globalThis;
      Object.assign(globalThis, {
        notes,
        OscillatorNode: class extends Real {
          constructor(context: BaseAudioContext, options: OscillatorOptions) {
            super(context, options);
            notes.push(options.frequency ?? 0);
          }
        },
      });
    });
  const heard = (page: Page) =>
    page.evaluate(() => (globalThis as unknown as { notes: number[] }).notes.length);
  await Promise.all([listen(window), listen(own)]);
  await type(own, JSON.stringify({ event: 'UserPromptSubmit' }));
  await type(own, JSON.stringify({ event: 'StopFailure' }));
  await expect.poll(() => heard(own)).toBe(2);
  expect(await heard(window)).toBe(0);
  // One after the other: until it is seen, the button is still the one of the turn before, and what it sends does not leave.
  const go = own.getByRole('button', { name: 'Continue', exact: true });
  await expect(go).toBeEnabled();
  await type(own, JSON.stringify({ event: 'UserPromptSubmit' }));
  await expect(go).toBeDisabled();
  await type(own, JSON.stringify({ event: 'Interrupt' }));
  await expect(go).toBeEnabled();
  await go.click();
  await expect(rows(own)).toContainText('received ["Continue');

  // From the one of the app, its name brings its window in front. The other project is there, and can write to it.
  await inColumn('Stock tool').click();
  await expect(rows(window)).toContainText('ready');
  await expect(window.getByRole('button', { name: `Message “${name}”` })).toBeVisible();
  await expect(own.getByRole('button', { name: 'Message “Stock tool”' })).toBeVisible();
  await inColumn(name).click();
  await expect(window.getByRole('heading', { name: 'Stock tool', level: 1 })).toBeVisible();

  // Closed, it comes back, and its agent has not moved.
  await own.close();
  await expect(inColumn(name)).not.toContainText('in a window of its own');
  await inColumn(name).click();
  await expect(rows(window)).toContainText('received ["Continue');
  await expect(window.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await type(window, 'said here again');
  await expect(rows(window)).toContainText('received ["said here again"]');

  // Out again, with an agent that draws all over the terminal: its screen is there, and it still has the mouse.
  await type(window, 'draw');
  await expect(rows(window)).toContainText('The booking page is ready');
  const again = app.waitForEvent('window');
  await window.getByRole('button', { name: 'Open in a window of its own' }).click();
  const drawn = rows(await again);
  // As high on a small screen too: what the agent opens has to be in it.
  await (await again).setViewportSize({ width: 1440, height: 900 });
  await expect(drawn).toContainText('12 + const slots');
  const fold = await drawn.locator('div').filter({ hasText: 'click to open them' }).boundingBox();
  // Layers of the terminal lie over its rows.
  await (await again).mouse.click((fold?.x ?? 0) + 60, (fold?.y ?? 0) + 8);
  await expect(drawn).toContainText('books the slot 5');
  // Leaving the app asks once, for the two agents, and closes both windows.
  await app.evaluate(({ app: here, dialog }) => {
    const asked: string[] = [];
    Object.assign(globalThis, { asked });
    Object.assign(dialog, {
      showMessageBox: async (_window: unknown, { detail }: { detail: string }) => {
        asked.push(detail);
        return { response: 1, checkboxChecked: false };
      },
    });
    here.quit();
  });
  await expect
    .poll(() => app.evaluate(() => (globalThis as unknown as { asked: string[] }).asked.length))
    .toBe(1);
  expect(app.windows()).toHaveLength(2);
  await quit(app);
});

for (const theme of ['dark', 'light'] as const)
  test(`the files are read in the app, with what changes in them: ${theme}`, async () => {
    const said = (english: string, french: string) => (theme === 'light' ? french : english);
    const root = test.info().outputPath('work', name);
    const at = (path: string) => join(root, path);
    const git = (...words: string[]) => execFileSync('git', ['-C', root, ...words]);
    const put = async (files: Record<string, string>) => {
      for (const [path, text] of Object.entries(files)) {
        await mkdir(dirname(at(path)), { recursive: true });
        await writeFile(at(path), text);
      }
    };
    const calendar = `import { days } from './days';

/** The slots that are free in a day. */
export function freeIn(day: Day): Slot[] {
  const open = days.get(day.name) ?? [];
  return open.filter((slot) => !slot.isTaken);
}

export const title = '<b>Calendar</b>';
export const most = 12;
`;
    const logo = (color: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><circle cx="60" cy="60" r="40" fill="${color}"/><script>document.documentElement.innerHTML = ''</script></svg>\n`;
    const long = Array.from({ length: 12_000 }, (_, i) => (i % 2 ? '' : `export const day${i} = ${i};`));
    await put({
      'src/calendar.ts': calendar,
      'src/long.ts': `${long.join('\n')}\n`,
      'docs/read.md': '# Read me\n\nHow to **start**.\n',
      'assets/logo.svg': logo('#c2410c'),
      'old.txt': 'An old note\n',
      'runner.mjs': runner,
      '.gitignore': 'out/\n',
      'plan.md': 'The plan\n',
      'out/hidden.txt': 'Not of the project',
    });
    git('init', '-q');
    git('add', '-A');
    git('-c', 'user.name=Ann', '-c', 'user.email=ann@example.com', 'commit', '-qm', 'The base');
    await inBatch(mocked);
    const changed = calendar
      .replace(
        'open.filter((slot) => !slot.isTaken)',
        'open.filter((slot) => !slot.isTaken && slot.at > now())',
      )
      .replace('12', '20');
    await put({
      'src/calendar.ts': changed,
      'src/long.ts': `${long.with(6_000, 'export const other = 1;').join('\n')}\n`,
      'src/i18n/fr.ts': "export const fr = { title: 'Rendez-vous' };\n",
      'assets/logo.svg': logo('#0a7d5a'),
      'config/.env.local': 'KEY=never-shown\n',
    });
    await rm(at('old.txt'));
    const index = git('ls-files', '--stage').toString();

    const { app, window } = await open({ settings: { theme, language: said('en', 'fr') as 'en' } });
    const files = tab(window, said('Files', 'Fichiers'));
    await expect(files).toContainText('6');
    await files.click();
    const list = window.locator('.files-list');
    const row = (words: string) => list.locator('.files-row', { hasText: words });
    await expect(list.locator('.files-row')).toHaveCount(6);
    await expect(row('fr.ts')).toContainText(said('new', 'nouveau'));
    await expect(row('old.txt')).toContainText(said('deleted', 'supprimé'));

    const code = window.locator('.code');
    await row('calendar.ts').click();
    await expect(code.locator('.code-added')).toHaveCount(2);
    await expect(code.locator('.code-removed')).toHaveCount(2);
    // The colors come from a program beside the page, in what came and in what went.
    await expect(code.locator('.code-added .code-is-keyword').first()).toHaveText('return');
    await expect(code.locator('.code-removed .code-is-number')).toHaveText('12');
    await expect(code.locator('.code-is-string', { hasText: '<b>Calendar</b>' })).toBeVisible();
    await picture(window, `files-change-${theme}`);
    await window.getByRole('button', { name: said('The file', 'Le fichier'), exact: true }).click();
    await expect(code.locator('.code-line')).toHaveCount(10);
    await picture(window, `files-file-${theme}`);

    // A long one is there at once, and only what is near of what is seen is drawn.
    const started = Date.now();
    await row('long.ts').click();
    await expect(code).toContainText('day0');
    expect(Date.now() - started).toBeLessThan(3_000 * patience);
    await expect(code.locator('.code-line')).not.toHaveCount(12_000);
    await code.evaluate((one) => one.scrollTo(0, one.scrollHeight));
    await expect(code).toContainText('day11998');
    await window.getByRole('button', { name: said('What changes', 'Ce qui change') }).click();
    await expect(code.locator('.code-added')).toHaveText(/other = 1/);

    // A drawing can be looked at, before and now, and the program that it holds does nothing.
    await row('logo.svg').click();
    await window.getByRole('button', { name: said('The image', 'L’image') }).click();
    const images = window.locator('.files-pictures img');
    await expect(images).toHaveCount(2);
    const width = (one: HTMLImageElement) => one.naturalWidth;
    await expect.poll(() => images.first().evaluate(width)).toBe(240);
    await expect.poll(() => images.last().evaluate(width)).toBe(240);
    await picture(window, `files-image-${theme}`);

    // One that can hold keys is read when they ask for it.
    await row('.env.local').click();
    const read = window.locator('.files-read');
    await expect(read).toContainText(said('may hold keys', 'peut contenir des clés'));
    await expect(read).not.toContainText('never-shown');
    await window.getByRole('button', { name: said('Show it anyway', 'Afficher quand même') }).click();
    await expect(read).toContainText('never-shown');

    // All of them, with the keyboard only.
    await window.getByRole('button', { name: said('All files', 'Tous les fichiers') }).click();
    const tree = window.getByRole('tree');
    await expect(tree).not.toContainText('hidden.txt');
    await tree.locator('[tabindex="0"]').focus();
    await window.keyboard.press('Home');
    const here = window.locator('[role=treeitem]:focus');
    await expect(here).toContainText('.dummy-proof');
    // The folders of what they have read are open.
    for (const step of ['assets', 'logo.svg', 'config', '.env.local', 'docs']) {
      await window.keyboard.press('ArrowDown');
      await expect(here).toContainText(step);
    }
    await window.keyboard.press('ArrowRight');
    await window.keyboard.press('ArrowRight');
    await expect(here).toContainText('read.md');
    await window.keyboard.press('Enter');
    await expect(window.locator('.files-document')).toContainText('How to start.');
    await picture(window, `files-all-${theme}`);
    await list.getByRole('textbox').fill('i18n fr');
    await expect(list.locator('.files-row')).toHaveCount(1);
    await row('fr.ts').click();

    // The agent writes in it: what they read stays, and they ask for the other.
    await expect(code).toContainText('Rendez-vous');
    await put({ 'src/i18n/fr.ts': "export const fr = { title: 'Agenda' };\n" });
    const again = window.getByRole('button', { name: said('Read it again', 'Le relire') });
    await expect(again).toBeVisible();
    await expect(code).toContainText('Rendez-vous');
    await again.click();
    await expect(code).toContainText('Agenda');
    await expect(again).toHaveCount(0);

    // They go on with the agent, on this file.
    await window
      .getByRole('button', { name: said('Talk about it to the agent', 'En parler à l’agent') })
      .click();
    await expect(window.getByRole('textbox', { name: /^Terminal/ })).toBeFocused();
    await expect(window.locator('.xterm-rows')).toContainText('src/i18n/fr.ts');
    // Reading changes nothing, not even in what git keeps for itself. It can only write the dates of the files there again.
    expect(git('ls-files', '--stage').toString()).toBe(index);
    await quit(app);
  });

test('ten thousand files are listed, and the window still answers', async () => {
  const made = await inBatch(mocked);
  for (let folder = 0; folder < 100; folder++) {
    await mkdir(join(made.root, `many/${folder}`), { recursive: true });
    await Promise.all(
      Array.from({ length: 100 }, (_, i) => writeFile(join(made.root, `many/${folder}/${i}.txt`), `${i}\n`)),
    );
  }
  await writeFile(join(made.root, 'heavy.txt'), 'words '.repeat(700_000));
  const { app, window } = await open();
  await tab(window, 'Files').click();
  await window.getByRole('button', { name: 'All files' }).click();
  const list = window.locator('.files-list');
  await expect(list.getByRole('treeitem', { name: 'many' })).toBeVisible();
  // The longest that the page has not answered, while the list is read again and a folder is opened.
  const longest = window.evaluate(
    () =>
      new Promise<number>((done) => {
        let [last, most] = [performance.now(), 0];
        const end = last + 8_000;
        const turn = () => {
          const now = performance.now();
          most = Math.max(most, now - last);
          last = now;
          if (now < end) setTimeout(turn, 10);
          else done(most);
        };
        turn();
      }),
  );
  await list.getByRole('treeitem', { name: 'many' }).click();
  await list.getByRole('treeitem', { name: /^42 / }).click();
  await expect(list.getByText('99.txt')).toBeVisible();
  expect(await longest).toBeLessThan(500 * patience);
  await list.getByRole('textbox').fill('77/33');
  await expect(list.locator('.files-row')).toHaveCount(1);
  await list.getByRole('textbox').fill('heavy');
  await list.locator('.files-row').click();
  await expect(window.locator('.files-read')).toContainText('Too long to be read here: 4.2 MB.');
  await quit(app);
});

test('two hundred boxes scroll without a jolt', async () => {
  const many = Array.from({ length: 200 }, (_, i) =>
    box(`box-${i}`, `The box number ${i}`, `La case ${i}`, { type: 'file', path: `docs/${i}.md` }),
  );
  await project(many);
  const { app, window } = await open();
  const scroll = async () => {
    await tab(window, 'Stages').click();
    await expect(gate(window)).toContainText('0 of 200 boxes proven');
    return window.locator('.gate-boxes').evaluate(async (list) => {
      const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
      let [before, slowest] = [await frame(), 0];
      for (let top = 0; top < list.scrollHeight - list.clientHeight; top += 120) {
        list.scrollTop = top;
        const now = await frame();
        slowest = Math.max(slowest, now - before);
        before = now;
      }
      return slowest;
    });
  };
  // Four frames of a screen at 60 Hz: what a loaded machine takes, and nobody sees as a stop.
  const longest = 67;
  let slowest = await scroll();
  // The machine can stop for something else, once. What the list does by itself, it does each time that it is opened.
  for (let left = 2; slowest >= longest && left > 0; left--) {
    await tab(window, 'Session').click();
    await expect(window.locator('.gate-boxes')).toHaveCount(0);
    slowest = await scroll();
  }
  test.info().annotations.push({ type: 'slowest frame', description: `${slowest.toFixed(1)} ms` });
  expect(slowest).toBeLessThan(longest);
  await expect(gate(window).getByText('The box number 199', { exact: true })).toBeInViewport();
  await quit(app);
});

test('all of it is done from the keyboard, and each state has a word', async () => {
  const made = await inBatch(mocked);
  await prove(made, { batch }, 'plan');
  await prove(made, { batch }, 'lint');
  await waive(made, { batch }, 'captures', 'Later');
  const { app, window } = await open();
  await expect(window.getByRole('textbox', { name: /^Terminal of the agent/ })).toBeFocused();
  // There, Tab belongs to the agent.
  await window.keyboard.press('Shift+F6');
  await expect(tab(window, 'Session')).toBeFocused();
  await window.keyboard.press('ArrowRight');
  await expect(tab(window, 'Stages')).toBeFocused();
  await window.keyboard.press('Enter');
  await expect(gate(window)).toContainText('Batch checklist');
  await window.keyboard.press('Tab');
  await expect(window.locator('.gates-stages').getByRole('button', { name: /Kickoff/ })).toBeFocused();
  for (let i = 0; i < 5; i++) await window.keyboard.press('Tab');
  await expect(gate(window).getByRole('button', { name: /Batch acceptance tests/ })).toBeFocused();
  await window.keyboard.press('Enter');
  await expect(window.getByRole('group', { name: 'The proof' })).toContainText('Nothing was tried yet');
  const states = await gate(window).locator('.box .unseen').allTextContents();
  expect(states).toEqual([
    'Not proven yet',
    'Proven',
    'Not proven yet',
    'Waiting for you',
    'Failed',
    'Waiting for you',
    'Waived',
  ]);
  await quit(app);
});

test('the header says which parts of the plugin have answered', async () => {
  const { root } = await project([brief]);
  // The ones of an agent that was there before say nothing of this one.
  const before = ['start', 'SessionStart', 'server'].map((one) =>
    JSON.stringify({ event: `session/${one}` }),
  );
  await writeFile(join(root, '.dummy-proof/journal.jsonl'), `${before.join('\n')}\n`);
  const { app, window } = await open();
  const connections = window.locator('.project-connections summary');
  await expect(connections).toHaveText('Connections 0 of 2');
  const tell = async (step: object) => {
    await window.keyboard.type(JSON.stringify(step));
    await window.keyboard.press('Enter');
  };
  await tell({ event: 'SessionStart', with: { source: 'startup' } });
  await expect(connections).toHaveText('Connections 1 of 2');
  await tell({ call: 'state' });
  await expect(connections).toHaveText('Connections 2 of 2');
  await expect(connections).toHaveClass(/chip-ok/);
  // What they are is said to the keyboard too.
  await connections.press('Enter');
  const said = window.locator('.project-connections p');
  await expect(said).toBeVisible();
  // It is over the rest, and leaves it as soon as the person goes on elsewhere.
  await window.getByRole('tab', { name: 'Stages' }).click();
  await expect(said).toBeHidden();
  await connections.click();
  await expect(said).toBeVisible();
  await connections.press('Escape');
  await expect(said).toBeHidden();
  await window.getByRole('tab', { name: 'Session' }).click();
  await connections.click();
  await window.locator('.xterm-helper-textarea').focus();
  await expect(said).toBeHidden();
  await window.keyboard.type('bye');
  await window.keyboard.press('Enter');
  await expect(window.getByRole('button', { name: 'Resume' })).toBeVisible();
  await expect(connections).toHaveCount(0);
  await quit(app);
});
