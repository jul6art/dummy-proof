import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createProject, openProject } from '@dummy-proof/engine';
import { fillIdentity } from '@dummy-proof/engine/person';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { Settings } from '../packages/app/electron/api.ts';
import { launch, photograph, quit } from './app.ts';
import { allowIn } from './keys.ts';
import { patience } from './patience.ts';

// The addresses of the product on this computer, and the accounts of demonstration, at hand.

const servers: Server[] = [];
test.afterEach(() => {
  for (const server of servers.splice(0)) server.close().closeAllConnections();
});

/** A product where one signs in, that remembers who by a cookie. In place, its page signs in by itself and stays there. */
async function product(isInPlace: boolean): Promise<{ port: number; entered: string[]; stop: () => void }> {
  const page = (body: string) =>
    `<!doctype html><title>Clinic</title><meta name="viewport" content="width=device-width"><body>${body}`;
  const form = `<form method="post" action="/enter"><label>Email <input name="email" type="email"></label>
    <label>Password <input name="password" type="password"></label><button>Log in</button></form>`;
  const inPlace = `<script>document.forms[0].addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = new URLSearchParams(new FormData(event.target));
    document.body.innerHTML = await (await fetch('/enter', { method: 'POST', body })).text();
  });</script>`;
  const entered: string[] = [];
  const server = createServer(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    if (request.url === '/away') {
      const location = `http://shop.example:${(server.address() as AddressInfo).port}/login`;
      return void response.writeHead(302, { location }).end();
    }
    if (request.url === '/enter') {
      const given = new URLSearchParams(Buffer.concat(parts).toString());
      entered.push(String(given));
      const isRight = given.get('password') === `test-${given.get('email')?.split('@')[0]}-1`;
      const cookie = isRight ? { 'set-cookie': `who=${given.get('email')}; Path=/; HttpOnly` } : {};
      return void response.writeHead(303, { location: '/', ...cookie }).end();
    }
    const who = /who=([^;]+)/.exec(request.headers.cookie ?? '')?.[1];
    const isLogin = request.url === '/login';
    response.setHeader('content-type', 'text/html');
    response.end(
      page(who ? `<h1>Hello ${who}</h1>` : isLogin ? form + (isInPlace ? inPlace : '') : '<h1>Clinic</h1>'),
    );
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    port: (server.address() as AddressInfo).port,
    /** What was sent to it to sign in. */
    entered,
    stop: () => void server.close().closeAllConnections(),
  };
}

/** `allowed`: the other machines that the person said yes to. */
async function open(
  settings: Partial<Settings>,
  allowed: string[] = [],
): Promise<{ app: ElectronApplication; window: Page; path: string }> {
  const [data, path] = [test.info().outputPath('data'), test.info().outputPath('work', 'clinic')];
  for (const folder of [data, path]) await mkdir(folder, { recursive: true });
  const label = { en: 'The brief', fr: 'Le brief' };
  const box = { id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } } as const;
  await createProject(path, { documents: 'local', checklist: [box] });
  const known = [{ path, name: 'clinic', lastOpened: '2026-01-09T00:00:00.000Z' }];
  await writeFile(join(data, 'projects.json'), JSON.stringify(known));
  await allowIn(data, path, allowed);
  // A browser knows the first name by itself. Here, no name is one that is not said.
  const network = [
    '--host-resolver-rules=MAP clinic.localhost 127.0.0.1, MAP *.example 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ];
  const app = await launch(data, { settings, network });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  await window.getByRole('navigation').getByRole('button', { name: 'clinic' }).first().click();
  await expect(window.locator('.xterm-rows')).toContainText('ready');
  return { app, window, path };
}

async function say(window: Page, step: object): Promise<void> {
  await window.locator('.xterm-helper-textarea').focus();
  await window.keyboard.insertText(JSON.stringify(step));
  await window.keyboard.press('Enter');
}

