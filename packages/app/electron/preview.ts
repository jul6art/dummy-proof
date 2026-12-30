import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { addressOf, type Device, type Step } from '@dummy-proof/engine';
import type { Pictured } from '@dummy-proof/engine/person';
import {
  type BrowserWindow,
  clipboard,
  type OnBeforeRequestListenerDetails,
  type Session,
  screen,
  session,
  shell,
  type WebContents,
  WebContentsView,
} from 'electron';
import type { Places, PreviewAct, PreviewSeen } from './api.ts';
import {
  answerTo,
  goesWith,
  isLoopback,
  isNamedHere,
  isOfWeb,
  mayBeHere,
  refusesToBeShown,
  type Sites,
} from './preview-rules.ts';
import { doStep } from './steps.ts';
import type { Windows } from './windows.ts';

const devices = ['desktop', 'phone'] as const satisfies readonly Device[];
const widths = { desktop: 1280, phone: 390 } as const;
const heights = { desktop: 800, phone: 844 } as const;
/** More of them, nobody reads the list. */
const mostSites = 12;
/** A page can change its address at each letter that is typed. */
const settling = 300;
/** How long a page has to become quiet, once somebody signs in. */
const longestWait = 10_000;
const quiet = 400;
/**
 * Nothing answers there. The requests of a page are filtered, and a call from one browser to another is not a request: it
 * goes through this, like all that the person has not said yes to.
 */
const nowhere = 'socks5://127.0.0.1:9';
/** What the browser says of a page that something else took the place of, and of one that was not let through. */
const [aborted, notLetThrough] = [-3, -20];

const hostOf = (url: string | undefined): string => (url && URL.canParse(url) ? new URL(url).hostname : '');

/** The page that the person looks at for a project, in the width of a computer and of a phone. */
class Preview {
  seen: PreviewSeen;
  private readonly window: BrowserWindow;
  private readonly path: string;
  private readonly sites: Sites;
  private readonly tell: (seen: PreviewSeen) => void;
  private readonly views = new Map<Device, WebContentsView>();
  private made: Promise<void> | undefined;
  private own: Session | undefined;
  /** The one that the person touched last: the other one goes where it goes. */
  private leader: Device = 'desktop';
  /** The ones whose next page was loaded by the app: the other one has it already. */
  private readonly ours = new Set<Device>();
  /** The last page that was there: they say no to a site, and are back on it. */
  private last = '';
  /** The ones that showed a page: before it, there is nothing to go back to. */
  private readonly begun = new Set<Device>();
  private following: NodeJS.Timeout | undefined;
  private places: Places | undefined;
  private readonly sizes = new Map<Device, string>();
  private readonly here = new Map<string, Promise<boolean>>();
  /** Where each site that they said yes to had its pages go: what it can have left something from. */
  private readonly reached = new Map<string, Set<string>>();
  private ways: string | undefined;
  private opened: Promise<void> | undefined;
  private isInside = true;

  constructor(window: BrowserWindow, path: string, sites: Sites, tell: (seen: PreviewSeen) => void) {
    this.window = window;
    this.path = path;
    this.sites = sites;
    this.tell = tell;
    const allowed = [...(sites.of(path) ?? [])];
    this.seen = { address: '', status: 'empty', sites: [], allowed, canGoBack: false, wanted: '' };
  }

  /** The agent asks them to look at a page. What they have there stays, and nothing is loaded: they open it, or not. */
  ask(address: string): void {
    this.change({ wanted: address });
  }

  async open(address: string): Promise<void> {
    // Where a name leads can have changed.
    this.here.clear();
    // Both go there: the one that was to follow the other has nothing to follow any more.
    clearTimeout(this.following);
    const { wanted } = this.seen;
    this.change({ address, status: 'loading', sites: [], wanted: wanted === address ? '' : wanted });
    this.made ??= this.make();
    await this.made;
    for (const device of devices) this.load(device, address);
  }

  place(places: Places | undefined): void {
    this.places = places;
    this.lay();
  }

