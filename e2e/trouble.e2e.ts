import { appendFile, chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  createProject,
  openProject,
  proposeDefect,
  type Question,
  readPack,
  rulingsOf,
} from '@dummy-proof/engine';
import { expect, test } from '@playwright/test';
import { launch, photograph, quit } from './app.ts';
import { patience } from './patience.ts';
import { folderOfItsOwn } from './whole.ts';

const soon = { timeout: 30_000 * patience };
const core = fileURLToPath(new URL('../packages/pack-core', import.meta.url));
const name: Question = {
  text: 'What is it called?',
  options: ['Clinic', 'Slots', 'Booking'],
  recommended: 'Clinic',
  why: 'The brief says so',
};

/** A project at its start, whose agent is in its terminal, and that waits for the person. */
async function opened(settings: { theme: 'dark' | 'light'; language: 'en' | 'fr' }) {
  const work = await folderOfItsOwn();
  const root = join(work, 'secret-clinic');
  await mkdir(root);
  const { stages } = await readPack(core);
  const project = await createProject(root, { documents: 'repository', checklist: stages[0] ?? [] });
  const data = test.info().outputPath('data');
  await mkdir(data, { recursive: true });
  const known = [{ path: root, name: 'secret-clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data, 'projects.json'), JSON.stringify(known));
  const app = await launch(data, { settings });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  window.setDefaultTimeout(10_000 * patience);
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    Object.assign(shell, { openExternal: async (url: string) => void opened.push(url) });
  });
  await window.getByRole('button', { name: /^secret-clinic/ }).click();
  await expect(window.locator('dp-session-panel')).toBeVisible(soon);
  const pages = () => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
  return { app, window, work, root, project, pages };
}

test('what the person did and the app could not do is kept, and done as soon as it can', async () => {
  test.setTimeout(120_000 * patience);
  test.skip(process.platform === 'win32', 'A file that nobody can write is another thing there');
  const { app, window, root, project } = await opened({ theme: 'dark', language: 'en' });
  // A sentence where the packs go, and a file that cannot be written for now.
  await appendFile(join(root, '.dummy-proof/project.yaml'), 'packs:\n  - a small site\n  - light\n');
  const rulings = join(root, '.dummy-proof/rulings.jsonl');
  await writeFile(rulings, '', { flag: 'a' });
  await chmod(rulings, 0o444);
  await ask(project, [name]);
  await window.locator('dp-waiting-banner').getByRole('button', { name: 'Answer' }).click();
  const page = window.locator('dp-questions-page');
  await page.getByRole('radio', { name: 'Slots' }).check();
  await page.getByRole('button', { name: 'Record the rulings' }).click();
  await expect(page.getByRole('alert')).toContainText('It is kept');
  await page.getByRole('button', { name: 'Back to the session' }).click();
  await expect(window.getByText('Something that you did is kept')).toBeVisible();
  await expect(window.getByRole('alert')).toHaveCount(0);
  await expect(window.locator('dp-identity-panel .identity-row').first()).toBeVisible();
  await photograph(window, 'kept.png');
  await chmod(rulings, 0o644);
  // Something moves in the project: it is done, without another gesture.
  await appendFile(join(root, '.dummy-proof/questions.jsonl'), '\n');
  await expect.poll(async () => (await rulingsOf(await openProject(root))).length, soon).toBe(1);
  await expect(window.getByText('Something that you did is kept')).toBeHidden(soon);
  expect(await readFile(join(root, '.dummy-proof/project.yaml'), 'utf8')).not.toContain('a small site');
  expect((await stat(rulings)).size).toBeGreaterThan(0);
  await window.getByRole('button', { name: 'See and change' }).click();
  await expect(window.locator('dp-without-page')).toContainText('It held a small site, light.');
  await photograph(window, 'put-right.png');
  await quit(app);
});

for (const { language, theme, words } of [
  {
    language: 'en',
    theme: 'light',
    words: { open: 'Read it', send: 'Open the page on GitHub', field: 'What was expected', back: 'Back' },
  },
  {
    language: 'fr',
    theme: 'dark',
    words: {
      open: 'Le lire',
      send: 'Ouvrir la page sur GitHub',
      field: 'Ce qui était attendu',
      back: 'Retour',
    },
  },
] as const)
  test(`a defect of the app is read, corrected and sent by the person alone: ${language}`, async () => {
    test.setTimeout(120_000 * patience);
    const { app, window, root, project, pages } = await opened({ theme, language });
    await proposeDefect(project, {
      title: 'An answer is not recorded',
      area: 'Questions and quick buttons',
      happened: `Nothing is written in ${root}/.dummy-proof/rulings.jsonl`,
      expected: 'It is written',
      steps: '1. Ask a question\n2. Answer it',
      stage: 'Stage 0',
    });
    const banner = window.locator('.banner', { hasText: 'Dummy-Proof' });
    await expect(banner).toBeVisible(soon);
    await photograph(window, `defect-banner-${language}.png`);
    // All of it with the keyboard.
    const open = banner.getByRole('button', { name: words.open });
    await open.focus();
    await open.press('Enter');
    const page = window.locator('dp-defect-page');
    await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
    await expect(page).toContainText('Dummy-Proof 0.');
    await page.getByRole('textbox', { name: words.field }).fill('My own words');
    await photograph(window, `defect-${language}.png`);
    expect(await pages()).toEqual([]);
    const send = page.getByRole('button', { name: words.send });
    await send.focus();
    await send.press('Enter');
    await expect(page.getByRole('status')).toBeVisible();
    const [address = '', ...others] = await pages();
    expect(others).toEqual([]);
    const { origin, pathname, searchParams } = new URL(address);
    expect(`${origin}${pathname}`).toBe('https://github.com/jul6art/dummy-proof/issues/new');
    expect(searchParams.get('expected')).toBe('My own words');
    expect(searchParams.get('actual')).toBe('Nothing is written in <project>/.dummy-proof/rulings.jsonl');
    expect(address).not.toContain('secret-clinic');
    await page.getByRole('button', { name: words.back, exact: true }).click();
    await expect(banner).toBeHidden(soon);
    await quit(app);
  });