const shown = (app: ElectronApplication): Promise<string[]> =>
  app.evaluate(({ BrowserWindow, WebContentsView }) => {
    const views = BrowserWindow.getAllWindows()[0]?.contentView.children ?? [];
    const pages = views.filter((view) => view instanceof WebContentsView).slice(-2);
    return Promise.all(
      pages.map((view) =>
        (view as Electron.WebContentsView).webContents.executeJavaScript('document.body.innerText.trim()'),
      ),
    );
  });

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the addresses and the accounts of the product are at hand while it answers: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const { port, stop } = await product(theme === 'light');
    const { app, window, path } = await open({ theme, language });
    const site = `http://clinic.localhost:${port}/`;
    const account = (role: string, name: string) => ({
      role,
      login: `${name}@example.test`,
      password: `test-${name}-1`,
      demo: true,
    });
    const input = {
      addresses: [
        { name: said('The site', 'Le site'), address: site },
        { name: 'Administration', address: `${site}admin` },
        { name: said('API documentation', 'Documentation de l’API'), address: `${site}api/docs` },
      ],
      accounts: [
        account(said('Administrator', 'Administrateur'), 'admin'),
        account(said('Practitioner', 'Praticien'), 'practitioner'),
        account('Patient', 'patient'),
      ],
      signIn: [{ address: `${site}login`, login: 'Email', password: 'Password', press: 'Log in' }],
    };
    const tab = window.getByRole('tab', { name: said('Addresses', 'Adresses') });
    await expect(tab).toHaveCount(0);
    await say(window, { call: 'demo_set', input });
    await tab.click({ timeout: 20_000 * patience });
    const page = window.locator('dp-demo-page');
    await expect(page.locator('strong')).toHaveCount(6);
    await photograph(window, `demo-${theme}.png`);

    // One thing at a time in the clipboard, and nothing of the password on the screen.
    const copied = () => app.evaluate(() => (globalThis as { copied?: string[] }).copied);
    // The one of the system is shared with whoever works on this computer.
    await app.evaluate(({ clipboard }) => {
      const all: string[] = [];
      Object.assign(globalThis, { copied: all });
      Object.assign(clipboard, { writeText: (text: string) => all.push(text) });
    });
    const row = (name: string) => page.getByRole('group', { name, exact: true });
    const press = (name: string, english: string, french: string) =>
      row(name)
        .getByRole('button', { name: said(english, french), exact: true })
        .click();
    await press('Patient', 'Copy the login', 'Copier l’identifiant');
    await press('Patient', 'Copy the password', 'Copier le mot de passe');
    await press('Administration', 'Copy the address', 'Copier l’adresse');
    await expect.poll(copied).toEqual(['patient@example.test', 'test-patient-1', `${site}admin`]);
    expect(await page.innerHTML()).not.toContain('test-patient-1');

    // In the app, as one, then as another.
    await press('Patient', 'Sign in', 'Se connecter');
    await expect(window.locator('dp-preview-page')).toBeVisible();
    const hello = 'Hello patient@example.test';
    await expect.poll(() => shown(app)).toEqual([hello, hello]);
    await tab.click();
    await press(input.accounts[0]?.role ?? '', 'Sign in', 'Se connecter');
    const other = 'Hello admin@example.test';
    await expect.poll(() => shown(app)).toEqual([other, other]);
    await tab.click();
    await press(input.addresses[1]?.name ?? '', 'Preview', 'Aperçu');
    await expect(window.locator('dp-preview-page').getByRole('textbox').first()).toHaveValue(`${site}admin`);

    // The page to sign in is not the one that was said.
    await tab.click();
    const file = join(path, '.dummy-proof/demo.yaml');
    await writeFile(file, (await readFile(file, 'utf8')).replace('press: Log in', 'press: Open the door'));
    await press('Patient', 'Sign in', 'Se connecter');
    await expect(page.getByRole('alert')).toContainText('Patient', { timeout: 20_000 * patience });

    // It stops: they are told, where they are.
    stop();
    await expect(page).toContainText(said('Nothing answers', 'Plus rien ne répond'), {
      timeout: 20_000 * patience,
    });
    await window.getByRole('tab', { name: 'Session' }).click();
    await expect(tab).toHaveCount(0);
    await quit(app);
  });
}

test('a password goes in no page of another machine, even one that the product leads to', async () => {
  const { port, entered } = await product(false);
  const { app, window } = await open({ theme: 'dark', language: 'en' }, ['shop.example']);
  const site = `http://clinic.localhost:${port}/`;
  await say(window, {
    call: 'demo_set',
    input: {
      addresses: [{ name: 'The site', address: site }],
      accounts: [{ role: 'Patient', login: 'patient@example.test', password: 'test-patient-1', demo: true }],
      signIn: [{ address: `${site}away`, login: 'Email', password: 'Password', press: 'Log in' }],
    },
  });
  await window.getByRole('tab', { name: 'Addresses' }).click({ timeout: 20_000 * patience });
  const page = window.locator('dp-demo-page');
  await page
    .getByRole('group', { name: 'Patient', exact: true })
    .getByRole('button', { name: 'Sign in', exact: true })
    .click();
  // The form is there, on the other machine, and stays empty.
  await expect.poll(async () => (await shown(app)).join()).toContain('Log in');
  await expect(page.getByRole('alert')).toContainText('Patient', { timeout: 20_000 * patience });
  const [filled] = await app.evaluate(({ BrowserWindow, WebContentsView }) => {
    const views = BrowserWindow.getAllWindows()[0]?.contentView.children ?? [];
    return Promise.all(
      views
        .filter((view) => view instanceof WebContentsView)
        .slice(-2)
        .map((view) =>
          (view as Electron.WebContentsView).webContents.executeJavaScript(
            `location.hostname + [...document.querySelectorAll('input')].map((one) => one.value).join()`,
          ),
        ),
    );
  });
  expect(filled).toBe('shop.example,');
  expect(entered).toEqual([]);
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the product is one press away while it is made, as soon as it has a page: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const { port, stop } = await product(false);
    const { app, window, path } = await open({ theme, language });
    const link = window.getByRole('button', { name: said('View locally', 'Voir en local'), exact: true });
    await expect(link).toHaveCount(0);
    // As the planning wrote it. The agent has said nothing.
    await fillIdentity(await openProject(path), { localAddress: [`http://clinic.localhost:${port}`] });
    await expect(link).toBeVisible({ timeout: 20_000 * patience });
    await expect(link).toHaveAttribute('title', `http://clinic.localhost:${port}/`);
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    await photograph(window, `local-${theme}.png`);
    await link.focus();
    await window.keyboard.press('Enter');
    await expect(window.locator('dp-preview-page')).toBeVisible();
    await expect.poll(() => shown(app)).toEqual(['Clinic', 'Clinic']);
    stop();
    await expect(link).toHaveCount(0, { timeout: 20_000 * patience });
    await quit(app);
  });
}
