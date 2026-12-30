import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createProject } from '@dummy-proof/engine';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import type { Bridge } from '../packages/app/electron/api.ts';
import { launch, type Options, photograph, quit, stateOf } from './app.ts';
import { allowIn } from './keys.ts';
import { patience } from './patience.ts';

// The page of the product, in the app. No test goes on the network: the sites of other machines are this one, under a name
// that nobody has.

const servers: Server[] = [];
test.afterEach(() => {
  for (const server of servers.splice(0)) server.close().closeAllConnections();
});

interface Site {
  port: number;
  /** What was asked of it, with the name it was asked under. */
  asked: string[];
}

/** A server that answers with a page for each path, and says what it was asked. */
async function serve(pages: (site: Site) => Record<string, string>, headers = {}): Promise<Site> {
  const site: Site = { port: 0, asked: [] };
  const server = createServer((request: IncomingMessage, response) => {
    const path = request.url ?? '/';
    if (path !== '/favicon.ico') site.asked.push(`${request.headers.host?.split(':')[0]}${path}`);
    const page = pages(site)[path.split('?')[0] ?? ''];
    response.writeHead(page === undefined ? 404 : 200, {
      'content-type': path.endsWith('.js') ? 'text/javascript' : 'text/html',
      ...headers,
    });
    response.end(page ?? 'Not found');
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  site.port = (server.address() as AddressInfo).port;
  return site;
}

const pageOf = (title: string, body = '') =>
  `<!doctype html><meta name="viewport" content="width=device-width"><title>${title}</title><h1>${title}</h1>${body}`;

const data = () => test.info().outputPath('data');

/**
 * `isStarted`: the project is where the engine puts a new one, so that the tools of the agent answer. `allowed`: the
 * sites that the person said yes to before, in the first project.
 */
async function open({
  isStarted = false,
  allowed = [],
  ...options
}: Options & { isStarted?: boolean; allowed?: string[] } = {}) {
  const known = ['clinic', 'stock'].map((name, i) => ({
    path: test.info().outputPath('work', name),
    name,
    lastOpened: `2026-01-0${9 - i}T00:00:00.000Z`,
  }));
  const label = { en: 'The brief', fr: 'Le brief' };
  const checklist = [{ id: 'brief', label, expects: { type: 'file', path: 'docs/history.md' } } as const];
  for (const { path } of known) {
    await mkdir(join(path, '.dummy-proof'), { recursive: true });
    if (!isStarted) await writeFile(join(path, '.dummy-proof/state.json'), JSON.stringify(stateOf(4, 3)));
    else await createProject(path, { documents: 'local', checklist });
  }
  const path = known[0]?.path ?? '';
  await mkdir(data(), { recursive: true });
  await writeFile(join(data(), 'projects.json'), JSON.stringify(known));
  if (allowed.length > 0) await allowIn(data(), path, allowed);
  const app = await launch(data(), {
    ...options,
    // Every name of another machine is this one.
    network: [
      '--host-resolver-rules=MAP *.example 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
    ],
  });
  const window = await app.firstWindow();
  await show(window, 'clinic');
  return { app, window, path };
}

async function show(window: Page, name: string): Promise<void> {
  await window.getByRole('navigation').getByRole('button', { name }).first().click();
  await expect(window.locator('.xterm-rows')).toContainText('ready');
}

/** Has the agent say these. */
async function tell(window: Page, steps: object[]): Promise<void> {
  await window.locator('.xterm-helper-textarea').focus();
  for (const step of steps) {
    await window.keyboard.insertText(JSON.stringify(step));
    await window.keyboard.press('Enter');
  }
}

/** Runs something in both pages: the one of a computer, then the one of a phone. */
function inPages<T>(app: ElectronApplication, code: string): Promise<T[]> {
  return app.evaluate(async ({ BrowserWindow, WebContentsView }, code) => {
    const views = BrowserWindow.getAllWindows()[0]?.contentView.children ?? [];
    const pages = views.filter((view) => view instanceof WebContentsView).slice(-2);
    return Promise.all(
      pages.map((view) => (view as Electron.WebContentsView).webContents.executeJavaScript(code)),
    );
  }, code);
}

const room = (window: Page, name: RegExp) => window.getByRole('group', { name });
const address = (window: Page) => window.getByRole('textbox', { name: 'Address' });

test('a link of the terminal opens the page in both widths, and a click in one goes there in both', async () => {
  const site = await serve(() => ({
    '/slots': pageOf('Slots', '<a href="/rooms" style="position:fixed;inset:0;font-size:90px">Rooms</a>'),
    '/rooms': pageOf('Rooms'),
  }));
  const { app, window } = await open();
  const link = `http://127.0.0.1:${site.port}/slots`;
  await window.locator('.xterm-helper-textarea').focus();
  await window.keyboard.type(`See ${link}.`);
  await window.keyboard.press('Enter');
  await expect(window.locator('.xterm-rows')).toContainText('received');
  const row = window.locator('.xterm-rows > div', { hasText: 'received' }).last();
  const tab = window.getByRole('tab', { name: 'Preview' });
  // The terminal looks for its links on its own time: on a busy computer, a click that comes at once finds none.
  await expect(async () => {
    const text = (await row.textContent()) ?? '';
    const box = await row.boundingBox();
    if (!box) throw new Error('Not on screen');
    const column = await window.evaluate(() => {
      const one = document.querySelector('.xterm-rows span');
      const { width } = one?.getBoundingClientRect() ?? { width: 0 };
      return width / (one?.textContent?.length || 1);
    });
    const at = box.x + (text.indexOf(link) + 10) * column;
    // It asks again for the links of a line once the mouse comes from another one: this one may have been half printed.
    await window.mouse.move(at, box.y - box.height / 2);
    await window.mouse.move(at - 3, box.y + box.height / 2);
    await window.mouse.click(at, box.y + box.height / 2);
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 });
  }).toPass({ timeout: 20_000 * patience });
  await expect(address(window)).toHaveValue(link);
  await expect.poll(() => inPages(app, 'document.title + innerWidth')).toEqual(['Slots1280', 'Slots390']);
  expect(await inPages(app, 'matchMedia("(pointer: coarse)").matches')).toEqual([false, true]);

  // Where the interface left it room.
  const desktop = await room(window, /width of a computer/).boundingBox();
  const bounds = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]
      ?.contentView.children.slice(-2)
      .map((view) => view.getBounds()),
  );
  expect(Math.abs((bounds?.[0]?.x ?? 0) - (desktop?.x ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs((bounds?.[0]?.width ?? 0) - (desktop?.width ?? 0))).toBeLessThanOrEqual(3);

  await app.evaluate(({ BrowserWindow }) => {
    const view = BrowserWindow.getAllWindows()[0]?.contentView.children.at(-2) as Electron.WebContentsView;
    for (const type of ['mouseDown', 'mouseUp'] as const)
      view.webContents.sendInputEvent({ type, x: 60, y: 60, button: 'left', clickCount: 1 });
  });
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Rooms', 'Rooms']);
  await expect(address(window)).toHaveValue(link.replace('slots', 'rooms'));
  await window.getByRole('button', { name: 'Back' }).click();
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Slots', 'Slots']);

  // Away from its tab, nothing of it is left over the rest.
  await window.getByRole('tab', { name: 'Session' }).click();
  const seen = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]
        ?.contentView.children.slice(-2)
        .map((view) => view.getVisible()),
    );
  await expect.poll(seen).toEqual([false, false]);
  await quit(app);
});

