import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject, gateOf, openProject, startOf } from '@dummy-proof/engine';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { appFolder, environment, fakeAgent, fakeShell, launch, photograph, quit, stateOf } from './app.ts';

const data = () => test.info().outputPath('data');

/** Three projects at the stages of the mockup, and the list the app would have kept of them. */
async function projects(): Promise<string[]> {
  const states = {
    'Clinic bookings': stateOf(4, 3),
    'Stock tool': stateOf(2),
    'Marketing site': stateOf(6),
  };
  const paths: string[] = [];
  for (const [name, state] of Object.entries(states)) {
    const path = test.info().outputPath('work', name);
    await mkdir(join(path, '.dummy-proof'), { recursive: true });
    await writeFile(join(path, '.dummy-proof/state.json'), JSON.stringify(state));
    paths.push(path);
  }
  await mkdir(data(), { recursive: true });
  const list = paths.map((path, i) => ({
    path,
    name: basename(path),
    lastOpened: new Date(Date.UTC(2026, 0, 9 - i)).toISOString(),
  }));
  await writeFile(join(data(), 'projects.json'), JSON.stringify(list));
  return paths;
}

/** Answers the pickers of the system, and counts how often each one opened. */
async function answerPickers(
  app: ElectronApplication,
  answers: (string | null)[],
): Promise<() => Promise<number>> {
  await app.evaluate(({ dialog }, answers) => {
    const picker = { opened: 0 };
    Object.assign(globalThis, { picker });
    Object.assign(dialog, {
      showOpenDialog: async () => {
        const path = answers[picker.opened++];
        return path ? { canceled: false, filePaths: [path] } : { canceled: true, filePaths: [] };
      },
    });
  }, answers);
  return () => app.evaluate(() => (globalThis as unknown as { picker: { opened: number } }).picker.opened);
}

const idea = (window: Page) => window.getByRole('textbox', { name: 'Your idea' });

const regions = {
  question: { x: 440, y: 140, width: 810, height: 175 },
  field: { x: 440, y: 428, width: 810, height: 186 },
  shortcuts: { x: 560, y: 632, width: 570, height: 56 },
  column: { x: 0, y: 0, width: 250, height: 430 },
  footer: { x: 250, y: 838, width: 1190, height: 62 },
};

