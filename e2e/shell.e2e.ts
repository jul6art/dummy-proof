import { writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { appFolder, launch } from './app.ts';

const data = () => test.info().outputPath('data');
const themes = ['dark', 'light'] as const;
const languages = ['en', 'fr'] as const;

test('the app asks nothing of any network, at its start and from screen to screen', async () => {
  // Everything Chromium sends goes to this address, which only counts.
  let requests = 0;
  const proxy = createServer((socket) => {
    requests++;
    socket.destroy();
  });
  await new Promise<void>((ready) => proxy.listen(0, '127.0.0.1', ready));
  const { port } = proxy.address() as AddressInfo;
  // A port nobody listens to any more.
  const closed = createServer();
  await new Promise<void>((ready) => closed.listen(0, '127.0.0.1', ready));
  const { port: unused } = closed.address() as AddressInfo;
  await new Promise((done) => closed.close(done));
  const app = await launch(data(), {
    screen: 'components',
    network: [
      '-r',
      fileURLToPath(new URL('./connections.cjs', import.meta.url)),
      `--proxy-server=127.0.0.1:${port}`,
      '--proxy-bypass-list=<-loopback>',
    ],
  });
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('heading', { name: 'Components' })).toBeVisible();
    await window.getByRole('button', { name: 'Change the theme' }).click();
    await window.getByRole('button', { name: 'Passer en français' }).click();
    await expect(window.getByRole('heading', { name: 'Composants' })).toBeVisible();
    // What a browser does on its own, it does in its first seconds.
    await window.waitForTimeout(3_000);
    expect(requests).toBe(0);
    const opened = () => app.evaluate(() => (globalThis as unknown as { connections: string[] }).connections);
    expect(await opened()).toEqual([]);

    // Each counter counts, and only its own: the proxy sees Chromium, the list sees Node.
    await app.evaluate(({ net }) => net.fetch('http://example.test/').catch(() => undefined));
    expect(requests).toBeGreaterThan(0);
    expect(await opened()).toEqual([]);
    const chromium = requests;
    await app.evaluate((_, url) => fetch(url).catch(() => undefined), `http://127.0.0.1:${unused}/`);
    expect(await opened()).not.toEqual([]);
    expect(requests).toBe(chromium);
  } finally {
    await app.close();
    proxy.close();
  }
});

test('the interface has no access to the system', async () => {
  const app = await launch(data());
  const window = await app.firstWindow();
  const seen = await window.evaluate(() => ({
    globals: ['require', 'process', 'module', 'Buffer', 'electron'].filter((name) => name in globalThis),
    bridge: Object.keys((globalThis as unknown as { dummyProof: object }).dummyProof).sort(),
  }));
  expect(seen).toEqual({
    globals: [],
    bridge: [
      'acceptRecords',
      'acceptSmall',
      'actOnDemo',
      'actOnPreview',
      'addProjects',
      'agree',
      'allowSite',
      'answerCorrection',
      'answerRule',
      'answerStrangers',
      'answerWaiver',
      'approveHooks',
      'approveKit',
      'askAboutKit',
      'askForMessage',
      'asked',
      'away',
      'beginProject',
      'bringLogos',
      'buttons',
      'catchUp',
      'changeSession',
      'checkWorkaround',
      'checklist',
      'chooseBrief',
      'chooseFolder',
      'chooseLicense',
      'chooseMockups',
      'chooseReading',
      'chooseRules',
      'closeMessage',
      'closeReading',
      'comeBack',
      'commitKit',
      'connections',
      'correctDefect',
      'defect',
      'delivery',
      'demo',
      'detachProject',
      'detectAgent',
      'dropPages',
      'dropSmall',
      'enterProject',
      'entry',
      'file',
      'files',
      'filesChanged',
      'fillField',
      'findings',
      'forgetProject',
      'gates',
      'gauges',
      'identity',
      'joinImage',
      'keepUsual',
      'keeping',
      'kit',
      'leaveDefect',
      'leaveSmall',
      'listProjects',
      'logs',
      'lookAt',
      'lookAtFolder',
      'lookUp',
      'makeDelivery',
      'makeRepository',
      'measuredCosts',
      'messages',
      'mockups',
      'models',
      'onGauges',
      'onPreview',
      'onProject',
      'onSession',
      'onShow',
      'onSignal',
      'openPreview',
      'openProject',
      'output',
      'placePreview',
      'prepareDelivery',
      'pressInSession',
      'preview',
      'printedInSession',
      'proposedMessage',
      'readAlerts',
      'readCosts',
      'readSettings',
      'readings',
      'records',
      'refuseChange',
      'remember',
      'removeJoined',
      'reports',
      'resizeSession',
      'returnTo',
      'revealDelivery',
      'revealFile',
      'reviewSmall',
      'rule',
      'runBatches',
      'saveAlerts',
      'saveCosts',
      'saveModels',
      'saveSettings',
      'screens',
      'sendCorrections',
      'sendDefect',
      'sendMessage',
      'sendToSession',
      'setPace',
      'showDelivery',
      'showWindow',
      'showcase',
      'signBox',
      'signLate',
      'signStage',
      'skipOnline',
      'small',
      'smallBatches',
      'startSession',
      'stepAway',
      'stopAfter',
      'stopSession',
      'strangers',
      'takeBackSite',
      'takeOut',
      'takePage',
      'takeScreens',
      'takeSite',
      'toSign',
      'typeInSession',
      'version',
      'waiting',
      'wantChange',
      'wantInstead',
      'where',
      'without',
      'workarounds',
      'writeBadges',
    ],
  });
  const preferences = await app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    // Missing from the types of Electron, and the only way to read what is really applied.
    type Contents = { getLastWebPreferences(): Record<string, unknown> };
    return window && (window.webContents as unknown as Contents).getLastWebPreferences();
  });
  expect(preferences).toMatchObject({
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    webviewTag: false,
  });
  await app.close();
});

