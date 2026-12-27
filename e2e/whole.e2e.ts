import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from '@playwright/test';
import { appFolder, launch, quit } from './app.ts';
import { clinic, lead } from './clinic.ts';
import { Person } from './whole.ts';

const left: string[] = [];
test.afterEach(async () => {
  for (const folder of left.splice(0)) await rm(folder, { recursive: true, force: true });
});

test('a project goes from an empty folder to its end, by the person and the agent alone', async () => {
  test.setTimeout(240_000);
  test.skip(process.platform === 'win32', 'The launcher of the plugin is a script of the other systems');
  // Out of this repository, which it would be a part of.
  const work = await realpath(await mkdtemp(join(tmpdir(), 'whole-')));
  left.push(work);
  const { root, server, own } = await clinic(work);
  const app = await launch(test.info().outputPath('data'), {
    settings: { theme: 'dark', language: 'en' },
    env: { DUMMY_PROOF_FAKE_AGENT_OWN: own },
    // The product is on this computer: it is the only thing that is reached.
    network: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  // What does not come says so soon.
  window.setDefaultTimeout(10_000);
  /** What they pick in the window of the system. */
  const pick = (path: string) =>
    app.evaluate(({ dialog }, picked) => {
      Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [picked] }) });
    }, path);
  await pick(root);
  await window.getByRole('textbox', { name: 'Your idea' }).fill('Patients book a slot, without a phone.');
  await window.getByRole('textbox', { name: 'Your idea' }).press('Enter');
  const image = join(appFolder, '../../assets/brand/png/logo-1024.png');
  await lead(await Person.at(window, 'en'), { root, server, join: () => pick(image) });
  await quit(app);
});
