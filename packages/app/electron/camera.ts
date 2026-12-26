import { lookup } from 'node:dns/promises';
import { NotTaken, type Take, type Took, widths } from '@dummy-proof/engine/person';
import { BrowserWindow, type Session, session, type WebContents } from 'electron';

/** A session of its own, that nothing keeps: neither the app nor the pages of the mockups share a cookie with it. */
const partition = 'screens';
const longest = 60_000;
/** How long a page has to become quiet. One that never does, like one that listens to its server, is taken as it is. */
const longestWait = 6_000;
const quiet = 400;
const heights = { desktop: 900, phone: 844 } as const;
/** Longer, nobody looks at the end of it, and the system does not draw it. */
const tallest = 12_000;
/** Away from the scripts of the page: it cannot change what is looked for there. */
const world = 907;

/**
 * Nothing answers there. The requests of a page are filtered, and a call from one browser to another is not a request: it
 * goes through this, like all that is not for the product.
 */
const nowhere = 'socks5://127.0.0.1:9';

const sleep = (time: number) => new Promise<void>((done) => setTimeout(done, time));

let own: Session | undefined;
let origins: readonly string[] = [];
let blocked = new Set<string>();
const waiting = new Set<number>();
let lastMove = 0;

/** Whether an address is one of the product on this computer. What the page made itself is there already. */
function isTheirs(address: string): boolean {
  const { protocol, origin, host } = new URL(address);
  if (protocol === 'data:' || protocol === 'about:') return true;
  if (protocol === 'blob:') return origins.includes(origin);
  // The page can listen to its server, at the same place.
  return protocol === 'ws:' || protocol === 'wss:'
    ? origins.some((one) => new URL(one).host === host)
    : origins.includes(origin);
}

function sessionOfScreens(): Session {
  if (own) return own;
  own = session.fromPartition(partition, { cache: false });
  own.webRequest.onBeforeRequest(({ id, url, resourceType }, decide) => {
    const cancel = !isTheirs(url);
    if (cancel) blocked.add(new URL(url).host || url.slice(0, 40));
    // What listens to its server never ends.
    else if (resourceType !== 'webSocket' && resourceType !== 'ping') waiting.add(id);
    lastMove = Date.now();
    decide({ cancel });
  });
  const over = ({ id }: { id: number }) => {
    waiting.delete(id);
    lastMove = Date.now();
  };
  own.webRequest.onCompleted(over);
  own.webRequest.onErrorOccurred(over);
  // A product under work signs its own certificate. No other machine is reached, so none is believed.
  own.setCertificateVerifyProc(({ hostname }, decide) =>
    decide(origins.some((one) => new URL(one).hostname === hostname) ? 0 : -3),
  );
  own.setPermissionRequestHandler((_contents, _permission, decide) => decide(false));
  own.setPermissionCheckHandler(() => false);
  own.on('will-download', (event) => event.preventDefault());
  return own;
}

/** Its port is a part of it: beside the product, something else can listen on the same machine. */
function placeOf(origin: string): string {
  const { protocol, hostname, port } = new URL(origin);
  return `${hostname}:${port || (protocol === 'https:' ? 443 : 80)}`;
}

/** Opens the way to the product, and to nothing else. */
async function openOnly(places: readonly string[]): Promise<void> {
  const its = sessionOfScreens();
  origins = places;
  await its.setProxy({
    proxyRules: nowhere,
    proxyBypassRules: ['<-loopback>', ...places.map(placeOf)].join(';'),
  });
  await its.closeAllConnections();
}

const isHere = (address: string): boolean => address === '::1' || /^127\./.test(address);

/** A name can be the one of another machine, whatever it ends with: only the system knows. */
async function checkIsHere(address: string): Promise<void> {
  const { hostname, origin } = new URL(address);
  // The browser keeps these on this computer by itself.
  if (hostname === '[::1]' || isHere(hostname) || /(^|\.)localhost$/.test(hostname)) return;
  const found = await lookup(hostname, { all: true }).catch(() => undefined);
  if (!found) throw new NotTaken('no-answer', origin);
  if (!found.every((one) => isHere(one.address))) throw new NotTaken('elsewhere', origin);
}

/** Waits for the page to load what it needs. */
async function settle(page: WebContents): Promise<void> {
  const until = Date.now() + longestWait;
  lastMove = Date.now();
  while (Date.now() < until) {
    await sleep(50);
    if (!page.isLoading() && waiting.size === 0 && Date.now() - lastMove >= quiet) return;
  }
}