test('the policy of the page refuses inline scripts, eval, local files and other origins', async () => {
  const outside = test.info().outputPath('outside.js');
  await writeFile(outside, 'globalThis.injected = true');
  const app = await launch(data());
  const window = await app.firstWindow();
  const refused = await window.evaluate(async (file) => {
    const blocked: string[] = [];
    document.addEventListener('securitypolicyviolation', (event) => blocked.push(event.effectiveDirective));
    const load = (element: HTMLElement, attributes: object) =>
      document.body.append(Object.assign(element, attributes));
    load(document.createElement('script'), { textContent: 'globalThis.injected = true' });
    const local = new Promise<string>((done) => {
      const script = document.createElement('script');
      load(script, { src: file, onload: () => done('loaded'), onerror: () => done('refused') });
    });
    load(document.createElement('img'), { src: 'https://example.test/pixel.png' });
    load(document.createElement('iframe'), { src: 'https://example.test/' });
    await fetch('https://example.test/').catch(() => undefined);
    // In a task of the page: what the test runs itself is allowed to evaluate.
    const evaluated = await new Promise<string>((done) => {
      setTimeout(() => {
        try {
          done(String(new Function('return 1')()));
        } catch {
          done('refused');
        }
      });
    });
    const start = Date.now();
    while (blocked.length < 5 && Date.now() - start < 2_000)
      await new Promise((next) => setTimeout(next, 20));
    return { blocked: blocked.sort(), evaluated, local: await local, injected: 'injected' in globalThis };
  }, pathToFileURL(outside).href);
  expect(refused).toEqual({
    blocked: ['connect-src', 'frame-src', 'img-src', 'script-src', 'script-src-elem'],
    evaluated: 'refused',
    local: 'refused',
    injected: false,
  });
  await app.close();
});

test('the page is given no permission, and no spell checker that would download its words', async () => {
  const app = await launch(data());
  const window = await app.firstWindow();
  const permission = await window.evaluate(async () => [
    // Asked first: the answer to a request would hide what the page is told without one.
    (await navigator.permissions.query({ name: 'notifications' })).state,
    await Notification.requestPermission(),
  ]);
  expect(permission).toEqual(['denied', 'denied']);
  expect(await app.evaluate(({ session }) => session.defaultSession.isSpellCheckerEnabled())).toBe(false);
  await app.close();
});

test('the main process answers its own page only', async () => {
  const app = await launch(data());
  await app.firstWindow();
  const answer = await app.evaluate(
    async ({ BrowserWindow }, preload) => {
      const other = new BrowserWindow({ show: false, webPreferences: { preload } });
      await other.loadURL('data:text/html,<p>Another page</p>');
      return other.webContents.executeJavaScript(
        "dummyProof.readSettings().then(() => 'answered', (error) => error.message)",
      );
    },
    join(appFolder, 'dist/electron/preload.cjs'),
  );
  expect(answer).toContain('Not the interface');
  await app.close();
});

