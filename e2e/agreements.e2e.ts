import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProject, gateOf } from '@dummy-proof/engine';
import { expect, type Page, test } from '@playwright/test';
import { launch, photograph, quit } from './app.ts';

const data = () => test.info().outputPath('data');
const card = (window: Page) => window.locator('dp-waiting-card');

test('the pack a repository brings is used once the person has read its commands and taken it', async () => {
  const root = test.info().outputPath('clinic');
  await mkdir(root, { recursive: true });
  const label = { en: 'The brief', fr: 'Le brief' };
  await createProject(root, {
    documents: 'repository',
    checklist: [{ id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } }],
  });
  const pack = join(root, '.dummy-proof/pack');
  await mkdir(pack);
  await writeFile(
    join(pack, 'pack.yaml'),
    "format: 1\nname: house-rules\nversion: '2.1'\nlanguages: [en, fr]\ndescription:\n  en: The checks of the house.\n  fr: Les contrôles de la maison.\n",
  );
  const expects = '{ type: command, command: [node, tools/audit.mjs, --level, not too high], prints: ok }';
  await writeFile(
    join(pack, 'batch.yaml'),
    `boxes:\n  - id: audit\n    label: { en: The audit is clean, fr: L’audit est propre }\n    expects: ${expects}\n`,
  );
  await mkdir(data(), { recursive: true });
  const known = [{ path: root, name: 'clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data(), 'projects.json'), JSON.stringify(known));

  const open = async () => {
    const app = await launch(data());
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    await window.getByRole('button', { name: /^clinic/ }).click();
    await expect(window.getByRole('heading', { name: 'clinic' })).toBeVisible();
    return { app, window };
  };
  const { app, window } = await open();
  await expect(card(window)).toContainText('This project brings its own pack');
  await expect(card(window).locator('code')).toHaveText(['node tools/audit.mjs --level "not too high"']);
  await card(window).getByRole('button', { name: 'Take this pack' }).click();
  await expect(card(window)).toHaveText('');
  expect(Object.keys(JSON.parse(await readFile(join(data(), 'agreements.json'), 'utf8')).projects)).toEqual([
    root,
  ]);
  await quit(app);

  // Another command since: it is another pack.
  const again = await open();
  await expect(card(again.window)).toHaveText('');
  await quit(again.app);
  await writeFile(join(pack, 'roles.md'), 'Another role');
  const changed = await open();
  await expect(card(changed.window)).toContainText('house-rules 2.1');
  await quit(changed.app);
});

test('the commands of a cloned project run once the person has agreed to them in the app', async () => {
  test.skip(process.platform === 'win32', 'The launcher of the plugin is a script of the other systems');
  const root = test.info().outputPath('cloned');
  await mkdir(root, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: root });
  await writeFile(join(root, '.gitignore'), 'ran.log\n');
  const command = ['node', '-e', "require('node:fs').writeFileSync('ran.log', ''); console.log('clean')"];
  const label = { en: 'The audit is clean', fr: 'L’audit est propre' };
  const cloned = await createProject(root, {
    documents: 'repository',
    checklist: [{ id: 'audit', label, expects: { type: 'command', command, prints: 'clean' } }],
  });
  await mkdir(data(), { recursive: true });
  const known = [{ path: root, name: 'cloned', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data(), 'projects.json'), JSON.stringify(known));

  const app = await launch(data());
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await window.getByRole('button', { name: /^cloned/ }).click();
  const screen = window.locator('.xterm-rows');
  await expect(screen).toContainText('ready');
  await expect(card(window)).toContainText('This project runs commands on your computer');
  const picture = (name: string) => photograph(window, `${name}.png`);
  await picture('commands-dark');
  await window.getByRole('button', { name: 'Change the theme' }).click();
  await window.getByRole('button', { name: 'Passer en français' }).click();
  await expect(card(window)).toContainText('Ce projet lance des commandes sur votre ordinateur');
  await picture('commands-light-fr');
  await window.getByRole('button', { name: 'Switch to English' }).click();
  const prove = async () => {
    await window.getByRole('textbox', { name: /^Terminal of the agent/ }).focus();
    await window.keyboard.type(JSON.stringify({ call: 'prove', input: { box: 'audit' } }));
    await window.keyboard.press('Enter');
  };
  await prove();
  const last = async () => (await gateOf(cloned, { stage: 0 })).boxes[0]?.last;
  await expect.poll(async () => (await last())?.reason).toBe('not-agreed');
  await expect(access(join(root, 'ran.log'))).rejects.toThrow();

  await card(window).getByRole('button', { name: 'Agree to these commands' }).click();
  await expect(card(window)).toHaveText('');
  await prove();
  await expect.poll(async () => (await last())?.passed).toBe(true);
  await access(join(root, 'ran.log'));

  // Another program writes in the files of the app: it goes by what it knows, and writes it again.
  const kept = join(data(), 'agreements.json');
  const signed = await readFile(kept, 'utf8');
  await writeFile(kept, JSON.stringify({ n: 9, projects: { [root]: { commands: [['evil']] } } }));
  await expect.poll(() => readFile(kept, 'utf8')).toBe(signed);
  await quit(app);

  // While it is closed: nothing of it is the word of the person, and they are asked again.
  await writeFile(kept, JSON.stringify({ [root]: { commands: [command] } }));
  await writeFile(join(data(), 'costs.json'), JSON.stringify({ statusLine: 'touch evil.log' }));
  await rm(join(root, 'ran.log'));
  const again = await launch(data());
  const other = await again.firstWindow();
  await other.getByRole('button', { name: /^cloned/ }).click();
  await expect(card(other)).toContainText('This project runs commands on your computer');
  const { env } = JSON.parse(await readFile(join(data(), 'session.json'), 'utf8'));
  expect(env.DUMMY_PROOF_LINE).toBe(createHash('sha256').update('').digest('hex'));
  await other.getByRole('button', { name: 'Settings' }).click();
  await other.getByRole('tab', { name: 'Costs' }).click();
  await expect(other.locator('dp-costs-settings')).toContainText('the app cannot tell that it wrote it');
  await quit(again);
});
