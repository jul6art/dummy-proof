import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openProject, readState } from '@dummy-proof/engine';
import { expect, test } from '@playwright/test';
import { launch, photograph, quit } from './app.ts';
import { clinic } from './clinic.ts';
import { patience } from './patience.ts';
import { allFromHere, folderOfItsOwn, neverBlocked } from './whole.ts';

const soon = { timeout: 60_000 * patience };
/** What the agent does by itself from one end of a batch to the other. */
const later = { timeout: 150_000 * patience };

/** A project of one sentence, whose person says nothing more. */
async function begun(settings: { theme: 'dark' | 'light'; language: 'en' | 'fr' }) {
  const work = await folderOfItsOwn();
  const { root, server, own } = await clinic(work, { isAnswered: false });
  const app = await launch(test.info().outputPath('data'), {
    settings,
    env: { DUMMY_PROOF_FAKE_AGENT_OWN: own, DUMMY_PROOF_PACE: 'goes' },
    network: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  window.setDefaultTimeout(10_000 * patience);
  await app.evaluate(({ dialog }, picked) => {
    Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [picked] }) });
  }, root);
  const idea = window.getByRole('textbox', { name: settings.language === 'en' ? 'Your idea' : 'Votre idée' });
  await idea.fill('Patients book a slot, without a phone.');
  await idea.press('Enter');
  // The folder is a project once the app has written it.
  await expect.poll(() => existsSync(join(root, '.dummy-proof/state.json')), soon).toBe(true);
  const state = async () => readState(await openProject(root));
  return { app, window, root, server, state };
}

const signaturesOf = async (root: string): Promise<string[]> =>
  (await readFile(join(root, '.dummy-proof/person.jsonl'), 'utf8'))
    .split('\n')
    .filter((line) => line.includes('"act":"sign"'));

test('a project of one sentence goes on by itself when nobody answers, up to what leaves the computer', async () => {
  test.setTimeout(360_000 * patience);
  const { app, window, root, server, state } = await begun({ theme: 'dark', language: 'en' });
  // It is said where they look, and the button leads to it.
  const banner = window.locator('dp-waiting-banner');
  await expect(banner).toContainText('Waiting for you: your agreement', soon);
  expect((await state()).stage).toBe(3);
  await photograph(window, 'agreement.png');
  await banner.getByRole('button', { name: 'Take me there' }).click();
  const act = window.locator('dp-waiting-card button');
  await expect(act).toBeFocused();
  await act.press('Enter');
  await expect
    .poll(async () => (await state()).batches.filter(({ status }) => status === 'done').length, later)
    .toBe(2);
  await expect.poll(async () => (await state()).stage, soon).toBe(6);
  // Its documents, its code and its record are there, and nothing is out of this computer.
  for (const file of ['LICENSE', 'docs/specs.md', 'docs/adr/0002-booking.md', 'src/booking.js'])
    expect(existsSync(join(root, file)), file).toBe(true);
  expect(existsSync(server)).toBe(false);
  expect(execFileSync('git', ['remote'], { cwd: root, encoding: 'utf8' })).toBe('');
  expect(await signaturesOf(root)).toEqual([]);
  await neverBlocked(root);
  await allFromHere(root);

  // What was decided without them, and that they can change.
  const card = window.locator('dp-without-card');
  await expect(card).toContainText('choices made without you');
  await photograph(window, 'session.png');
  await card.getByRole('button', { name: 'See and change' }).click();
  const list = window.locator('dp-without-page');
  await expect(list).toContainText('Can a patient cancel by themselves?');
  await photograph(window, 'without.png');
  // They change one, in their words: the agent is told, and nothing of it is theirs before.
  await list.getByRole('button', { name: 'Change: Can a patient cancel by themselves?' }).click();
  await list.getByRole('radio', { name: 'No', exact: true }).check();
  await photograph(window, 'change.png');
  await list.getByRole('button', { name: 'Save my choice' }).click();
  await expect(list.getByRole('button', { name: 'Save my choice' })).toBeHidden();
  await expect(list).not.toContainText('Can a patient cancel by themselves?');
  // They sign what they have read, once for all.
  await list.getByRole('button', { name: 'Sign all the stages that are over' }).click();
  await expect.poll(async () => signaturesOf(root), soon).toHaveLength(6);
  await expect(list).not.toContainText('nobody signed it');
  await list.getByRole('switch', { name: 'Wait for my word' }).check();
  await list.getByRole('button', { name: 'Back to the session' }).click();
  await expect(card).toContainText('waits for your word at each step');
  await quit(app);
});

test('what went on without the person is told, changed and signed in French too', async () => {
  test.setTimeout(120_000 * patience);
  const { app, window, root, state } = await begun({ theme: 'light', language: 'fr' });
  await expect.poll(async () => (await state()).stage, soon).toBe(3);
  const banner = window.locator('dp-waiting-banner');
  await expect(banner).toContainText('Vous attend : votre accord', soon);
  await window.getByRole('button', { name: 'Voir et changer' }).click();
  const list = window.locator('dp-without-page');
  await expect(list.locator('.ask').first()).toBeVisible();
  await photograph(window, 'sans-vous.png');
  // Another one that they want in their words, kept beside what was decided.
  await list
    .getByRole('button', { name: /^Changer : L'allure de/ })
    .first()
    .click();
  await list.getByRole('textbox', { name: 'Ce que vous voulez à la place' }).fill('Une seule colonne');
  await list.getByRole('button', { name: 'Enregistrer mon choix' }).click();
  await expect(list).toContainText('Vous voulez : Une seule colonne');
  await window.getByRole('tab', { name: 'Étapes' }).click();
  const stages = window.locator('dp-stages-panel');
  await stages.getByRole('button', { name: /Accueil/ }).click();
  await expect(stages).toContainText('Finie, pas signée');
  await photograph(window, 'etapes.png');
  await stages.getByRole('button', { name: 'Signer cette étape' }).click();
  await expect.poll(async () => signaturesOf(root), soon).toHaveLength(1);
  await quit(app);
});