test('the menu speaks the language of the app', async () => {
  test.skip(process.platform !== 'darwin', 'Only macOS has a menu: see the test of the menu itself.');
  const app = await launch(data());
  const window = await app.firstWindow();
  const menu = () => app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map(({ label }) => label));
  expect(await menu()).toEqual(['Dummy-Proof', 'Edit', 'Window', 'Development']);
  await window.getByRole('button', { name: 'Passer en français' }).click();
  await expect.poll(menu).toEqual(['Dummy-Proof', 'Édition', 'Fenêtre', 'Développement']);
  await app.close();
});

/** Replaces the browser of the system with a list of what the app would have opened. */
async function watchLinks(app: ElectronApplication): Promise<() => Promise<string[]>> {
  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    shell.openExternal = async (url) => void opened.push(url);
  });
  return () => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
}

const follow = (window: Page, href: string, target: string) =>
  window.evaluate(
    ([href, target]) => {
      const link = Object.assign(document.createElement('a'), { href, target, textContent: 'x' });
      document.body.append(link);
      link.click();
    },
    [href, target] as const,
  );

test('the window never leaves its page, and only https links open outside', async () => {
  const app = await launch(data());
  const window = await app.firstWindow();
  await expect(window.getByRole('heading', { name: 'What are we building today?' })).toBeVisible();
  const opened = await watchLinks(app);
  const page = window.url();

  // First: Playwright would wait before a click for the end of the navigations refused below.
  await window.getByRole('link', { name: 'Powered by devinthehood' }).click();
  await expect.poll(opened).toEqual(['https://devinthehood.com/']);

  // Nothing happens when a navigation is refused: each one is given a moment to happen.
  for (const url of ['https://example.test/', 'http://127.0.0.1:9/', 'file:///', 'data:text/html,x']) {
    await follow(window, url, '');
    await window.waitForTimeout(100);
    expect(window.url(), url).toBe(page);
  }
  for (const url of ['file:///etc/hosts', 'javascript:alert(1)', 'http://example.test/']) {
    await follow(window, url, '_blank');
  }
  await window.waitForTimeout(100);
  expect(await opened()).toEqual(['https://devinthehood.com/']);
  expect(app.windows()).toHaveLength(1);
  expect(await window.evaluate(() => document.querySelector('h1')?.textContent)).toBe(
    'What are we building today?',
  );
  await app.close();
});

test('a message with the wrong shape is refused, and the app goes on', async () => {
  const app = await launch(data());
  const window = await app.firstWindow();
  await app.evaluate(() => {
    const failures: string[] = [];
    Object.assign(globalThis, { failures });
    process.on('unhandledRejection', (error) => failures.push(String(error)));
    process.on('uncaughtException', (error) => failures.push(String(error)));
  });
  const answers = await window.evaluate(() => {
    const bridge = (globalThis as unknown as { dummyProof: { saveSettings(value: unknown): Promise<void> } })
      .dummyProof;
    const wrong = [
      undefined,
      null,
      'dark',
      { theme: 'sepia', language: 'en', display: 'modern' },
      { theme: 'dark' },
    ];
    return Promise.all(
      wrong.map((value) =>
        bridge.saveSettings(value).then(
          () => 'accepted',
          (error: Error) => error.message,
        ),
      ),
    );
  });
  expect(answers).toHaveLength(5);
  for (const answer of answers) expect(answer).toContain('Not settings');
  expect(await app.evaluate(() => (globalThis as unknown as { failures: string[] }).failures)).toEqual([]);
  await window.getByRole('button', { name: 'Passer en français' }).click();
  await expect(window.getByRole('heading', { name: "Que construisons-nous aujourd'hui ?" })).toBeVisible();
  await app.close();
});

test('the theme and the language change in place, and are still there after a restart', async () => {
  const background = (window: Page) => window.evaluate(() => getComputedStyle(document.body).backgroundColor);
  let app = await launch(data());
  let window = await app.firstWindow();
  await expect(window.getByRole('heading', { name: 'What are we building today?' })).toBeVisible();
  expect(await background(window)).toBe('rgb(15, 19, 23)');
  await window.evaluate(() => Object.assign(globalThis, { sameDocument: true }));

  await window.getByRole('button', { name: 'Change the theme' }).click();
  await expect.poll(() => background(window)).toBe('rgb(245, 246, 247)');
  await window.getByRole('button', { name: 'Passer en français' }).click();
  await expect(window.getByRole('heading', { name: "Que construisons-nous aujourd'hui ?" })).toBeVisible();
  expect(await window.evaluate(() => 'sameDocument' in globalThis)).toBe(true);
  await app.close();

  app = await launch(data());
  window = await app.firstWindow();
  await expect(window.getByRole('heading', { name: "Que construisons-nous aujourd'hui ?" })).toBeVisible();
  expect(await background(window)).toBe('rgb(245, 246, 247)');
  await app.close();
});