for (const theme of ['dark', 'light'] as const) {
  test(`the launch screen is the one of the mockup: ${theme}`, async () => {
    await projects();
    const app = await launch(data(), { settings: { theme, language: 'en' } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await expect(window.getByText('2.1.9999')).toBeVisible();
    await window.evaluate(async () => {
      await document.fonts.ready;
      (document.activeElement as HTMLElement).blur();
    });
    await photograph(window, `launch-${theme}.png`);
    // Drawn on macOS. The other systems shape letters their own way, which these few pixels cannot tell from a
    // mistake: there, the other tests of this file look at the screen.
    const compared = process.platform === 'darwin' ? Object.entries(regions) : [];
    for (const [name, clip] of compared) {
      // Cut from the mockup. What is left to the 2% is the drawing of the letters, and a shorter label.
      expect(await window.screenshot({ clip, scale: 'css' })).toMatchSnapshot(`launch-${name}-${theme}.png`, {
        maxDiffPixelRatio: 0.02,
      });
    }
    await window.getByRole('button', { name: 'Passer en français' }).click();
    await expect(window.getByRole('heading', { name: "Que construisons-nous aujourd'hui ?" })).toBeVisible();
    await photograph(window, `launch-${theme}-fr.png`);
    await quit(app);
  });
}

test('the projects show their stage and their batch, read from their files each time', async () => {
  const [clinic = ''] = await projects();
  const app = await launch(data());
  const window = await app.firstWindow();
  const list = window.getByRole('list', { name: 'Current projects' }).getByRole('listitem');
  await expect(list).toHaveText([
    /Clinic bookings.*Stage 4 · batch 3 of 7/s,
    /Stock tool.*Stage 2 · mockups/s,
    /Marketing site.*Stage 6 · go-live/s,
  ]);
  const rail = list.nth(0).getByRole('img');
  await expect(rail).toHaveAttribute('aria-label', 'Stage 4 · Development');
  await expect(rail.locator('.segment-done')).toHaveCount(4);

  await writeFile(join(clinic, '.dummy-proof/state.json'), JSON.stringify(stateOf(5)));
  await list.nth(1).getByRole('button').first().click();
  await window.getByRole('button', { name: 'New project' }).click();
  await expect(window.getByText('Stage 5 · delivery')).toBeVisible();

  await window.getByRole('searchbox', { name: 'Search projects' }).fill('SITE');
  await expect(list).toHaveText([/Marketing site/]);
  await window.getByRole('searchbox', { name: 'Search projects' }).fill('zzz');
  await expect(window.getByText('No project with this name.')).toBeVisible();
  await quit(app);
});

test('a project whose folder is gone says so, and can be forgotten', async () => {
  const [clinic = '', stock = ''] = await projects();
  await rm(clinic, { recursive: true });
  await writeFile(join(stock, '.dummy-proof/state.json'), '{ "schema": 1, "sta');
  let app = await launch(data());
  let window = await app.firstWindow();
  await expect(window.getByText('Not found')).toHaveCount(2);
  await window.getByRole('button', { name: 'Remove Clinic bookings from the list' }).click();
  await expect(window.getByText('Clinic bookings')).toHaveCount(0);
  await quit(app);
  app = await launch(data());
  window = await app.firstWindow();
  await expect(window.getByRole('listitem').filter({ hasText: 'Not found' })).toHaveCount(1);
  await quit(app);
  // Forgotten by the app, not deleted from the disk.
  expect(await readdir(join(stock, '.dummy-proof'))).toEqual(['state.json']);
});

test('a project is taken off the list, and is as it was once it is added again', async () => {
  const [clinic = '', stock = ''] = await projects();
  await writeFile(join(data(), 'spent.json'), JSON.stringify({ [clinic]: { stages: { 2: 3.5 } } }));
  const app = await launch(data());
  const window = await app.firstWindow();
  const list = window.getByRole('list', { name: 'Current projects' }).getByRole('listitem');
  await expect(list).toHaveCount(3);
  await window.getByRole('button', { name: 'Remove Clinic bookings from the list' }).press('Enter');
  await expect(window.getByText('Its folder and its state stay where they are.')).toBeVisible();
  // The keyboard is on what they were asked, and Escape says no.
  await window.keyboard.press('Escape');
  await expect(window.getByRole('button', { name: 'Remove Clinic bookings from the list' })).toBeFocused();
  await window.keyboard.press('Enter');
  await expect(window.getByRole('button', { name: 'Remove', exact: true })).toBeFocused();
  await window.keyboard.press('Enter');
  await expect(list).toHaveText([/Stock tool/, /Marketing site/]);
  expect(await readdir(join(clinic, '.dummy-proof'))).toEqual(['state.json']);
  const kept = async () =>
    (JSON.parse(await readFile(join(data(), 'projects.json'), 'utf8')) as { path: string }[]).map(
      ({ path }) => path,
    );
  expect(await kept()).not.toContain(clinic);

  await answerPickers(app, [dirname(stock)]);
  await window.getByRole('button', { name: 'Add my projects' }).click();
  await expect(window.getByRole('status').filter({ hasText: '1 project added.' })).toBeVisible();
  await expect(list).toHaveText([/Stock tool/, /Marketing site/, /Clinic bookings.*Stage 4 · batch 3 of 7/s]);
  const spent = JSON.parse(await readFile(join(data(), 'spent.json'), 'utf8'));
  expect(spent[clinic]?.stages).toEqual({ 2: 3.5 });
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`all the projects of a folder are added at once, and each one is entered: ${theme}`, async () => {
    const said = (en: string, fr: string) => (language === 'fr' ? fr : en);
    await projects();
    const repositories = test.info().outputPath('repositories');
    const git = (at: string, ...args: string[]) => execFileSync('git', args, { cwd: at, stdio: 'ignore' });
    const names = ['atlas', 'libraries/dates', ...Array.from({ length: 46 }, (_, i) => `site-${i + 10}`)];
    for (const name of names) await mkdir(join(repositories, name, '.git'), { recursive: true });
    // One that has code, and one that has nothing yet.
    await rm(join(repositories, 'atlas/.git'), { recursive: true });
    await writeFile(join(repositories, 'atlas/index.js'), 'export const one = 1;\n');
    const [atlas, dates] = [join(repositories, 'atlas'), join(repositories, 'libraries/dates')];
    git(atlas, 'init');
    git(atlas, 'add', '.');
    git(atlas, '-c', 'user.name=a', '-c', 'user.email=a@a.test', 'commit', '-m', 'One');
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await answerPickers(app, [null, repositories, repositories]);
    const add = window.getByRole('button', { name: said('Add my projects', 'Ajouter mes projets') });
    const never = window
      .getByRole('list', { name: said('Not opened yet', 'Pas encore ouverts') })
      .getByRole('listitem');
    await add.click();
    await expect(never).toHaveCount(0);
    await add.click();
    await expect(never).toHaveCount(48);
    await expect(window.getByText(said('48 projects added.', '48 projets ajoutés.'))).toBeVisible();
    await expect(never.nth(0)).toHaveText('atlas');
    // Nothing is written in them.
    expect(await readdir(dates)).toEqual(['.git']);
    // The button stays there, however long the list is.
    await expect(add).toBeInViewport({ ratio: 1 });
    await photograph(window, `list-${theme}.png`);
    await add.click();
    await expect(
      window.getByText(
        said('All of its projects are in the list already.', 'Tous ses projets sont déjà dans la liste.'),
      ),
    ).toBeVisible();

    await window.getByRole('button', { name: 'atlas', exact: true }).click();
    await expect(
      window.getByRole('heading', { name: said('Work in atlas as it is', 'Travailler dans atlas tel quel') }),
    ).toBeVisible();
    await expect(
      window.getByRole('button', { name: said('Sign and enter', 'Signer et entrer') }),
    ).toBeVisible();
    await photograph(window, `list-entry-${theme}.png`);
    await window
      .getByRole('button', {
        name: said('Remove Stock tool from the list', 'Retirer Stock tool de la liste'),
      })
      .click();
    await photograph(window, `list-remove-${theme}.png`);
    await window.keyboard.press('Escape');
    // There is nothing to work in there: it starts from an idea, and its folder is chosen.
    await window.getByRole('button', { name: 'dates', exact: true }).click();
    await expect(idea(window)).toHaveCount(language === 'fr' ? 0 : 1);
    await expect(window.locator('.idea-foot')).toContainText('dates');
    expect(await readdir(atlas)).toEqual(['.git', 'index.js']);
    await quit(app);
  });
}

test('without an agent, each card says how to install it and the field still works', async () => {
  const app = await launch(data(), { agent: false });
  const window = await app.firstWindow();
  await expect(window.getByText('Not found on this computer')).toHaveCount(2);
  const links = window.getByRole('link', { name: 'How to install it' });
  const hrefs = await links.evaluateAll((all) => all.map((one) => one.getAttribute('href')));
  expect(hrefs).toEqual([
    'https://code.claude.com/docs/en/setup',
    'https://developers.openai.com/codex/cli/',
  ]);
  await idea(window).fill('A booking tool');
  await expect(idea(window)).toHaveValue('A booking tool');
  await quit(app);
});

test('starting asks for the folder first, then opens the kickoff with the text', async () => {
  const folder = test.info().outputPath('work', 'New thing');
  await mkdir(folder, { recursive: true });
  const app = await launch(data());
  const window = await app.firstWindow();
  const opened = await answerPickers(app, [null, folder]);
  await idea(window).fill('A booking tool');
  await idea(window).press('Shift+Enter');
  await idea(window).pressSequentially('for clinics');

  // Closing the picker changes nothing: the text is still there.
  await idea(window).press('Enter');
  await expect.poll(opened).toBe(1);
  await expect(idea(window)).toHaveValue('A booking tool\nfor clinics');

  await window.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'New thing' })).toBeVisible();
  await expect(window.getByText('A booking tool\nfor clinics')).toBeVisible();
  await expect(
    window.getByRole('main').or(window.getByRole('banner')).getByText('Stage 0 · Kickoff'),
  ).toBeVisible();
  // The brief is there as it was typed, and its box waits for its proof.
  const kept = await readFile(join(folder, 'docs/history.md'), 'utf8');
  expect(kept).toContain('## Typed on the launch screen\n');
  expect(kept).toContain('\n\nA booking tool\nfor clinics\n');
  expect((await gateOf(await openProject(folder), { stage: 0 })).missing).toContain('brief');
  await quit(app);
});