  act(act: PreviewAct): void {
    const { address, status, wanted } = this.seen;
    if (act === 'copy') clipboard.writeText(address);
    else if (act === 'outside') {
      if (isOfWeb(address)) shell.openExternal(address).catch(console.error);
    } else if (act === 'reload') void this.open(address);
    else if (act === 'look') {
      // There is nothing to take the place of, and nobody else hears of it.
      if (wanted && status === 'empty' && isNamedHere(hostOf(wanted))) void this.open(wanted);
    } else if (act === 'see') {
      if (wanted) void this.open(wanted);
    } else if (act === 'skip') this.change({ wanted: '' });
    else if (act === 'desktop' || act === 'phone') this.views.get(act)?.webContents.focus();
    else if (act === 'back') {
      if (this.canGoBack()) this.views.get(this.leader)?.webContents.navigationHistory.goBack();
    } else if (this.last) void this.open(this.last);
    else this.change({ address: '', status: 'empty', sites: [] });
  }

  /** Goes in the product as somebody of the demonstration. Says whether the page had all that it takes. */
  async signIn({ address, steps }: { address: string; steps: Step[] }): Promise<boolean> {
    this.made ??= this.make();
    await this.made;
    // Somebody else can be signed in, and the page would lead away from the one to sign in.
    await this.own?.clearStorageData({ origin: new URL(address).origin });
    await this.open(address);
    this.leader = 'desktop';
    const page = this.views.get('desktop')?.webContents;
    if (!page) return false;
    for (const step of steps) {
      await this.settled(page);
      // Only a page of this computer hears it, wherever the product led.
      if (this.seen.status !== 'shown' || !(await this.isHere(hostOf(page.getURL())))) return false;
      if ((await doStep(page, step)) === 'none') return false;
    }
    await this.settled(page);
    // They share what the product keeps: the other width is signed in too.
    clearTimeout(this.following);
    this.load('phone', page.getURL());
    return true;
  }

  /** Waits for the page to be there, and quiet for a while. */
  private async settled(page: WebContents): Promise<void> {
    const until = Date.now() + longestWait;
    let since = Date.now();
    while (Date.now() < until && Date.now() - since < quiet) {
      await new Promise((done) => setTimeout(done, 50));
      if (page.isLoading() || this.seen.status === 'loading') since = Date.now();
    }
  }

  allow(site: string): void {
    // Only what the page asked for: the interface cannot make one up.
    if (!this.seen.sites.includes(site)) return;
    this.sites.allow(this.path, site);
    void this.open(this.seen.address);
  }

  /** They change their mind: the site is not loaded any more, and what it left is gone. */
  async takeBack(site: string): Promise<void> {
    if (!this.sites.takeBack(this.path, site)) return;
    this.change({});
    const origins = this.reached.get(site);
    // Nothing came from it since the app started, and nothing is kept from one time to the next.
    if (!origins) return;
    this.reached.delete(site);
    await this.made;
    // A page keeps in memory what it took, and the ones it was on: the next one is new.
    this.drop();
    await this.clean(site, origins);
    if (hostOf(this.last) === site) this.last = '';
    const { address, status } = this.seen;
    if (status !== 'empty') await this.open(address);
  }

  /** Takes away what a site left, and the others that its pages went to, but for what another one needs. */
  private async clean(site: string, origins: ReadonlySet<string>): Promise<void> {
    const { own } = this;
    if (!own) return;
    const needed = new Set([...this.reached.values()].flatMap((some) => [...some]));
    const left = [...origins].filter(
      (one) => !needed.has(one) && !this.sites.isAllowed(this.path, hostOf(one)),
    );
    const names = [...new Set([site, ...left.map(hostOf)])];
    const stay = [...(this.sites.of(this.path) ?? []), ...[...needed].map(hostOf)];
    for (const { name, domain = '', path = '/', secure } of await own.cookies.get({})) {
      if (!goesWith(domain, names, stay)) continue;
      await own.cookies.remove(`${secure ? 'https' : 'http'}://${domain.replace(/^\./, '')}${path}`, name);
    }
    if (left.length === 0) return;
    await own.clearData({
      // The browser would take the cookies of the names around too.
      dataTypes: ['backgroundFetch', 'cache', 'fileSystems', 'indexedDB', 'localStorage', 'serviceWorkers'],
      origins: left,
      originMatchingMode: 'origin-in-all-contexts',
    });
  }