/** The texts of the page whose contrast with what is behind them is under 4.5 to 1. */
const faint = (window: Page) =>
  window.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!canvas) throw new Error('no canvas');
    const rgba = (color: string) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data];
    };
    const luminance = (channels: number[]) => {
      const [r = 0, g = 0, b = 0] = channels.map((value) => {
        const part = value / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const behind = (element: Element | null): number[] => {
      if (!element) return [255, 255, 255];
      const [r = 0, g = 0, b = 0, alpha] = rgba(getComputedStyle(element).backgroundColor);
      return alpha === 255 ? [r, g, b] : behind(element.parentElement);
    };
    const opacity = (element: Element | null): number =>
      element ? Number(getComputedStyle(element).opacity) * opacity(element.parentElement) : 1;
    let measured = 0;
    const low: string[] = [];
    const measure = (text: string, color: string, element: Element) => {
      measured++;
      const [r = 0, g = 0, b = 0, alpha = 0] = rgba(color);
      const ground = behind(element);
      const part = (alpha / 255) * opacity(element);
      const drawn = [r, g, b].map((value, i) => value * part + (ground[i] ?? 0) * (1 - part));
      const [light = 0, dark = 0] = [luminance(drawn), luminance(ground)].sort((a, b) => b - a);
      const ratio = (light + 0.05) / (dark + 0.05);
      if (ratio < 4.5) low.push(`${text}: ${ratio.toFixed(2)}`);
    };
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode.textContent?.trim();
      const element = texts.currentNode.parentElement;
      if (text && element?.checkVisibility()) measure(text, getComputedStyle(element).color, element);
    }
    for (const input of document.querySelectorAll('input')) {
      if (input.placeholder)
        measure(input.placeholder, getComputedStyle(input, '::placeholder').color, input);
    }
    return { measured, low };
  });

const kit = [
  'button',
  'chip',
  'badge',
  'card',
  'field',
  'choices',
  'box',
  'toggle',
  'slider',
  'tabs',
  'stage-rail',
  'meter',
];

for (const theme of themes) {
  for (const language of languages) {
    test(`every component is drawn, readable and whole: ${theme}, ${language}`, async () => {
      const app = await launch(data(), { screen: 'components', settings: { theme, language } });
      const window = await app.firstWindow();
      await expect(window.locator('[data-component]').first()).toBeVisible();
      await window.evaluate(() => document.fonts.ready);
      const drawn = await window
        .locator('[data-component]')
        .evaluateAll((sections) => sections.map((section) => section.getAttribute('data-component')));
      expect(drawn).toEqual(kit);
      for (const name of kit) {
        const path = test.info().outputPath(`${name}-${theme}-${language}.png`);
        await window.locator(`[data-component=${name}]`).screenshot({ path });
      }
      const { measured, low } = await faint(window);
      expect(measured).toBeGreaterThan(40);
      expect(low).toEqual([]);
      const fonts = await window.evaluate(() =>
        [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family),
      );
      expect([...new Set(fonts)].sort()).toEqual(['Archivo', 'Inter', 'JetBrains Mono']);
      await app.close();
    });

    test(`the shell holds in its smallest window: ${theme}, ${language}`, async () => {
      const app = await launch(data(), { settings: { theme, language } });
      const window = await app.firstWindow();
      await expect(window.getByRole('heading', { level: 1 })).toBeVisible();
      await window.screenshot({ path: test.info().outputPath(`shell-${theme}-${language}.png`) });
      const [width = 0, height = 0] = await app.evaluate(({ BrowserWindow }) => {
        const [window] = BrowserWindow.getAllWindows();
        window?.setSize(...(window.getMinimumSize() as [number, number]));
        return window?.getContentSize() ?? [];
      });
      // A page that was given a size keeps it.
      await window.setViewportSize({ width, height });
      await window.waitForFunction(() => innerWidth <= 800);
      await window.screenshot({ path: test.info().outputPath(`shell-small-${theme}-${language}.png`) });
      const cut = await window.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('body, body *')]
          .filter((e) => !e.matches('.unseen') && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0)
          .filter((e) => getComputedStyle(e).display !== 'inline')
          .map((e) => e.className || e.tagName),
      );
      expect(cut).toEqual([]);
      const { measured, low } = await faint(window);
      expect(measured).toBeGreaterThan(5);
      expect(low).toEqual([]);
      await expect(window.getByRole('link', { name: 'Powered by devinthehood' })).toBeInViewport();
      await app.close();
    });
  }
}
