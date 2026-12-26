import type { Page } from '@dummy-proof/engine/person';
import { BrowserWindow, type NativeImage, type Session, session } from 'electron';

const scheme = 'mockup';
/** A session of its own, that nothing keeps: neither a cookie nor a file of one page is there for the next one. */
const partition = 'mockups';
const longest = 15_000;

/** Nothing is fetched, nothing runs, and the page has no origin. */
const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox";

const pages = new Map<string, string>();
let own: Session | undefined;

function sessionOfPages(): Session {
  if (own) return own;
  own = session.fromPartition(partition, { cache: false });
  own.protocol.handle(scheme, ({ url }) => {
    const html = pages.get(url);
    const headers = { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': policy };
    return new Response(html ?? null, { status: html === undefined ? 404 : 200, headers });
  });
  own.webRequest.onBeforeRequest(({ url }, decide) =>
    decide({ cancel: !pages.has(url) && !url.startsWith('data:') }),
  );
  own.setPermissionRequestHandler((_contents, _permission, decide) => decide(false));
  own.setPermissionCheckHandler(() => false);
  own.on('will-download', (event) => event.preventDefault());
  return own;
}

let count = 0;

/** Draws a page of the agent, out of sight: a window without the system, without the network, and without scripts. */
async function drawOne({ html, width, height, density, isClear }: Page): Promise<Uint8Array> {
  sessionOfPages();
  const address = `${scheme}://page/${++count}`;
  pages.set(address, html);
  const window = new BrowserWindow({
    show: false,
    frame: false,
    width,
    height,
    useContentSize: true,
    transparent: isClear,
    backgroundColor: isClear ? '#00000000' : '#FFFFFFFF',
    webPreferences: {
      offscreen: { deviceScaleFactor: density },
      partition,
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  const { webContents: page } = window;
  let clock: NodeJS.Timeout | undefined;
  try {
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    page.on('will-frame-navigate', (event) => event.preventDefault());
    const drawn = (async () => {
      await page.loadURL(address);
      // What was painted before the end of the page is not it.
      const image = new Promise<NativeImage>((done) => {
        page.on('paint', (_event, _dirty, image) => {
          const { width: wide, height: high } = image.getSize();
          if (wide === width * density && high === height * density) done(image);
        });
      });
      page.invalidate();
      return (await image).toPNG();
    })();
    const late = new Promise<never>((_, fail) => {
      clock = setTimeout(() => fail(new Error('This page takes too long to draw')), longest);
    });
    return await Promise.race([drawn, late]);
  } finally {
    clearTimeout(clock);
    pages.delete(address);
    window.destroy();
  }
}

let last: Promise<unknown> = Promise.resolve();

/** One page after the other: each one is a program, and there can be sixty of them. */
export function draw(page: Page): Promise<Uint8Array> {
  const next = last.then(() => drawOne(page));
  last = next.catch(() => {});
  return next;
}