  /** The page as the person has it in front of them, in both widths: where they scrolled, with what they opened. */
  async take(): Promise<Pictured | undefined> {
    const { address, status } = this.seen;
    if (status !== 'shown' || !this.places) return undefined;
    // What they pin is on their product. The words of another site would go in a document that the agent follows.
    if (!(await this.isHere(hostOf(address)))) return undefined;
    // One pixel of the image for one of the page, whatever the screen: the report says where a pin is in these.
    const scale = 1 / screen.getDisplayMatching(this.window.getBounds()).scaleFactor;
    const shots = await Promise.all(
      devices.map(async (device) => {
        const page = this.views.get(device)?.webContents;
        if (!page) throw new Error('No page');
        const { cssVisualViewport: here } = await page.debugger.sendCommand('Page.getLayoutMetrics');
        const [width, height] = [Math.round(here.clientWidth), Math.round(here.clientHeight)];
        const { data } = await page.debugger.sendCommand('Page.captureScreenshot', {
          format: 'png',
          clip: { x: here.pageX, y: here.pageY, width, height, scale },
        });
        return { device, width, height, image: Buffer.from(String(data), 'base64') };
      }),
    );
    // The page went elsewhere meanwhile: the two would not be of the same one.
    if (this.seen.address !== address) return undefined;
    return { name: this.views.get(this.leader)?.webContents.getTitle() ?? '', address, shots };
  }

  close(): void {
    this.drop();
    this.own?.clearStorageData().catch(console.error);
  }

  /** The pages go, with all that they had in memory. Others are made for the next address. */
  private drop(): void {
    clearTimeout(this.following);
    for (const view of this.views.values()) {
      if (!this.window.isDestroyed()) this.window.contentView.removeChildView(view);
      view.webContents.close();
    }
    this.views.clear();
    this.made = undefined;
    for (const one of [this.ours, this.begun, this.sizes]) one.clear();
  }

  private canGoBack(): boolean {
    const page = this.views.get(this.leader)?.webContents;
    return this.begun.has(this.leader) && page?.navigationHistory.canGoBack() === true;
  }

  private change(some: Partial<PreviewSeen>): void {
    const allowed = [...(this.sites.of(this.path) ?? [])];
    const isStrange = this.sites.isLost(this.path);
    this.seen = { ...this.seen, allowed, isStrange, canGoBack: this.canGoBack(), ...some };
    this.lay();
    this.tell(this.seen);
  }

  private load(device: Device, address: string): void {
    const page = this.views.get(device)?.webContents;
    if (!page) return;
    // One that was not let through can still be ending, and it would take this one with it.
    if (page.isLoading()) page.stop();
    this.ours.add(device);
    // What went wrong is told by its events.
    page.loadURL(address).catch(() => {});
  }

