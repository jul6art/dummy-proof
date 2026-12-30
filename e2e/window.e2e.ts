import { spawn } from 'node:child_process';
import { cp, mkdir, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { delimiter, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { agentsOn, appFolder, electronPath, environment, fakeAgent, launch } from './app.ts';
import { patience } from './patience.ts';

test('the app opens its window and closes it', async () => {
  const app = await launch(test.info().outputPath('data'));
  const window = await app.firstWindow();
  await expect(window.getByRole('heading', { name: 'What are we building today?' })).toBeVisible();

  const closed = app.waitForEvent('close');
  await window.close();
  // On every system, the app ends with its last window.
  await closed;
});

test('started once more, the app comes forward, and nothing else is opened', async () => {
  const data = test.info().outputPath('data');
  const app = await launch(data);
  const window = await app.firstWindow();
  await expect(window.getByRole('heading', { name: 'What are we building today?' })).toBeVisible();
  const isMinimized = () =>
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((one) => one.isMinimized()));
  // A window that is still coming to the screen can stay there: it is asked until it goes.
  const minimize = async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.minimize());
    return isMinimized();
  };
  await expect.poll(minimize).toEqual([true]);
  const kept = async () => {
    const names = ['settings.json', 'alerts.json', 'person.key'];
    return Promise.all(names.map(async (name) => (await stat(join(data, name))).mtimeMs));
  };
  const before = await kept();
  const args = ['--use-mock-keychain', appFolder, `--user-data-dir=${data}`];
  const again = spawn(electronPath, args, { env: environment(), stdio: 'ignore' });
  expect(await new Promise((done) => again.on('close', done))).toBe(0);
  // The one that was open, and it alone.
  await expect.poll(isMinimized).toEqual([false]);
  expect(await kept()).toEqual(before);
  await app.close();
});

test('the only agent the app sees is the fake one', async () => {
  const app = await launch(test.info().outputPath('data'));
  const path = await app.evaluate(() => process.env.PATH ?? '');
  expect(agentsOn(path)).toEqual([fakeAgent]);
  await app.close();
});

test('a real agent installed on the machine is taken off the path', async () => {
  const installed = test.info().outputPath('installed');
  await mkdir(installed, { recursive: true });
  for (const name of ['claude', 'claude.exe']) await writeFile(join(installed, name), '');
  const kept = test.info().outputPath('kept');
  const { PATH = '' } = environment({ Path: [installed, kept].join(delimiter) });
  expect(PATH.split(delimiter)).toEqual([fakeAgent, kept]);
});

test('the app cannot reach the network', async () => {
  // A server that answers, on this machine: the test says the same thing with and without a connection.
  const server = createServer((_, response) => response.end('reached'));
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const app = await launch(test.info().outputPath('data'));
  try {
    const { port } = server.address() as AddressInfo;
    const answer = await app.evaluate(
      ({ net }, url) =>
        net.fetch(url).then(
          (response) => response.text(),
          (error: Error) => error.message,
        ),
      `http://127.0.0.1:${port}/`,
    );
    expect(answer).toBe('net::ERR_NAME_NOT_RESOLVED');
  } finally {
    await app.close();
    server.close();
  }
});

/** A copy of the built app in another folder, whole or without its interface. */
async function copyApp(folder: string, parts: string[]): Promise<string> {
  const copy = test.info().outputPath(folder);
  for (const part of ['package.json', ...parts]) {
    await cp(join(appFolder, part), join(copy, part), { recursive: true });
  }
  // Beside the app when it is packaged, at the root of the repository here.
  const modules = join(copy, 'node_modules');
  for (const part of ['package.json', 'dist']) {
    await cp(join(appFolder, '../engine', part), join(modules, '@dummy-proof/engine', part), {
      recursive: true,
    });
  }
  for (const name of ['node-pty', 'yaml']) {
    await cp(join(appFolder, '../../node_modules', name), join(modules, name), { recursive: true });
  }
  return copy;
}

test('an app that cannot show its interface says so and ends', async () => {
  // A machine at work on something else starts it slowly, and that is no error of the app.
  test.setTimeout(30_000 * patience);
  const broken = await copyApp('app', ['dist/electron']);
  const args = ['--use-mock-keychain', broken, `--user-data-dir=${test.info().outputPath('data')}`];
  // In a group of its own: when it does not end, nothing of what it started stays.
  const child = spawn(electronPath, args, { env: environment(), detached: process.platform !== 'win32' });
  let stderr = '';
  child.stderr.on('data', (data) => (stderr += data));
  const code = await new Promise((done) => {
    const late = setTimeout(() => {
      if (process.platform === 'win32') child.kill();
      else if (child.pid) process.kill(-child.pid, 'SIGKILL');
    }, 20_000);
    child.on('close', (code) => {
      clearTimeout(late);
      done(code);
    });
  });
  expect(stderr).toContain('index.html');
  expect(code).toBe(1);
});

test('the app opens from a folder with any name', async () => {
  const app = await launch(test.info().outputPath('data'), {
    folder: await copyApp("100% a[b #1 d'été", ['dist']),
  });
  await expect(
    (await app.firstWindow()).getByRole('heading', { name: 'What are we building today?' }),
  ).toBeVisible();
  await app.close();
});

test('an interface that cannot start says so, in both languages', async () => {
  const app = await launch(test.info().outputPath('data'));
  const window = await app.firstWindow();
  await expect(window.getByRole('heading', { name: 'What are we building today?' })).toBeVisible();
  await app.evaluate(({ BrowserWindow, ipcMain }) => {
    ipcMain.removeHandler('settings:read');
    BrowserWindow.getAllWindows()[0]?.reload();
  });
  await expect(window.getByRole('alert')).toContainText('Dummy-Proof could not start.');
  await expect(window.getByRole('alert')).toContainText("Dummy-Proof n'a pas pu démarrer.");
  await expect(window.getByRole('alert')).toContainText('settings:read');
  await app.close();
});
