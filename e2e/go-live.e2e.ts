import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProject, identityOf, openProject, readPack } from '@dummy-proof/engine';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { Settings } from '../packages/app/electron/api.ts';
import { appFolder, launch, photograph, quit } from './app.ts';
import { patience } from './patience.ts';

// The go-live, that the person passes with one press, and the number on the icon of the app.

/** A project that has just come to its go-live, with the boxes of the pack that comes with the app. */
async function open(settings: Partial<Settings>) {
  const [data, root] = [test.info().outputPath('data'), test.info().outputPath('clinic')];
  for (const folder of [data, root]) await mkdir(folder, { recursive: true });
  const { stages } = await readPack(join(appFolder, '../pack-core'));
  const checklist = (stages[6] ?? []).filter(({ id }) => id !== 'nothing-online');
  await createProject(root, { documents: 'repository', checklist });
  const at = (name: string) => join(root, '.dummy-proof', name);
  const gate = await readFile(at('stages/0.yaml'), 'utf8');
  await rename(at('stages/0.yaml'), at('stages/6.yaml'));
  await writeFile(at('stages/6.yaml'), gate.replace('stage: 0', 'stage: 6'));
  const state = await readFile(at('state.json'), 'utf8');
  await writeFile(at('state.json'), state.replace('"stage": 0', '"stage": 6'));
  const known = [{ path: root, name: 'clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data, 'projects.json'), JSON.stringify(known));
  const app = await launch(data, { settings });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await window.getByRole('navigation').getByRole('button', { name: 'clinic' }).first().click();
  await expect(window.locator('.xterm-rows')).toContainText('ready');
  const stage = async () => JSON.parse(await readFile(at('state.json'), 'utf8')).stage;
  const online = async () => (await identityOf(await openProject(root))).values.goesOnline;
  return { app, window, stage, online };
}

async function say(window: Page, step: object): Promise<void> {
  await window.locator('.xterm-helper-textarea').focus();
  await window.keyboard.insertText(JSON.stringify(step));
  await window.keyboard.press('Enter');
}

/** Windows has an image there, that nothing reads back. */
const isRead = process.platform !== 'win32';
const onIcon = (app: ElectronApplication) => app.evaluate(({ app }) => app.getBadgeCount());

for (const [theme, language] of [
  ['dark', 'fr'],
  ['light', 'en'],
] as const) {
  test(`the person passes the go-live from the keyboard, with one press and a word of it: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const { app, window, stage, online } = await open({ theme, language });
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    const gate = window.locator('.gate');
    await expect(gate).toContainText(said('The domain answers', 'Le domaine répond'));
    const skip = gate.getByRole('button', { name: said('Skip the go-live', 'Passer la mise en ligne') });
    await photograph(window, `go-live-${theme}.png`);
    await skip.focus();
    await window.keyboard.press('Enter');
    await expect(gate).toContainText(said('Nothing goes online from here', "Rien n'est mis en ligne d'ici"));
    await photograph(window, `go-live-sure-${theme}.png`);
    await gate.getByRole('button', { name: said('Skip it', 'La passer') }).press('Enter');
    await expect.poll(stage, { timeout: 15_000 * patience }).toBe(7);
    expect(await online()).toBe('no');
    await expect(gate).toContainText(said('The project card is written', 'La fiche du projet est produite'));
    await photograph(window, `go-live-passed-${theme}.png`);
    await quit(app);
  });

  test(`the agent asks first, and one answer passes the go-live, with its number on the icon: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const { app, window, stage, online } = await open({ theme, language });
    // What it has for them to sign already.
    const before = isRead ? await onIcon(app) : 0;
    await say(window, { event: 'SessionStart', with: { source: 'startup' } });
    await expect(window.locator('.xterm-rows')).toContainText(/What\s*is\s*written\s*now/);
    await say(window, { event: 'UserPromptSubmit' });
    const text = said('Do we put it online together now?', 'On met le projet en ligne ensemble ?');
    const why = said('It is a site', "C'est un site");
    const question = { text, options: ['yes', 'no'], recommended: 'yes', why, field: 'goesOnline', language };
    await say(window, { call: 'ask', input: { questions: [question] } });
    const banner = window.locator('dp-waiting-banner');
    await expect(banner).toContainText(text);
    if (isRead) await expect.poll(() => onIcon(app)).toBeGreaterThan(before);
    await photograph(window, `go-live-asked-${theme}.png`);
    await banner.getByRole('button', { name: said('No, or I see to it', "Non, ou je m'en occupe") }).click();
    await expect.poll(stage, { timeout: 15_000 * patience }).toBe(7);
    expect(await online()).toBe('no');
    if (isRead) await expect.poll(() => onIcon(app)).toBe(0);
    await quit(app);
  });
}

test('a project taken off the list closes the window it had, and is not counted on the icon any more', async () => {
  const { app, window } = await open({ theme: 'dark', language: 'en' });
  await say(window, { event: 'SessionStart', with: { source: 'startup' } });
  await expect(window.locator('.xterm-rows')).toContainText(/What\s*is\s*written\s*now/);
  await say(window, { event: 'UserPromptSubmit' });
  const question = { text: 'Which hour do we open at?', options: ['8', '9'], recommended: '9', why: 'Usual' };
  await say(window, { call: 'ask', input: { questions: [question] } });
  await expect(window.locator('dp-waiting-banner')).toContainText('Which hour do we open at?');
  if (isRead) await expect.poll(() => onIcon(app)).toBeGreaterThan(0);
  const opening = app.waitForEvent('window');
  await window.getByRole('button', { name: 'Open in a window of its own' }).click();
  const own = await opening;
  await expect(own.getByRole('heading', { name: 'clinic', level: 1 })).toBeVisible();
  await window.getByRole('button', { name: 'Remove clinic from the list' }).click();
  await window.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(() => own.isClosed()).toBe(true);
  await expect(window.getByRole('navigation').getByRole('button', { name: /^clinic/ })).toHaveCount(0);
  if (isRead) await expect.poll(() => onIcon(app)).toBe(0);
  await quit(app);
});