  private async make(): Promise<void> {
    this.own ??= this.sessionOf();
    for (const device of devices) {
      const view = new WebContentsView({
        webPreferences: {
          session: this.own,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
          // They would be over the whole app, and twice: one for each width.
          disableDialogs: true,
          focusOnNavigation: false,
          spellcheck: false,
        },
      });
      view.setVisible(false);
      view.setBackgroundColor('#FFFFFF');
      view.setBorderRadius(9);
      this.views.set(device, view);
      this.window.contentView.addChildView(view);
      const { webContents: page } = view;
      page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
      await page.loadURL('about:blank');
      page.debugger.attach('1.3');
      const isPhone = device === 'phone';
      await page.debugger.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: isPhone });
      await page.debugger.sendCommand('Emulation.setEmitTouchEventsForMouse', {
        enabled: isPhone,
        configuration: isPhone ? 'mobile' : 'desktop',
      });
      this.listen(device, page);
    }
    this.lay();
  }

  private listen(device: Device, page: WebContents): void {
    const isLeader = () => device === this.leader;
    page.on('input-event', (_event, { type }) => {
      if (['mouseDown', 'touchStart', 'rawKeyDown', 'keyDown'].includes(type)) this.leader = device;
    });
    page.on('before-input-event', (event, { type, key }) => {
      if (key !== 'F6') return;
      event.preventDefault();
      if (type === 'keyDown') this.window.webContents.focus();
    });
    page.on('will-prevent-unload', (event) => event.preventDefault());
    page.setWindowOpenHandler(({ url }) => {
      // There is one page here: another one takes its place.
      if (isOfWeb(url)) page.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });
    page.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument && isLeader()) this.change({ status: 'loading', sites: [] });
    });
    page.on('did-navigate', (_event, url) => {
      // The empty one, that it began with.
      if (!this.begun.has(device)) page.navigationHistory.clear();
      this.begun.add(device);
      const isOurs = this.ours.delete(device);
      if (isLeader()) this.moved(url, !isOurs);
    });
    page.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame && isLeader()) this.moved(url, true);
    });
    page.on('did-fail-load', (_event, code, _words, url, isMainFrame) => {
      // One that was not let through can end once the app has loaded another one, that is still its own.
      if (!isMainFrame || code === aborted || code === notLetThrough) return;
      this.ours.delete(device);
      if (isLeader()) this.change({ address: url, status: 'failed' });
    });
    page.on('did-stop-loading', () => {
      if (isLeader() && this.seen.status === 'loading') this.change({ status: 'shown' });
    });
    page.on('render-process-gone', () => {
      if (isLeader()) this.change({ status: 'failed' });
    });
  }

  /** The page changed. The other width goes there too, unless the app loaded both. */
  private moved(address: string, isTheirs: boolean): void {
    this.last = address;
    this.change({ address });
    if (!isTheirs) return;
    clearTimeout(this.following);
    const other = this.leader === 'desktop' ? 'phone' : 'desktop';
    this.following = setTimeout(() => this.load(other, this.seen.address), settling);
  }

  /** Puts both pages where the interface leaves them room, at the same scale: each one has its real width. */
  private lay(): void {
    const isOn = this.seen.status === 'loading' || this.seen.status === 'shown';
    for (const [device, view] of this.views) {
      const place = isOn ? this.places?.[device] : undefined;
      view.setVisible(place !== undefined);
      if (place) view.setBounds(place);
      const scale = place ? Math.min(1, place.width / widths[device]) : 1;
      const size = {
        width: widths[device],
        height: place ? Math.round(place.height / scale) : heights[device],
        deviceScaleFactor: 0,
        mobile: device === 'phone',
        scale,
      };
      const page = view.webContents;
      const asked = JSON.stringify(size);
      if (this.sizes.get(device) === asked || !page.debugger.isAttached()) continue;
      this.sizes.set(device, asked);
      page.debugger.sendCommand('Emulation.setDeviceMetricsOverride', size).catch(console.error);
    }
  }

  /** One for each project, that nothing keeps: no page of another project, and none of the app, shares anything with it. */
  private sessionOf(): Session {
    const own = session.fromPartition(`preview-${createHash('sha256').update(this.path).digest('hex')}`);
    own.webRequest.onBeforeRequest((details, decide) => {
      this.isLetThrough(details).then(
        (is) => decide({ cancel: !is }),
        () => decide({ cancel: true }),
      );
    });
    own.webRequest.onHeadersReceived(({ url, resourceType, statusCode, responseHeaders }, decide) => {
      const isPage = resourceType === 'mainFrame' && Math.floor(statusCode / 100) !== 3;
      if (!isPage || !refusesToBeShown(responseHeaders ?? {})) {
        decide({});
        return;
      }
      // The product says it too, to the other sites: it is the person's, and it is shown.
      this.isHere(hostOf(url)).then((is) => {
        if (!is) this.change({ address: url, status: 'refused' });
        decide({ cancel: !is });
      }, console.error);
    });
    // A product under work signs its own certificate.
    own.setCertificateVerifyProc(({ hostname }, decide) => {
      this.isHere(hostname).then(
        (is) => decide(is ? 0 : -3),
        () => decide(-3),
      );
    });
    own.setPermissionRequestHandler((_contents, _permission, decide) => decide(false));
    own.setPermissionCheckHandler(() => false);
    own.on('will-download', (event) => event.preventDefault());
    return own;
  }

  /**
   * Whether a name is the one of this computer. Only one that can be is looked for, and the system can ask the network for it:
   * the others are not told to anybody.
   */
  private isHere(name: string): Promise<boolean> {
    if (isNamedHere(name)) return Promise.resolve(true);
    if (!mayBeHere(name)) return Promise.resolve(false);
    const known =
      this.here.get(name) ??
      lookup(name, { all: true }).then(
        (found) => found.length > 0 && found.every(({ address }) => isLoopback(address)),
        () => false,
      );
    this.here.set(name, known);
    return known;
  }

  private async isLetThrough(details: OnBeforeRequestListenerDetails): Promise<boolean> {
    const { url, resourceType, initiatorOrigin: from } = details;
    const isPage = resourceType === 'mainFrame';
    const [name, asker] = [hostOf(url), hostOf(from)];
    const [isIt, isAsker] = await Promise.all([this.isHere(name), this.isHere(asker)]);
    const answer = answerTo(
      { url, isPage, ...(from === undefined ? {} : { from }) },
      {
        isHere: (one) => (one === name ? isIt : one === asker && isAsker),
        isAllowed: (one) => this.sites.isAllowed(this.path, one),
      },
    );
    if (answer === 'yes') {
      if (isPage) this.isInside = isIt;
      if (!isIt) this.keepOrigin(url, name, asker);
      await this.openWays();
      return true;
    }
    if (isPage)
      this.change({
        address: url,
        status: answer === 'ask' ? 'asks' : 'failed',
        sites: answer === 'ask' ? [name] : [],
      });
    else if (answer === 'ask' && this.seen.status !== 'asks' && !this.seen.sites.includes(name))
      this.change({ sites: [...this.seen.sites, name].slice(0, mostSites) });
    return false;
  }

  /** What a page of a site takes elsewhere is there because they said yes to the site. */
  private keepOrigin(url: string, name: string, asker: string): void {
    const { protocol, origin } = new URL(url);
    if (!/^https?:$/.test(protocol)) return;
    const site = this.sites.isAllowed(this.path, name) ? name : asker;
    this.reached.set(site, (this.reached.get(site) ?? new Set()).add(origin));
  }

  /** From a page of this computer, the only ways are the ones to it, and to the sites that the person said yes to. */
  private async openWays(): Promise<void> {
    const known = await Promise.all([...this.here].map(async ([name, is]) => ((await is) ? [name] : [])));
    const names = [...known.flat(), ...(this.sites.of(this.path) ?? [])].toSorted();
    const ways = this.isInside ? names.join(';') : 'all';
    if (ways !== this.ways) {
      this.ways = ways;
      this.opened = this.own?.setProxy(
        this.isInside ? { proxyRules: nowhere, proxyBypassRules: ways } : { mode: 'system' },
      );
    }
    // The other width can have asked for the same: neither goes before they are there.
    await this.opened;
  }
}