test('another machine is reached once the person says yes, and only in this project', async () => {
  const shop = await serve(() => ({ '/': pageOf('Shop'), '/a.js': 'document.title += "+a"' }));
  const site = await serve(() => ({
    '/': pageOf('Product', `<script src="http://cdn.example:${shop.port}/a.js"></script>`),
  }));
  const { app, window, path } = await open();
  await window.getByRole('tab', { name: 'Preview' }).click();
  await address(window).fill(`http://shop.example:${shop.port}/`);
  await address(window).press('Enter');
  await expect(window.getByText('This page is on another machine: shop.example. Load it?')).toBeVisible();
  expect(shop.asked).toEqual([]);
  await window.getByRole('button', { name: 'Not now' }).click();
  await expect(window.getByText('Write the address of your product')).toBeVisible();
  expect(shop.asked).toEqual([]);

  await address(window).fill(`http://shop.example:${shop.port}/`);
  await address(window).press('Enter');
  await window.getByRole('button', { name: 'Load it' }).click();
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Shop', 'Shop']);
  expect(new Set(shop.asked)).toEqual(new Set(['shop.example/']));
  // It is not their product: its words do not go in a report that the agent follows.
  await window.getByRole('button', { name: 'Annotate' }).click();
  await expect(window.getByRole('alert')).toContainText('Only a page of your product');
  await expect(window.locator('dp-annotate-page')).toHaveCount(0);

  // From a page to a site that they say no to: the page is there again.
  await address(window).fill(`http://other.example:${shop.port}/`);
  await address(window).press('Enter');
  await window.getByRole('button', { name: 'Not now' }).click();
  await expect(address(window)).toHaveValue(`http://shop.example:${shop.port}/`);
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Shop', 'Shop']);

  // A page of the product asks for each site that it takes something from.
  shop.asked.length = 0;
  await address(window).fill(`127.0.0.1:${site.port}`);
  await address(window).press('Enter');
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Product', 'Product']);
  expect(shop.asked).toEqual([]);
  await window.getByRole('button', { name: 'Allow cdn.example' }).click();
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Product+a', 'Product+a']);
  await expect(window.getByRole('button', { name: /^Allow / })).toHaveCount(0);
  expect(JSON.parse(await readFile(join(data(), 'sites.json'), 'utf8')).projects).toEqual({
    [path]: ['shop.example', 'cdn.example'],
  });
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`the person takes back a site that they said yes to, and what it left is gone: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const shop = await serve(() => ({ '/': pageOf('Shop'), '/a.js': 'document.title += "+a"' }), {
      'cache-control': 'max-age=3600',
    });
    const site = await serve(() => ({
      '/': pageOf('Product', `<script src="http://cdn.example:${shop.port}/a.js"></script>`),
    }));
    const allowed = ['cdn.example', 'shop.example'];
    const { app, window, path } = await open({ allowed, settings: { theme, language } });
    await window.setViewportSize({ width: 1440, height: 900 });
    await window.getByRole('tab', { name: said('Preview', 'Aperçu') }).click();
    const line = window.locator('.preview-allowed-line');
    const field = window.getByRole('textbox', { name: said('Address', 'Adresse') });
    const visit = async (where: string) => {
      await field.fill(where);
      await field.press('Enter');
    };
    const titles = () => inPages<string>(app, 'document.title');
    const left = () => inPages(app, '[document.cookie, localStorage.was ?? ""].join()');
    const cookies = () =>
      app.evaluate(async ({ BrowserWindow }) => {
        const view = BrowserWindow.getAllWindows()[0]?.contentView.children.at(
          -1,
        ) as Electron.WebContentsView;
        const all = await view.webContents.session.cookies.get({});
        return all.map(({ name }) => name).toSorted();
      });
    // Before any page, and in this project only.
    await expect(line).toContainText(said('Allowed sites: 2', 'Sites accordés : 2'));
    await visit(`127.0.0.1:${site.port}`);
    await expect.poll(titles).toEqual(['Product+a', 'Product+a']);
    await inPages(app, 'document.cookie = "ours=1"');
    await visit(`http://shop.example:${shop.port}/`);
    await expect.poll(titles).toEqual(['Shop', 'Shop']);
    await inPages(app, 'document.cookie = "theirs=1"; localStorage.was = "here"');
    expect(await left()).toEqual(['theirs=1,here', 'theirs=1,here']);

    // With the keyboard, on the page of the site itself: it is not there any more, and they are asked again.
    await line.focus();
    await window.keyboard.press('Enter');
    await photograph(window, `allowed-${theme}.png`);
    await window.keyboard.press('Tab');
    await window.keyboard.press('Tab');
    await expect(
      window.getByRole('button', { name: said('Take back shop.example', 'Reprendre shop.example') }),
    ).toBeFocused();
    await window.keyboard.press('Enter');
    const asks = window.locator('.preview-say');
    await expect(asks).toContainText('shop.example');
    await expect(line).toBeFocused();
    await expect(line).toContainText(said('Allowed sites: 1', 'Sites accordés : 1'));
    const kept = async () => JSON.parse(await readFile(join(data(), 'sites.json'), 'utf8')).projects;
    expect(await kept()).toEqual({ [path]: ['cdn.example'] });
    expect(await cookies()).toEqual(['ours']);
    await window.getByRole('button', { name: said('Not now', 'Pas maintenant') }).click();
    await expect(asks).toHaveCount(0);
    await visit(`http://shop.example:${shop.port}/`);
    await window.getByRole('button', { name: said('Load it', 'La charger') }).click();
    await expect.poll(titles).toEqual(['Shop', 'Shop']);
    expect(await left()).toEqual([',', ',']);

    // The page of the product took something from the other one: it is loaded again, without it.
    await visit(`127.0.0.1:${site.port}`);
    await expect.poll(titles).toEqual(['Product+a', 'Product+a']);
    shop.asked.length = 0;
    await window
      .getByRole('button', { name: said('Take back cdn.example', 'Reprendre cdn.example') })
      .click();
    await expect.poll(titles).toEqual(['Product', 'Product']);
    await expect(
      window.getByRole('button', { name: said('Allow cdn.example', 'Autoriser cdn.example') }),
    ).toBeVisible();
    expect(shop.asked).toEqual([]);
    expect(await cookies()).toEqual(['ours']);
    // The other project has none.
    await show(window, 'stock');
    await window.getByRole('tab', { name: said('Preview', 'Aperçu') }).click();
    await expect(line).toHaveCount(0);
    await quit(app);
  });
}

