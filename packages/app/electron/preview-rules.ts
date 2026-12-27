// What a page shown in the app can reach. Nothing here needs the browser: the rules are read, and tested, on their own.
import { readJson, writeJson } from './files.ts';

/** Whether the system gives this address to this computer alone. */
export const isLoopback = (address: string): boolean =>
  address === '::1' || /^127(\.\d{1,3}){3}$/.test(address);

/** A name that every browser keeps on this computer by itself. */
export const isNamedHere = (hostname: string): boolean =>
  hostname === '[::1]' || isLoopback(hostname) || /(^|\.)localhost$/.test(hostname);

/** Whether it is the address of a page, for this app or for the browser: the system would open the others with a program. */
export const isOfWeb = (url: string): boolean =>
  URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol);

/** A name that only a machine can explain: no public site ends like this. The others are never looked for. */
export const mayBeHere = (hostname: string): boolean =>
  /^[^.]+$|\.(test|local|lan|internal|home\.arpa)$/.test(hostname);

export interface Asked {
  url: string;
  /** The page itself, and not what it loads. */
  isPage: boolean;
  /** Where what asks comes from. Nothing when it does not say. */
  from?: string;
}

export interface Known {
  isHere(hostname: string): boolean;
  isAllowed(hostname: string): boolean;
}

/** `ask`: the person has not said yes to this site. `no`: a page never gets that. */
export type Answer = 'yes' | 'ask' | 'no';

/**
 * What becomes of a request. A page of this computer has what is on this computer, and the sites that the person said yes
 * to. One of a site they said yes to loads as in a browser, and gets nothing of this computer by its names: it can only send
 * them to a page of it, as when they come back from signing in. A name of the web that leads here is not known as one.
 */
export function answerTo({ url, isPage, from }: Asked, { isHere, isAllowed }: Known): Answer {
  if (!URL.canParse(url)) return 'no';
  const { protocol, hostname } = new URL(url);
  // What the page made itself is there already.
  if (['data:', 'blob:', 'about:'].includes(protocol)) return isPage && protocol !== 'about:' ? 'no' : 'yes';
  if (!(isPage ? ['http:', 'https:'] : ['http:', 'https:', 'ws:', 'wss:']).includes(protocol)) return 'no';
  const asker = from && URL.canParse(from) ? new URL(from).hostname : '';
  if (isHere(hostname)) return isPage || (asker && isHere(asker)) ? 'yes' : 'no';
  if (isAllowed(hostname) || (!isPage && asker && !isHere(asker) && isAllowed(asker))) return 'yes';
  return 'ask';
}

/** Whether a site says that no other product shows its pages. */
export function refusesToBeShown(headers: Record<string, string[]>): boolean {
  const valuesOf = (name: string) =>
    Object.entries(headers)
      .filter(([one]) => one.toLowerCase() === name)
      .flatMap(([, values]) => values)
      .flatMap((value) => value.split(','))
      .map((value) => value.trim().toLowerCase());
  const ancestors = valuesOf('content-security-policy')
    .flatMap((policy) => policy.split(';'))
    .map((one) => one.trim())
    .filter((one) => /^frame-ancestors(\s|$)/.test(one));
  // It is the one that counts when both are there.
  if (ancestors.length > 0) return ancestors.some((one) => !/\s\*(\s|$)/.test(one));
  return valuesOf('x-frame-options').some((value) => value === 'deny' || value === 'sameorigin');
}

/**
 * Whether a cookie goes with the sites that are taken back. One that a whole domain reads stays as long as another site of
 * it does: nobody knows which of them left it.
 */
export function goesWith(domain: string, gone: readonly string[], stay: readonly string[]): boolean {
  const isShared = domain.startsWith('.');
  const reads = (site: string) => site === domain.replace(/^\./, '') || (isShared && site.endsWith(domain));
  return gone.some(reads) && !(isShared && stay.some(reads));
}

/** The sites that the person said yes to, for each project. */
export class Sites {
  private readonly file: string;
  private readonly allowed: Map<string, string[]>;

  constructor(file: string) {
    this.file = file;
    const saved = Object.entries(Object(readJson(file)) as Record<string, unknown>);
    this.allowed = new Map(
      saved.map(([path, sites]) => [
        path,
        Array.isArray(sites) ? sites.filter((site) => typeof site === 'string') : [],
      ]),
    );
  }

  of(path: string): readonly string[] {
    return this.allowed.get(path) ?? [];
  }

  isAllowed(path: string, site: string): boolean {
    return this.of(path).includes(site);
  }

  allow(path: string, site: string): void {
    if (this.isAllowed(path, site)) return;
    this.allowed.set(path, [...this.of(path), site]);
    this.write();
  }

  /** Says whether they had said yes to it. */
  takeBack(path: string, site: string): boolean {
    if (!this.isAllowed(path, site)) return false;
    this.allowed.set(
      path,
      this.of(path).filter((one) => one !== site),
    );
    this.write();
    return true;
  }

  /** The project is off the list. */
  forget(path: string): void {
    if (this.allowed.delete(path)) this.write();
  }

  private write(): void {
    writeJson(this.file, Object.fromEntries(this.allowed));
  }
}
