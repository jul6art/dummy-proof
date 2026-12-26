import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProject } from '@dummy-proof/engine';
import { expect, type Page, test } from '@playwright/test';
import { launch, quit } from './app.ts';

const data = () => test.info().outputPath('data');
const card = (window: Page) => window.locator('dp-pack-card');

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
  expect(Object.keys(JSON.parse(await readFile(join(data(), 'packs.json'), 'utf8')))).toEqual([root]);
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