test('a page is there however fast the person answers, and is loaded once in each width', async () => {
  const shop = await serve(() => ({ '/': pageOf('Shop') }));
  const { app, window, path } = await open();
  await window.getByRole('tab', { name: 'Preview' }).click();
  // The page that was not let through is still ending there.
  const answer = (name: string, isYes: boolean) =>
    window.evaluate(
      ({ path, address, isYes }) =>
        new Promise<void>((done, fail) => {
          const { dummyProof: bridge } = globalThis as unknown as { dummyProof: Bridge };
          let isAnswered = false;
          bridge.onPreview((_, { status, sites: [site = ''] }) => {
            if (status !== 'asks' || isAnswered) return;
            isAnswered = true;
            (isYes ? bridge.allowSite(path, site) : bridge.actOnPreview(path, 'leave')).then(done, fail);
          });
          bridge.openPreview(path, address).catch(fail);
        }),
      { path, address: `http://${name}:${shop.port}/`, isYes },
    );
  // The second width is not sent there again, once the first one has moved.
  const isQuiet = () => new Promise((done) => setTimeout(done, 600));
  await answer('shop.example', true);
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Shop', 'Shop']);
  await isQuiet();
  expect(shop.asked).toEqual(['shop.example/', 'shop.example/']);
  // Back on the page that was there.
  await answer('other.example', false);
  await expect.poll(() => shop.asked.length).toBe(4);
  await isQuiet();
  expect(shop.asked).toHaveLength(4);
  expect(await inPages(app, 'document.title')).toEqual(['Shop', 'Shop']);
  // They go on in the page, and give another address at once: the width that was to follow has nothing to follow.
  shop.asked.length = 0;
  const address = `http://shop.example:${shop.port}/`;
  // Somebody listens before the page moves: it can be there first otherwise.
  await window.evaluate(
    ({ path, address }) => {
      const { dummyProof: bridge } = globalThis as unknown as { dummyProof: Bridge };
      const given = new Promise<void>((done, fail) => {
        let isGiven = false;
        bridge.onPreview((_, seen) => {
          if (isGiven || !seen.address.endsWith('?on')) return;
          isGiven = true;
          bridge.openPreview(path, address).then(() => done(), fail);
        });
      });
      Object.assign(globalThis, { given });
    },
    { path, address },
  );
  await inPages(app, `location.search = 'on'; 1`);
  await window.evaluate(() => (globalThis as unknown as { given: Promise<void> }).given);
  await expect.poll(() => inPages(app, 'location.search')).toEqual(['', '']);
  await isQuiet();
  expect(shop.asked.filter((asked) => !asked.endsWith('?on'))).toEqual(['shop.example/', 'shop.example/']);
  await quit(app);
});