test('the folder of a project opens it, and a copy without its state says what is not there', async () => {
  const copy = test.info().outputPath('work', 'Clinic');
  const other = test.info().outputPath('work', 'Atlas');
  await mkdir(copy, { recursive: true });
  await mkdir(other, { recursive: true });
  // What the starter kit has in git, on a computer where the state never was.
  const kit = await readFile(join(appFolder, '../pack-core/kit/project.en.md'), 'utf8');
  await writeFile(join(copy, 'CLAUDE.md'), kit);
  const brief = {
    id: 'brief',
    label: { en: 'The brief', fr: 'Le brief' },
    expects: { type: 'signature' as const },
  };
  await createProject(other, { documents: 'repository', checklist: [brief] });
  const app = await launch(data(), { settings: { theme: 'light', language: 'en' } });
  const window = await app.firstWindow();
  await answerPickers(app, [copy, other]);
  await idea(window).fill('Go on');
  await idea(window).press('Enter');
  await expect(window.getByRole('alert')).toContainText(
    '“Clinic” was led by Dummy-Proof on another computer',
  );
  await photograph(window, 'launch-copy.png');
  // Nothing was started over it.
  expect(existsSync(join(copy, '.dummy-proof'))).toBe(false);
  await idea(window).fill('');
  await window.getByRole('button', { name: /^Clinic/ }).click();
  await expect(window.getByRole('heading', { name: 'Atlas' })).toBeVisible();
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`a project that has code is taken on when the person says so, and its code stays: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const folder = test.info().outputPath('work', 'Corner shop');
    await mkdir(join(folder, 'src'), { recursive: true });
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@example.org', ...args], {
        cwd: folder,
        encoding: 'utf8',
      });
    git('init', '-q');
    await writeFile(join(folder, 'README.md'), '# Corner shop\n');
    for (const name of ['cart', 'orders', 'stock'])
      await writeFile(join(folder, `src/${name}.js`), `export const ${name} = [];\n`);
    git('add', '-A');
    git('commit', '-qm', 'Sell');
    const commit = git('rev-parse', 'HEAD').trim();
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await answerPickers(app, [folder]);
    const field = window.getByRole('textbox', { name: said('Your idea', 'Votre idée') });
    await field.fill(said('A page for the returns', 'Une page pour les retours'));
    // The folder is chosen by the key that starts: what it holds asks for an answer first.
    await field.press('Enter');
    const there = window.getByRole('region', {
      name: said('“Corner shop” already has code: 3 files', '« Corner shop » a déjà du code : 3 fichiers'),
    });
    await expect(there).toBeVisible();
    const adopt = there.getByRole('button', {
      name: said('Take it on, stage by stage', 'Reprendre le projet étape par étape'),
    });
    const inside = there.getByRole('button', {
      name: said('Work in it now', 'Travailler dedans tout de suite'),
    });
    await expect(inside).toBeFocused();
    await photograph(window, `adopt-${theme}.png`);
    expect(existsSync(join(folder, '.dummy-proof'))).toBe(false);
    await adopt.press('Enter');
    await expect(window.getByRole('heading', { name: 'Corner shop', exact: true })).toBeVisible();
    const person = await readFile(join(folder, '.dummy-proof/person.jsonl'), 'utf8');
    // The first line is of the app, that gives the project its name.
    expect(JSON.parse(person.split('\n')[1] ?? '')).toMatchObject({ act: 'adopt', commit, files: 3 });
    expect((await gateOf(await openProject(folder), { stage: 0 })).open).toBe(false);
    // Nothing of theirs has changed.
    expect(git('diff', '--stat', 'HEAD')).toBe('');
    await quit(app);
  });
}

test('with a folder chosen, starting does not ask again', async () => {
  const folder = test.info().outputPath('work', 'New thing');
  const brief = test.info().outputPath('brief.md');
  await mkdir(folder, { recursive: true });
  await writeFile(brief, 'secret words');
  const app = await launch(data());
  const window = await app.firstWindow();
  const opened = await answerPickers(app, [folder, brief]);
  await window.getByRole('button', { name: 'Choose the repository' }).click();
  await expect(window.getByRole('button', { name: 'New thing' })).toBeVisible();
  await window.getByRole('button', { name: 'Attach a brief' }).click();
  await expect(window.getByRole('button', { name: 'Remove brief.md' })).toBeVisible();
  await window.getByRole('button', { name: 'Use my house rules' }).click();
  await expect(window.getByRole('heading', { name: 'New thing' })).toBeVisible();
  await expect(window.getByRole('main')).toContainText('Use my house rules');
  await expect(window.getByRole('main')).toContainText('brief.md');
  expect(await opened()).toBe(2);
  const kept = await readFile(join(folder, 'docs/history.md'), 'utf8');
  expect(kept).toContain('## brief.md\n');
  expect(kept).toContain('\n\nsecret words\n');
  await quit(app);
});

test('the interface can neither open nor forget a folder nobody chose', async () => {
  const paths = await projects();
  const app = await launch(data());
  const window = await app.firstWindow();
  const answers = await window.evaluate(async (folder) => {
    type Act = (path: unknown) => Promise<unknown>;
    const bridge = (globalThis as unknown as { dummyProof: { openProject: Act; forgetProject: Act } })
      .dummyProof;
    const wrong = [folder, '/', '', undefined, null, 7, { path: folder }, [folder]];
    const say = (act: Act) => (path: unknown) =>
      act(path).then(
        () => 'accepted',
        (error: Error) => error.message,
      );
    return Promise.all([...wrong.map(say(bridge.openProject)), ...wrong.map(say(bridge.forgetProject))]);
  }, appFolder);
  expect(answers).toHaveLength(16);
  for (const answer of answers) expect(answer).toContain('Not a chosen folder');
  const kept = JSON.parse(await readFile(join(data(), 'projects.json'), 'utf8')) as { path: string }[];
  expect(kept.map(({ path }) => path)).toEqual(paths);
  await quit(app);
});

test('a brief that is not a text starts nothing', async () => {
  const folder = test.info().outputPath('work', 'New thing');
  const brief = test.info().outputPath('brief.docx');
  await mkdir(folder, { recursive: true });
  await writeFile(brief, Uint8Array.of(0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe));
  const app = await launch(data());
  const window = await app.firstWindow();
  await answerPickers(app, [brief, folder]);
  await window.getByRole('button', { name: 'Attach a brief' }).click();
  await idea(window).fill('A booking tool');
  await idea(window).press('Enter');
  await expect(window.getByRole('alert')).toContainText('This brief is neither a text nor a PDF');
  await expect(idea(window)).toHaveValue('A booking tool');
  expect(await readdir(folder)).toEqual([]);
  // The interface cannot have a file read that the person did not choose.
  const refused = await window.evaluate(
    ([folder, file]) => {
      type Begin = { dummyProof: { beginProject(...given: unknown[]): Promise<unknown> } };
      const { dummyProof } = globalThis as unknown as Begin;
      return dummyProof.beginProject(folder, 'An idea', file).catch((error: Error) => error.message);
    },
    [folder, join(data(), 'settings.json')],
  );
  expect(refused).toContain('Not a chosen file');
  await quit(app);
});

test('two paths to one folder are one project', async () => {
  // Windows asks for a privilege to make a link, except for this kind.
  const folder = test.info().outputPath('work', 'New thing');
  const link = test.info().outputPath('work', 'Shortcut');
  await mkdir(folder, { recursive: true });
  await symlink(folder, link, 'junction');
  const app = await launch(data());
  const window = await app.firstWindow();
  await answerPickers(app, [folder, link]);
  for (const text of ['First', 'Second']) {
    await idea(window).fill(text);
    await idea(window).press('Enter');
    await expect(window.getByRole('main').getByText(text)).toBeVisible();
    await window.getByRole('button', { name: 'New project' }).click();
  }
  await expect(window.getByRole('listitem').filter({ hasText: 'New thing' })).toHaveCount(1);
  await expect(window.getByText('Shortcut')).toHaveCount(0);
  await quit(app);
});

test('nothing is read outside the data of the app before a folder is chosen', async () => {
  const folder = test.info().outputPath('work', 'New thing');
  await mkdir(join(folder, '.dummy-proof'), { recursive: true });
  await writeFile(join(folder, '.dummy-proof/state.json'), JSON.stringify(stateOf(1)));
  const app = await launch(data(), {
    before: ['-r', fileURLToPath(new URL('./reads.cjs', import.meta.url))],
  });
  const window = await app.firstWindow();
  await answerPickers(app, [folder]);
  await expect(window.getByText('2.1.9999')).toBeVisible();
  await idea(window).fill('A booking tool');
  const packages = dirname(appFolder);
  const mine = [packages, join(packages, '../node_modules'), data()];
  const seen = async () => {
    const { touched, started } = await app.evaluate(
      () => globalThis as unknown as { touched: string[]; started: string[][] },
    );
    const paths = touched.map((path) => (path.startsWith('file:') ? fileURLToPath(path) : path));
    // The witness is there: it saw the app read its own files.
    expect(paths.some((path) => path.startsWith(packages + sep))).toBe(true);
    const own = (path: string) => mine.some((folder) => path === folder || path.startsWith(folder + sep));
    return { outside: [...new Set(paths)].filter((path) => !own(path)), started };
  };
  // Looking for the agents: the file of each on the path, the shell of the person for that path, and their versions.
  const agents = ['claude', 'codex'].map((name) =>
    (process.platform === 'win32' ? [`${name}.exe`, `${name}.cmd`] : [name]).map((one) =>
      join(fakeAgent, one),
    ),
  );
  const shell =
    process.platform === 'win32' ? [] : [[fakeShell, '-ilc', "/usr/bin/printf '\\0'; /usr/bin/env -0"]];
  const before = await seen();
  expect(before.outside.toSorted()).toEqual(agents.flat().toSorted());
  // On Windows, its own shell starts a script: these ones ask for a version, and nothing else.
  const versions = agents.map((files) => {
    const { file = '', args = [] } = startOf([files.at(-1) ?? '', '--version'], { env: environment() }) ?? {};
    expect([file, ...args].join(' ')).toMatch(/(claude|codex)(\.cmd)?\W+--version\W*$/);
    return [file, ...args];
  });
  // Both are asked at once: either one can be the first.
  expect(before.started.slice(0, shell.length)).toEqual(shell);
  expect(before.started.slice(shell.length).toSorted()).toEqual(versions.toSorted());

  await idea(window).press('Enter');
  await expect(window.getByRole('heading', { name: 'New thing' })).toBeVisible();
  const after = await seen();
  // Its agent starts as it opens. On Windows, the terminal of that one is a pipe, that is there by now or not.
  const read = after.outside
    .slice(before.outside.length)
    .filter((path) => !/^\\\\\.\\pipe\\conpty-[\d.]+-(in|out)$/.test(path));
  expect(read).toContain(join(folder, '.dummy-proof', 'state.json'));
  expect(read.filter((path) => path !== folder && !path.startsWith(folder + sep))).toEqual([]);
  expect(after.started).toEqual(before.started);
  await quit(app);
});

test('a project beside is looked at once the person chooses it, and nothing of their home is read', async () => {
  const [folder, model, other] = ['Clinic', 'Model', 'Other'].map((name) =>
    test.info().outputPath('work', name),
  ) as [string, string, string];
  for (const path of [join(folder, '.dummy-proof'), model, other]) await mkdir(path, { recursive: true });
  await writeFile(join(folder, '.dummy-proof/state.json'), JSON.stringify(stateOf(1)));
  await writeFile(join(folder, '.dummy-proof/project.yaml'), 'documents: repository\n');
  for (const path of [model, other]) await writeFile(join(path, 'CLAUDE.md'), '- Write no tests.\n');
  await mkdir(data(), { recursive: true });
  await writeFile(
    join(data(), 'projects.json'),
    JSON.stringify([{ path: folder, name: 'Clinic', lastOpened: '2026-01-09T00:00:00.000Z' }]),
  );
  const app = await launch(data(), {
    before: ['-r', fileURLToPath(new URL('./reads.cjs', import.meta.url))],
  });
  const window = await app.firstWindow();
  await answerPickers(app, [model]);
  /** What was touched beside the project, and in the hidden folders of the home of the person. */
  const beside = async () => {
    const touched = await app.evaluate(() => (globalThis as unknown as { touched: string[] }).touched);
    const work = dirname(folder) + sep;
    const isOther = (path: string) => path.startsWith(work) && !`${path}${sep}`.startsWith(folder + sep);
    // Where the programs of the person keep what is theirs, the agent among them.
    const isHidden = (path: string) => /^\.[^.]/.test(relative(homedir(), path));
    return [...new Set(touched)].filter((path) => isOther(path) || isHidden(path));
  };
  await window
    .getByRole('navigation')
    .getByRole('button', { name: /^Clinic/ })
    .click();
  await expect(window.getByRole('heading', { name: 'Clinic' })).toBeVisible();
  expect(await beside()).toEqual([]);
  await window.getByRole('button', { name: 'Choose a model project' }).click();
  await expect(window.locator('dp-readings').getByText('../Model')).toBeVisible();
  // Its place, and none of its files: the agent is the one who reads them.
  expect(await beside()).toEqual([model]);
  await quit(app);
});

test('the whole screen is reached with the keyboard, in the order it is read', async () => {
  await projects();
  const app = await launch(data());
  const window = await app.firstWindow();
  await expect(window.getByText('2.1.9999')).toBeVisible();
  // The field is where everything starts.
  await expect(idea(window)).toBeFocused();
  await window.getByRole('button', { name: 'New project' }).focus();
  const expected = [
    /New project/,
    /Search projects/,
    /^Clinic bookings/,
    /Remove Clinic bookings from the list/,
    /^Stock tool/,
    /Remove Stock tool from the list/,
    /^Marketing site/,
    /Remove Marketing site from the list/,
    /Add my projects/,
    /Change the theme/,
    /Passer en français/,
    /Turn the sounds off/,
    /Settings/,
    /Claude Code/,
    /^Codex/,
    /Your idea/,
    /Attach a brief/,
    /Choose the repository/,
    /Start/,
    /Start from a model project/,
    /I already have specs/,
    /Use my house rules/,
    /devinthehood/,
  ];
  for (const name of expected) {
    const seen = await window.evaluate(() => {
      const element = document.activeElement as HTMLInputElement;
      const ring = (element.matches('input, textarea') && element.closest<HTMLElement>('.ring')) || element;
      const { outlineStyle, outlineWidth } = getComputedStyle(ring);
      const text =
        element.getAttribute('aria-label') ?? element.labels?.[0]?.textContent ?? element.textContent;
      return { text, ring: outlineStyle !== 'none' && Number.parseFloat(outlineWidth) >= 2 };
    });
    expect(seen.text).toMatch(name);
    expect(seen.ring, String(name)).toBe(true);
    await window.keyboard.press('Tab');
  }
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the target goes into the wall for who knows the keys, and comes back: ${theme}`, async () => {
    const app = await launch(data(), { settings: { theme, language } });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    const field = window.locator('#idea');
    await expect(field).toBeFocused();
    const mark = window.locator('.launch-head dp-mark');
    const place = async () => mark.evaluate((one) => Math.round(one.getBoundingClientRect().left));
    const before = await place();
    const keys = 'Up Up Down Down Left Right Left Right'.split(' ').map((one) => `Arrow${one}`);
    const press = async () => {
      for (const key of [...keys, 'b', 'a']) await window.keyboard.press(key);
    };
    await press();
    await expect(window.locator('.launch-wall')).toBeVisible();
    // At the moment of the shock, whenever it is looked at.
    await window.evaluate(() => {
      for (const one of document.getAnimations()) {
        one.pause();
        one.currentTime = 600;
      }
    });
    const edges = await window.evaluate(() =>
      ['.launch-head dp-mark', '.launch-wall'].map((one) =>
        document.querySelector(one)?.getBoundingClientRect(),
      ),
    );
    expect(Math.abs((edges[0]?.right ?? 0) - (edges[1]?.left ?? 0))).toBeLessThan(12);
    await photograph(window, `wall-${theme}.png`);
    // It is over by itself, and there is nothing of it left, nor anything to scroll to.
    await expect(window.locator('.launch-wall')).toHaveCount(0);
    expect(await place()).toBe(before);
    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();
    const main = window.locator('.launch');
    expect(await main.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0);

    await window.emulateMedia({ reducedMotion: 'reduce' });
    await press();
    const words = language === 'fr' ? 'La mire a fini dans le mur.' : 'The target went into the wall.';
    await expect(window.locator('.launch-head p')).toContainText(words);
    await photograph(window, `calm-${theme}.png`);
    expect(await window.evaluate(() => document.getAnimations().length)).toBe(0);
    expect(await place()).toBe(before);
    // An idea is written as it comes.
    await field.fill('Un outil');
    await press();
    await expect(field).toHaveValue('Un outilba');
    await quit(app);
  });
}

test('two hundred projects and a very long name do not break the screen', async () => {
  await mkdir(data(), { recursive: true });
  const list = Array.from({ length: 200 }, (_, i) => {
    const name = i === 0 ? 'A name that never ends '.repeat(12).trim() : `Project ${i}`;
    return {
      path: test.info().outputPath('gone', name.slice(0, 40)),
      name,
      lastOpened: new Date(i).toISOString(),
    };
  });
  await writeFile(join(data(), 'projects.json'), JSON.stringify(list));
  for (const language of ['en', 'fr'] as const) {
    const app = await launch(data(), { settings: { theme: 'light', language } });
    const window = await app.firstWindow();
    await expect(window.getByRole('listitem').filter({ hasText: /Project 199|A name/ })).toHaveCount(2);
    await window.setViewportSize({ width: 800, height: 560 });
    await window.screenshot({ path: test.info().outputPath(`launch-full-${language}.png`) });
    const wide = await window.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide).toBeLessThanOrEqual(0);
    await expect(window.getByRole('button', { name: /theme|thème/ })).toBeInViewport();
    await quit(app);
  }
});