/** The pages that the person looks at, one for each project. */
export class Previews {
  private readonly windows: Windows;
  private readonly sites: Sites;
  private readonly tell: (path: string, seen: PreviewSeen) => void;
  private readonly all = new Map<string, Preview>();

  constructor(windows: Windows, sites: Sites, tell: (path: string, seen: PreviewSeen) => void) {
    this.windows = windows;
    this.sites = sites;
    this.tell = tell;
    windows.main.on('closed', () => {
      for (const path of [...this.all.keys()]) this.close(path);
    });
  }

  of(path: string): Preview {
    const preview =
      this.all.get(path) ??
      new Preview(this.windows.of(path), path, this.sites, (seen) => this.tell(path, seen));
    this.all.set(path, preview);
    return preview;
  }

  /** Whether it is the address of a page: it opens then. */
  open(path: string, text: string): boolean {
    let address: string;
    try {
      address = addressOf(text);
    } catch {
      return false;
    }
    this.of(path).open(address).catch(console.error);
    return true;
  }

  forget(path: string): void {
    this.close(path);
    this.sites.forget(path);
  }

  close(path: string): void {
    this.all.get(path)?.close();
    this.all.delete(path);
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function checkPlaces(message: unknown): Places {
  const { desktop, phone } = Object(message) as Record<string, unknown>;
  const placeOf = (value: unknown) => {
    const { x, y, width, height } = Object(value) as Record<string, unknown>;
    if (!isNumber(x) || !isNumber(y) || !isNumber(width) || !isNumber(height)) throw new Error('Not a place');
    return {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  };
  return { desktop: placeOf(desktop), phone: placeOf(phone) };
}

const acts: readonly PreviewAct[] = [
  'back',
  'reload',
  'leave',
  'copy',
  'outside',
  'desktop',
  'phone',
  'look',
  'see',
  'skip',
];

export function checkPreviewAct(message: unknown): PreviewAct {
  const act = acts.find((one) => one === message);
  if (!act) throw new Error('Not something to do in a page');
  return act;
}
