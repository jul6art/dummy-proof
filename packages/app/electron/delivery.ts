import { sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BrowserWindow, type Session, session } from 'electron';

/** A session of its own, that nothing keeps, and that reads one folder: the one of the record. */
const partition = 'delivery';
const longest = 60_000;

let own: Session | undefined;
/** The folders of the records that are open, or that are being printed. */
const folders = new Map<number, string>();

/** Whether an address is a file of a record that is open. */
function isOfRecord(address: string): boolean {
  const { protocol, host } = new URL(address);
  if (protocol !== 'file:' || host) return false;
  const path = fileURLToPath(address);
  return [...folders.values()].some((folder) => path.startsWith(folder + sep));
}

function sessionOfRecords(): Session {
  if (own) return own;
  own = session.fromPartition(partition, { cache: false });
  own.webRequest.onBeforeRequest(({ url }, decide) => decide({ cancel: !isOfRecord(url) }));
  own.setPermissionRequestHandler((_contents, _permission, decide) => decide(false));
  own.setPermissionCheckHandler(() => false);
  own.on('will-download', (event) => event.preventDefault());
  return own;
}

/** A window on the page of a record. No script runs there, and no link leads anywhere else. */
function windowOn(folder: string, isShown: boolean): BrowserWindow {
  sessionOfRecords();
  const window = new BrowserWindow({
    show: false,
    width: 1040,
    height: 900,
    autoHideMenuBar: true,
    backgroundColor: '#FFFFFF',
    webPreferences: {
      partition,
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });
  const { id, webContents: page } = window;
  folders.set(id, folder);
  window.on('closed', () => folders.delete(id));
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  page.on('will-frame-navigate', (event) => event.preventDefault());
  if (isShown) window.once('ready-to-show', () => window.show());
  return window;
}

const foot = `<div style="width: 100%; margin: 0 15mm; display: flex; justify-content: space-between; font: 7.5pt Helvetica, Arial, sans-serif;
  color: #56606b;"><span class="title"></span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

/** The page of a record as one file: the same thing, in pages that carry its name, its commit and their number. */
export async function printRecord(folder: string, page: string): Promise<Uint8Array> {
  const window = windowOn(folder, false);
  let clock: NodeJS.Timeout | undefined;
  try {
    const printed = (async () => {
      await window.loadURL(pathToFileURL(page).href);
      return window.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: foot,
        generateTaggedPDF: true,
        generateDocumentOutline: true,
      });
    })();
    const late = new Promise<never>((_, fail) => {
      clock = setTimeout(() => fail(new Error('This record takes too long to print')), longest);
    });
    return await Promise.race([printed, late]);
  } finally {
    clearTimeout(clock);
    window.destroy();
  }
}

let shown: BrowserWindow | undefined;

/** Opens the page of a record for the person, at one of its parts. One window: the last one asked for. */
export async function showRecord(folder: string, page: string, part?: string): Promise<void> {
  if (shown && !shown.isDestroyed()) shown.destroy();
  shown = windowOn(folder, true);
  await shown.loadURL(`${pathToFileURL(page).href}${part ? `#${part}` : ''}`);
}

/** The preview goes away with the window of the app. */
export function closeRecord(): void {
  if (shown && !shown.isDestroyed()) shown.destroy();
}