/** Looks for something by the words a person reads there, and does what a person would. Runs in the page. */
const reach = (label: string, isPressed: boolean, words: string) => `(() => {
  const clean = (text) => (text ?? '').replace(/\\s+/g, ' ').trim().toLowerCase();
  const wanted = clean(${JSON.stringify(label)});
  const isPressed = ${JSON.stringify(isPressed)};
  const kinds = isPressed
    ? 'button, a, summary, label, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], input[type=submit], input[type=button], input[type=checkbox], input[type=radio]'
    : 'input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select, [contenteditable=true]';
  const all = [...document.querySelectorAll(kinds)].filter((one) => one.getClientRects().length > 0);
  const namesOf = (one) => [
    one.getAttribute('aria-label'),
    ...(one.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => id && document.getElementById(id)?.textContent),
    ...[...(one.labels ?? [])].map((label) => label.textContent),
    ...(isPressed ? [one.innerText, one.value] : [one.placeholder, one.name]),
    one.title,
  ].map(clean).filter(Boolean);
  const found = all.find((one) => namesOf(one).includes(wanted)) ?? all.find((one) => namesOf(one).some((name) => name.includes(wanted)));
  if (!found) return 'none';
  found.scrollIntoView({ block: 'center' });
  if (isPressed) { found.click(); return 'done'; }
  if (found instanceof HTMLSelectElement) {
    const option = [...found.options].find((one) => clean(one.textContent) === clean(${JSON.stringify(words)}));
    if (!option) return 'none';
    found.value = option.value;
    for (const type of ['input', 'change']) found.dispatchEvent(new Event(type, { bubbles: true }));
    return 'done';
  }
  found.focus();
  found.select?.();
  return 'type';
})()`;

/** Goes down the page, for what loads only when it is seen, then up again. */
const unroll = `(async () => {
  const next = () => new Promise((done) => setTimeout(done, 30));
  for (let y = 0; y < Math.min(document.documentElement.scrollHeight, ${tallest}); y += innerHeight) { scrollTo(0, y); await next(); }
  scrollTo(0, 0);
  await document.fonts.ready;
})()`;

async function open(page: WebContents, address: string): Promise<void> {
  await page.loadURL(address).catch((error: { code?: string }) => {
    // A page that sends somewhere else at once is on its way.
    if (error.code !== 'ERR_ABORTED') throw new NotTaken('no-answer', new URL(address).origin);
  });
}

async function takeOne({ address, steps, device, theme }: Take): Promise<Took> {
  const [width, height] = [widths[device], heights[device]];
  const window = new BrowserWindow({
    show: false,
    width,
    height,
    webPreferences: {
      session: sessionOfScreens(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      // Nobody would see them, and the page would wait for ever.
      disableDialogs: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  const { webContents: page } = window;
  let clock: NodeJS.Timeout | undefined;
  try {
    page.setAudioMuted(true);
    page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    let wrong = '';
    page.on('did-navigate', (_event, url, status) => {
      wrong = status >= 400 ? `${status} ${new URL(url).pathname}` : '';
    });
    const ready = async () => {
      await settle(page);
      if (wrong) throw new NotTaken('error-page', wrong);
    };
    page.on('will-prevent-unload', (event) => event.preventDefault());
    const taken = (async () => {
      await page.loadURL('about:blank');
      page.debugger.attach('1.3');
      const tell = (command: string, about: object) => page.debugger.sendCommand(command, about);
      const isPhone = device === 'phone';
      await tell('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: isPhone,
      });
      await tell('Emulation.setTouchEmulationEnabled', { enabled: isPhone });
      await tell('Emulation.setEmulatedMedia', {
        features: [
          { name: 'prefers-color-scheme', value: theme ?? 'light' },
          { name: 'prefers-reduced-motion', value: 'reduce' },
        ],
      });
      await open(page, address);
      await ready();
      for (const step of steps) {
        const [label, words] = 'press' in step ? [step.press, ''] : [step.fill, step.with];
        const code = reach(label, 'press' in step, words);
        const done = await page.executeJavaScriptInIsolatedWorld(world, [{ code }], true);
        if (done === 'none') throw new NotTaken('no-step', label);
        if (done !== 'type') await ready();
        else await page.insertText(words);
      }
      await page.executeJavaScriptInIsolatedWorld(world, [{ code: unroll }]);
      await settle(page);
      const { cssContentSize: size } = await tell('Page.getLayoutMetrics', {});
      const high = Math.min(Math.max(Math.ceil(size.height), height), tallest);
      const { data } = await tell('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height: high, scale: 1 },
      });
      return { image: Buffer.from(data, 'base64'), height: high, blocked: [...blocked] };
    })();
    const late = new Promise<never>((_, fail) => {
      clock = setTimeout(() => fail(new NotTaken('too-slow')), longest);
    });
    return await Promise.race([taken, late]);
  } finally {
    clearTimeout(clock);
    window.destroy();
    waiting.clear();
    // The next one signs in again, and finds nothing of this one.
    await own?.clearStorageData();
  }
}

let last: Promise<unknown> = Promise.resolve();

/** One screen after the other: they share what they can reach. */
export function take(one: Take): Promise<Took> {
  const next = last.then(async () => {
    await checkIsHere(one.address);
    await openOnly(one.origins);
    blocked = new Set();
    return takeOne(one);
  });
  last = next.catch(() => {});
  return next;
}