test('a site that refuses to be shown is for the browser, and the product that says so is shown', async () => {
  const site = await serve(() => ({ '/': pageOf('Closed') }), { 'x-frame-options': 'DENY' });
  const { app, window } = await open();
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    Object.assign(shell, { openExternal: async (address: string) => opened.push(address) });
  });
  await window.getByRole('tab', { name: 'Preview' }).click();
  await address(window).fill(`http://closed.example:${site.port}/`);
  await address(window).press('Enter');
  await window.getByRole('button', { name: 'Load it' }).click();
  await expect(window.getByText('This site does not let another product show its pages.')).toBeVisible();
  // It is not there behind the words either.
  expect(await inPages(app, 'document.title')).not.toContain('Closed');
  await window.locator('.preview-say').getByRole('button', { name: 'Open in the browser' }).click();
  await expect
    .poll(() => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened))
    .toEqual([`http://closed.example:${site.port}/`]);

  await address(window).fill(`http://localhost:${site.port}/`);
  await address(window).press('Enter');
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Closed', 'Closed']);
  // Nothing answers there any more.
  for (const server of servers.splice(0)) server.close().closeAllConnections();
  await window.getByRole('button', { name: 'Reload' }).first().click();
  await expect(window.getByText('Nothing answers at this address.')).toBeVisible();
  await quit(app);
});

