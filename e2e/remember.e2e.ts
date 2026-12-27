import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProject } from '@dummy-proof/engine';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { parse } from 'yaml';
import type { Settings } from '../packages/app/electron/api.ts';
import { launch, quit } from './app.ts';

// What the person says once, and that holds from then on.

const label = { en: 'The brief', fr: 'Le brief' };
const checklist = [{ id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } } as const];

/** A project whose starter kit is there, with an agent that waits for a message. */
async function open(settings: Settings): Promise<{ app: ElectronApplication; window: Page; path: string }> {
  const data = test.info().outputPath('data');
  const path = test.info().outputPath('work', 'clinic');
  await mkdir(path, { recursive: true });
  await mkdir(data, { recursive: true });
  await createProject(path, { documents: 'local', checklist });
  const at = (name: string) => join(path, '.dummy-proof', name);
  const move = async (from: string, to: string, before: string, after: string) =>
    writeFile(at(to), (await readFile(at(from), 'utf8')).replace(before, after));
  await move('state.json', 'state.json', '"stage": 0', '"stage": 1');
  await move('stages/0.yaml', 'stages/1.yaml', 'stage: 0', 'stage: 1');
  await writeFile(join(path, 'CLAUDE.md'), '# Clinic\n\nBookings for clinics.\n');
  const known = [{ path, name: 'clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data, 'projects.json'), JSON.stringify(known));
  const app = await launch(data, { settings });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await window.getByRole('navigation').getByRole('button', { name: 'clinic' }).first().click();
  await expect(window.locator('.xterm-rows')).toContainText('ready');
  await say(window, { event: 'SessionStart', with: { source: 'startup' } }, { event: 'Interrupt' });
  await expect(window.locator('.xterm-rows')).toContainText('told');
  return { app, window, path };
}

async function say(window: Page, ...steps: object[]): Promise<void> {
  await window.locator('.xterm-helper-textarea').focus();
  for (const step of steps) {
    await window.keyboard.insertText(JSON.stringify(step));
    await window.keyboard.press('Enter');
  }
}

/** The agent takes the message that the app typed, does this, and stops. */
const hear = (window: Page, ...steps: object[]): Promise<void> =>
  say(window, { event: 'UserPromptSubmit' }, ...steps, { event: 'Interrupt' });

/** The pickers of the system give this file. */
const pick = (app: ElectronApplication, file: string) =>
  app.evaluate(({ dialog }, file) => {
    Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [file] }) });
  }, file);

const remarkIn = async (path: string): Promise<string> =>
  (await readFile(join(path, '.dummy-proof/person.jsonl'), 'utf8'))
    .split('\n')
    .flatMap((line) => (line ? [JSON.parse(line)] : []))
    .findLast(({ act }) => act === 'remark')?.request;

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`what the person wants kept is a rule once they have read it in its file: ${theme}`, async () => {
    test.skip(process.platform === 'win32', 'The launcher of the plugin is a script of the other systems');
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const { app, window, path } = await open({ theme, language });
    const page = window.locator('dp-remember-page');
    const shot = (name: string) =>
      window.screenshot({ path: test.info().outputPath(`${name}-${theme}.png`), scale: 'css' });
    const press = (english: string, french: string) =>
      page.getByRole('button', { name: said(english, french), exact: true }).click();
    const remember = window.getByRole('button', { name: said('Remember this', 'Retiens ça') });
    const terminal = window.locator('.xterm-rows');

    // For this project, with a box.
    await remember.click();
    await expect(page.getByRole('heading')).toBeFocused();
    await expect(
      page.getByRole('radio', { name: said('For all my projects', 'Pour tous mes projets') }),
    ).toBeDisabled();
    const remark = said(
      'I told you, never translate the signature',
      'Je te l’ai dit, ne traduis jamais la signature',
    );
    await page.getByRole('textbox').fill(remark);
    await shot('remember');
    await press('Keep', 'Garder');
    await expect(terminal).toContainText(said('Keep this as a rule', 'Retiens ceci comme une règle'));
    const rule = said('The signature is never translated.', 'La signature n’est jamais traduite.');
    const box = {
      id: 'signature',
      label: { en: 'The signature is not translated', fr: 'La signature n’est pas traduite' },
      command: ['node', 'tools/signature.mjs'],
      prints: '^[1-9]\\d* files, 0 wrong$',
    };
    const input = { remark: await remarkIn(path), rule, boxes: [box] };
    await hear(window, { call: 'rule_propose', input });
    const banner = window.locator('dp-waiting-banner');
    await expect(banner).toContainText(said('a rule to read', 'une règle à lire'));
    expect(await readFile(join(path, 'CLAUDE.md'), 'utf8')).toBe('# Clinic\n\nBookings for clinics.\n');
    await banner.getByRole('button', { name: said('Read the rule', 'Lire la règle') }).click();
    await expect(page.locator('.line-added', { hasText: rule })).toHaveText(`+ - ${rule}`);
    await expect(page).toContainText('node tools/signature.mjs');
    await shot('rule');
    await press('Write the rule', 'Écrire la règle');
    await expect(page.getByRole('status')).toHaveText(
      said(
        'The rule is written in CLAUDE.md, at line 7.',
        'La règle est écrite dans CLAUDE.md, à la ligne 7.',
      ),
    );
    await shot('written');
    expect((await readFile(join(path, 'CLAUDE.md'), 'utf8')).split('\n')[6]).toBe(`- ${rule}`);
    const pack = parse(await readFile(join(path, '.dummy-proof/pack/batch.yaml'), 'utf8'));
    expect(pack.boxes).toMatchObject([
      { id: 'signature', expects: { type: 'command', command: box.command } },
    ]);
    await press('Back', 'Retour');
    // The agent is told at once. They have read it: they are not asked again for the same command.
    await expect(terminal).toContainText(said('I keep the rule', 'Je garde la règle'));
    await expect(banner).toBeHidden();
    await hear(window);

    // For all their projects, in the document that they name.
    const own = test.info().outputPath('my-rules.md');
    await writeFile(own, '# Mine\n');
    await pick(app, own);
    await remember.click();
    await press('Choose the document of my rules', 'Choisir le document de mes règles');
    await expect(
      page.getByRole('radio', { name: said('For all my projects', 'Pour tous mes projets') }),
    ).toBeChecked();
    await expect(page).toContainText('my-rules.md');
    await page.getByRole('textbox').fill('Short');
    await press('Keep', 'Garder');
    await expect(page).toBeHidden();
    await expect(terminal).toContainText(
      said('for all my projects: “Short”', 'pour tous mes projets : « Short »'),
    );
    await hear(window, {
      call: 'rule_propose',
      input: { remark: await remarkIn(path), rule: 'Be short.', boxes: [] },
    });
    await banner.getByRole('button', { name: said('Read the rule', 'Lire la règle') }).click();
    await press('Do not keep it', 'Ne pas la garder');
    await expect(page).toBeHidden();
    await expect(terminal).toContainText(said('I do not keep the rule', 'Je ne garde pas la règle'));
    await expect(banner).toBeHidden();
    expect(await readFile(own, 'utf8')).toBe('# Mine\n');
    await quit(app);
  });
}