test('the agent has a page wait for the person, who goes in it and comes back with the keyboard', async () => {
  const site = await serve(() => ({ '/': pageOf('Slots', '<input autofocus>'), '/rooms': pageOf('Rooms') }));
  const { app, window, path } = await open({ isStarted: true, allowed: ['shop.example'] });
  await expect(window.getByRole('tab', { name: 'Preview' })).toHaveCount(0);
  const act = async (step: object) => {
    await window.locator('.xterm-helper-textarea').focus();
    await window.keyboard.insertText(JSON.stringify(step));
    await window.keyboard.press('Enter');
  };
  const refusals = async () =>
    (await window.locator('.xterm-rows').textContent())?.match(/Not the address of a page/g)?.length;
  for (const [i, given] of ['file:///etc/hosts', 'javascript:alert(1)'].entries()) {
    await act({ call: 'preview_open', input: { address: given } });
    await expect.poll(refusals).toBe(i + 1);
  }
  await expect(window.getByRole('tab', { name: 'Preview' })).toHaveCount(0);
  // Another machine waits for more than the tab, even one that they said yes to: the address itself says something to it.
  await act({ call: 'preview_open', input: { address: `http://shop.example:${site.port}/rooms?said=it` } });
  await window.getByRole('tab', { name: 'Preview a page to see' }).click();
  await expect(window.getByRole('button', { name: 'Open it' })).toBeVisible();
  await window.getByRole('button', { name: 'Not now' }).click();
  await expect(window.getByRole('button', { name: 'Open it' })).toHaveCount(0);
  expect(site.asked).toEqual([]);
  await window.getByRole('tab', { name: 'Session' }).click();
  await act({ call: 'preview_open', input: { address: `http://localhost:${site.port}/` } });
  // The terminal is not taken from somebody who writes in it.
  const tab = window.getByRole('tab', { name: 'Preview a page to see' });
  await expect(tab).toBeVisible();
  await expect(window.getByRole('tab', { name: 'Session' })).toHaveAttribute('aria-selected', 'true');
  // Nothing is asked of the product either before they look.
  expect(site.asked).toEqual([]);
  await tab.click();
  await expect(window.getByRole('tab', { name: 'Preview', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Slots', 'Slots']);

  // The window of a test is never the one that the system gives the keyboard to: what is asked of it is noted.
  await app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    const pages = window?.contentView.children.slice(-2) as Electron.WebContentsView[];
    const focused: string[] = [];
    Object.assign(globalThis, { focused });
    for (const [i, name] of ['desktop', 'phone'].entries())
      Object.assign(pages[i]?.webContents ?? {}, { focus: () => focused.push(name) });
    Object.assign(window?.webContents ?? {}, { focus: () => focused.push('app') });
  });
  const focused = () => app.evaluate(() => (globalThis as unknown as { focused: string[] }).focused);
  for (const [name, where] of [
    [/width of a computer/, 'desktop'],
    [/width of a phone/, 'phone'],
  ] as const) {
    await room(window, name).focus();
    await window.keyboard.press('Enter');
    await expect.poll(async () => (await focused()).at(-1)).toBe(where);
  }
  await app.evaluate(({ BrowserWindow }) => {
    const [desktop] = BrowserWindow.getAllWindows()[0]?.contentView.children.slice(-2) ?? [];
    const { webContents: page } = desktop as Electron.WebContentsView;
    for (const type of ['keyDown', 'keyUp'] as const) page.sendInputEvent({ type, keyCode: 'F6' });
  });
  await expect.poll(focused).toEqual(['desktop', 'phone', 'app']);

  // What they do in their product is not taken from them by the next page.
  await inPages(app, `document.querySelector('input').value = 'half a form'`);
  await window.getByRole('tab', { name: 'Session' }).click();
  await act({ call: 'preview_open', input: { address: `http://localhost:${site.port}/rooms` } });
  await tab.click();
  const wanted = window.locator('.preview-sites', { hasText: 'The agent asks you to look at this page' });
  await expect(wanted).toContainText('/rooms');
  expect(await inPages(app, `document.querySelector('input').value`)).toEqual(['half a form', 'half a form']);
  expect(site.asked).not.toContain('localhost/rooms');
  await wanted.getByRole('button', { name: 'Open it' }).click();
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Rooms', 'Rooms']);
  await expect(wanted).toHaveCount(0);

  // Another machine hears nothing that the agent says, even one that they said yes to.
  await address(window).fill(`http://shop.example:${site.port}/`);
  await address(window).press('Enter');
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Slots', 'Slots']);
  await window.getByRole('tab', { name: 'Session' }).click();
  await act({ call: 'preview_open', input: { address: `http://shop.example:${site.port}/rooms?said=it` } });
  await tab.click();
  await expect(wanted).toContainText('/rooms?said=it');
  expect(site.asked.filter((one) => one.includes('said'))).toEqual([]);
  await wanted.getByRole('button', { name: 'Not now' }).click();
  await expect(wanted).toHaveCount(0);
  expect(site.asked.filter((one) => one.includes('said'))).toEqual([]);
  await quit(app);

  // Another day: what the agent asked for before is no news.
  const again = await launch(data());
  const other = await again.firstWindow();
  await show(other, 'clinic');
  await expect(other.getByRole('tab', { name: 'Session' })).toBeVisible();
  expect(await readFile(join(path, '.dummy-proof/journal.jsonl'), 'utf8')).toContain('"event":"preview"');
  await expect(other.getByRole('tab', { name: /^Preview/ })).toHaveCount(0);
  await quit(again);
});

test('a page has none of the rights that a browser can give', async () => {
  let met = 0;
  const tracker = await serve(() => ({ '/': pageOf('Tracker') }));
  servers.at(-1)?.on('connection', () => met++);
  const site = await serve(() => ({
    '/': pageOf(
      'Product',
      `<link rel="preconnect" href="http://tracker.example:${tracker.port}"><a href="/file" download="file.txt">File</a>`,
    ),
    '/file': 'A file',
  }));
  const { app, window } = await open();
  await window.getByRole('tab', { name: 'Preview' }).click();
  await address(window).fill(`http://localhost:${site.port}/`);
  await address(window).press('Enter');
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Product', 'Product']);
  expect(await inPages(app, 'Notification.requestPermission()')).toEqual(['denied', 'denied']);
  const state = `navigator.permissions.query({ name: 'geolocation' }).then(({ state }) => state)`;
  expect(await inPages(app, state)).toEqual(['denied', 'denied']);
  await app.evaluate(({ BrowserWindow, WebContentsView }) => {
    const kept: boolean[] = [];
    Object.assign(globalThis, { kept });
    const views = BrowserWindow.getAllWindows()[0]?.contentView.children ?? [];
    const [page] = views.filter((view) => view instanceof WebContentsView).slice(-2);
    // After the app, that has said no to it.
    (page as Electron.WebContentsView).webContents.session.on('will-download', (event) => {
      kept.push(!event.defaultPrevented);
      event.preventDefault();
    });
  });
  await inPages(app, `document.querySelector('a').click()`);
  await expect
    .poll(() => app.evaluate(() => (globalThis as unknown as { kept: boolean[] }).kept))
    .toEqual([false, false]);
  // A call from one browser to another is not a request, and nothing filters it: it finds no way out.
  const call = `new Promise((done) => {
    const iceServers = [{ urls: 'turn:tracker.example:${tracker.port}?transport=tcp', username: 'a', credential: 'b' }];
    const peer = new RTCPeerConnection({ iceServers, iceTransportPolicy: 'relay' });
    peer.onicegatheringstatechange = () => peer.iceGatheringState === 'complete' && done('over');
    peer.createDataChannel('a');
    peer.createOffer().then((offer) => peer.setLocalDescription(offer));
    setTimeout(() => done('over'), 3000);
  })`;
  expect(await inPages(app, call)).toEqual(['over', 'over']);
  expect(met).toBe(0);
  await quit(app);
});

test('a certificate that nobody signed is taken from the product, and from no other machine', async () => {
  const folder = test.info().outputPath('certificate');
  await mkdir(folder, { recursive: true });
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
  const made = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost'];
  const names = ['-addext', 'subjectAltName=DNS:localhost,DNS:outside.example'];
  const isMade = await new Promise<boolean>((done) => {
    execFile('openssl', [...made, ...names, '-keyout', key, '-out', cert], (error) => done(!error));
  });
  test.skip(!isMade, 'There is no program here to make a certificate with');
  const server = createSecureServer(
    { key: await readFile(key), cert: await readFile(cert) },
    (_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(pageOf('Signed by nobody'));
    },
  );
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const { app, window } = await open();
  await window.getByRole('tab', { name: 'Preview' }).click();
  await address(window).fill(`https://localhost:${port}/`);
  await address(window).press('Enter');
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Signed by nobody', 'Signed by nobody']);
  await address(window).fill(`https://outside.example:${port}/`);
  await address(window).press('Enter');
  await window.getByRole('button', { name: 'Load it' }).click();
  await expect(window.getByText('Nothing answers at this address.')).toBeVisible();
  await quit(app);
});

test('two projects at the same address share nothing', async () => {
  const site = await serve(() => ({ '/': pageOf('Product') }));
  const { app, window } = await open();
  const visit = async () => {
    await window.getByRole('tab', { name: 'Preview' }).click();
    await address(window).fill(`localhost:${site.port}`);
    await address(window).press('Enter');
    await expect.poll(() => inPages(app, 'document.title')).toEqual(['Product', 'Product']);
  };
  const kept = '[localStorage.getItem("kept"), document.cookie].join()';
  await visit();
  await inPages(app, 'localStorage.setItem("kept", "here"); document.cookie = "one=1"; 1');
  // The two widths are the same person.
  expect(await inPages(app, kept)).toEqual(['here,one=1', 'here,one=1']);
  await show(window, 'stock');
  await visit();
  expect(await inPages(app, kept)).toEqual([',', ',']);
  await quit(app);
});

test('a page reaches nothing of the app, of the files, nor of this computer from elsewhere', async () => {
  const site = await serve(() => ({ '/': pageOf('Page') }), { 'access-control-allow-origin': '*' });
  const { app, window } = await open();
  await window.getByRole('tab', { name: 'Preview' }).click();
  const reach = (url: string) =>
    `fetch(${JSON.stringify(url)}).then((answer) => 'reached ' + answer.status, () => 'refused')`;
  await address(window).fill(`http://localhost:${site.port}/`);
  await address(window).press('Enter');
  await expect.poll(() => inPages(app, 'document.title')).toEqual(['Page', 'Page']);
  expect(await inPages(app, '[typeof dummyProof, typeof require, typeof process].join()')).toEqual([
    'undefined,undefined,undefined',
    'undefined,undefined,undefined',
  ]);
  for (const url of ['file:///etc/hosts', 'dummy-proof://app/index.html'])
    expect(await inPages(app, reach(url)), url).toEqual(['refused', 'refused']);
  expect(await inPages(app, reach(`http://127.0.0.1:${site.port}/`))).toEqual(['reached 200', 'reached 200']);
  // It is not led out of the web either.
  await inPages(app, `location.href = 'dummy-proof://app/index.html'; 1`);
  await expect.poll(() => inPages(app, 'location.hostname')).toEqual(['localhost', 'localhost']);
  // Nor by a page that it opens beside itself, which takes its place here.
  for (const url of ['file:///etc/hosts', 'dummy-proof://app/index.html', 'data:text/html,a']) {
    await inPages(app, `window.open(${JSON.stringify(url)}); 1`);
    await new Promise((done) => setTimeout(done, 200));
    expect(await inPages(app, 'location.hostname'), url).toEqual(['localhost', 'localhost']);
  }
  await inPages(app, `window.open('/?beside'); 1`);
  await expect.poll(() => inPages(app, 'location.search')).toEqual(['?beside', '?beside']);

  await address(window).fill(`http://outside.example:${site.port}/`);
  await address(window).press('Enter');
  await window.getByRole('button', { name: 'Load it' }).click();
  await expect.poll(() => inPages(app, 'location.hostname')).toEqual(['outside.example', 'outside.example']);
  site.asked.length = 0;
  for (const name of ['127.0.0.1', 'localhost'])
    expect(await inPages(app, reach(`http://${name}:${site.port}/secret`)), name).toEqual([
      'refused',
      'refused',
    ]);
  expect(site.asked).toEqual([]);

  // The interface cannot open anything else either, nor say yes to what no page asked for.
  const root = test.info().outputPath('work', 'clinic');
  const said = await window.evaluate(async (path) => {
    const { dummyProof } = globalThis as unknown as { dummyProof: Bridge };
    const all = await Promise.all(
      ['file:///etc/hosts', 'javascript:alert(1)', 'dummy-proof://app/'].map((one) =>
        dummyProof.openPreview(path, one),
      ),
    );
    await dummyProof.allowSite(path, 'evil.example');
    return all;
  }, root);
  expect(said).toEqual([false, false, false]);
  expect(await readFile(join(data(), 'sites.json'), 'utf8')).not.toContain('evil');
  await quit(app);
});

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  test(`what the person pins on a page is a report, and the agent is told of it: ${theme}`, async () => {
    const said = (english: string, french: string) => (language === 'fr' ? french : english);
    const cards = ['Mon 9:00', 'Tue 14:00', 'Wed 8:15'].map(
      (one) => `<p style="margin:12px;padding:32px;background:#dde3ea">${one}</p>`,
    );
    const site = await serve(() => ({
      '/': pageOf('Booking', `${cards.join('')}<div style="height:1500px"></div><footer>The end</footer>`),
    }));
    const { app, window, path } = await open({ isStarted: true, settings: { theme, language } });
    await window.setViewportSize({ width: 1440, height: 900 });
    const file = join(path, '.dummy-proof/state.json');
    await writeFile(file, (await readFile(file, 'utf8')).replace('"stage": 0', '"stage": 4'));
    await writeFile(
      join(path, '.dummy-proof/stages/4.yaml'),
      (await readFile(join(path, '.dummy-proof/stages/0.yaml'), 'utf8')).replace('stage: 0', 'stage: 4'),
    );
    // The agent has begun, and waits for a message.
    await tell(window, [{ event: 'SessionStart', with: { source: 'startup' } }, { event: 'Interrupt' }]);
    await expect(window.locator('.xterm-rows')).toContainText('told');
    await window.getByRole('tab', { name: said('Preview', 'Aperçu') }).click();
    const field = window.getByRole('textbox', { name: said('Address', 'Adresse') });
    await field.fill(`http://localhost:${site.port}/`);
    await field.press('Enter');
    const take = window.getByRole('button', { name: said('Annotate', 'Annoter') });
    await expect(take).toBeEnabled();
    await expect.poll(() => inPages(app, 'document.title')).toEqual(['Booking', 'Booking']);
    // The page as they have it in front of them, where they scrolled.
    await inPages(app, 'scrollTo(0, 100)');
    // Without the scroll bar, which takes a place in the page on some systems.
    const sizes = await inPages<[number, number]>(app, '[document.documentElement.clientWidth, innerHeight]');
    await take.click();

    const page = window.locator('dp-annotate-page');
    const pictures = page.locator('dp-picture img');
    await expect(pictures).toHaveCount(2);
    const natural = () =>
      pictures.evaluateAll((all) =>
        all.map((one) => [(one as HTMLImageElement).naturalWidth, (one as HTMLImageElement).naturalHeight]),
      );
    // One pixel for each of the page: the places of the report are in these.
    await expect.poll(natural).toEqual(sizes);
    const [desktop, phone] = [
      page.getByRole('button', { name: said('width of a computer', 'largeur d’ordinateur') }),
      page.getByRole('button', { name: said('width of a phone', 'largeur de téléphone') }),
    ];
    const words = [
      said('The “Book” button slips', 'Le bouton « Réserver » glisse'),
      said('Not translated: “Suivant”', 'Pas traduit : « Next »'),
      said('The slot is not shown again', 'Le créneau n’est pas redit'),
    ];
    for (const [i, one] of [phone, desktop, desktop].entries()) {
      await one.click({ position: { x: 60 + 90 * i, y: 40 + 50 * i } });
      // It is written at once, with no click.
      await expect(page.locator('.pins input').nth(i)).toBeFocused();
      await window.keyboard.type(words[i] ?? '');
    }
    await expect(page.locator('.pinned-one')).toHaveText(['2', '3', '1']);
    await photograph(window, `annotate-${theme}.png`);
    await page.getByRole('button', { name: said('Create the report', 'Créer le rapport') }).click();
    await expect(window.getByRole('status')).toContainText(
      said('Your report is written', 'Votre rapport est écrit'),
    );
    await photograph(window, `annotated-${theme}.png`);

    const folder = join(path, 'docs/corrections');
    const [images = '', report = ''] = (await readdir(folder)).sort();
    const rows = (await readFile(join(folder, report), 'utf8'))
      .split('\n')
      .filter((line) => /^\| P-/.test(line));
    expect(rows).toHaveLength(3);
    for (const [i, device] of ['phone', 'desktop', 'desktop'].entries()) {
      expect(rows[i]).toContain(`| P-${i + 1} | Booking, http://localhost:${site.port}/ |`);
      expect(rows[i]).toContain(`${device === 'phone' ? 390 : sizes[0]?.[0]} px |`);
      expect(rows[i]).toMatch(/\| \d+ × \d+ of \d+ × \d+ \|/);
      expect(rows[i]).toContain(words[i]);
      expect(rows[i]).toContain(`(${images}/booking-${device}.png)`);
    }
    expect((await readdir(join(folder, images))).sort()).toEqual([
      'booking-desktop.png',
      'booking-phone.png',
    ]);
    await window.getByRole('tab', { name: 'Session' }).click();
    await expect(window.locator('.xterm-rows')).toContainText(said('Plan them with', 'Planifie-les avec'));

    // One was a mistake: it goes out of the report, that still has it, and the agent is told.
    await window.getByRole('tab', { name: said('Preview', 'Aperçu') }).click();
    await window.getByRole('button', { name: said('Sent (1)', 'Envoyées (1)') }).click();
    const sent = window.locator('dp-reports-page');
    await expect(sent.locator('li')).toHaveCount(3);
    await expect
      .poll(() =>
        sent
          .locator('img')
          .evaluateAll((all) => all.every((one) => (one as HTMLImageElement).naturalWidth > 0)),
      )
      .toBe(true);
    await expect(sent).toContainText(said('Not planned yet', 'Pas encore planifiées'));
    await sent.getByRole('button', { name: said('Take out P-2', 'Retirer P-2') }).focus();
    await window.keyboard.press('Enter');
    await expect(sent.locator('li').nth(1)).toContainText(said('Taken out by you', 'Retiré par vous'));
    await expect(sent.getByRole('button', { name: /P-2/ })).toHaveCount(0);
    await photograph(window, `sent-${theme}.png`);
    expect(await readFile(join(folder, report), 'utf8')).toMatch(/Taken out by the person on [\d-]+: P-2\./);
    await sent.getByRole('button', { name: said('Take all out', 'Tout retirer') }).click();
    await expect(sent).toContainText(said('Nothing left to correct', 'Plus rien à corriger'));
    await expect(sent.getByRole('button')).toHaveCount(1);
    await sent.getByRole('button', { name: said('Back to the page', 'Revenir à la page') }).click();
    await expect.poll(() => inPages(app, 'document.title')).toEqual(['Booking', 'Booking']);
    await window.getByRole('tab', { name: 'Session' }).click();
    await tell(window, [{ event: 'UserPromptSubmit' }, { event: 'Interrupt' }]);
    await expect(window.locator('.xterm-rows')).toContainText(said('I take out of', 'Je retire de'));
    await quit(app);
  });
}
