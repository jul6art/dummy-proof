import { lookup } from 'node:dns/promises';
import { request as plain } from 'node:http';
import { request as secure } from 'node:https';
import { connect, isIP } from 'node:net';
import { type Demo, demoOf, identityOf, type Step, stepsTo } from '@dummy-proof/engine';
import type { DemoAct, DemoSeen } from './api.ts';
import { isLoopback } from './preview-rules.ts';

const longest = 1_000;

/** Asked every few seconds, the system is not to look for the same name each time: it can be on the network. */
const kept = 60_000;
const known = new Map<string, { until: number; places: Promise<string[]> }>();

/** Where a name leads, when it is only on this computer. The system can ask it of the network, as for any name. */
function placesOf(host: string): Promise<string[]> {
  const now = performance.now();
  const before = known.get(host);
  if (before && before.until > now) return before.places;
  const places = lookup(host, { all: true }).then(
    (found) => (found.every(({ address }) => isLoopback(address)) ? found.map(({ address }) => address) : []),
    () => [],
  );
  known.set(host, { until: now + kept, places });
  return places;
}

/** Where something listens at this address, on this computer. Nothing is asked of it. */
async function listensAt(address: string): Promise<string | undefined> {
  const { protocol, hostname, port } = new URL(address);
  const host = hostname.replace(/^\[|\]$/g, '');
  // A browser keeps these on this computer by itself, and the system does not know all of them.
  const isNamed = /(^|\.)localhost$/.test(host);
  const places = isNamed ? ['127.0.0.1', '::1'] : isLoopback(host) ? [host] : await placesOf(host);
  const all = await Promise.all(
    places.map(
      (one) =>
        new Promise<string | undefined>((done) => {
          const socket = connect({ host: one, port: Number(port) || (protocol === 'https:' ? 443 : 80) });
          const end = (is: boolean) => {
            socket.destroy();
            done(is ? one : undefined);
          };
          socket.setTimeout(longest, () => end(false));
          socket.once('connect', () => end(true));
          socket.once('error', () => end(false));
        }),
    ),
  );
  return all.find((one) => one !== undefined);
}

/** To build a page can take a product under work this long. */
const slowest = 10_000;

/** What it says of a page: its status, and where it sends to. Only this computer is asked, whatever the name is. */
function ask(address: string, place: string): Promise<{ status: number; next?: string }> {
  const { protocol, host, hostname } = new URL(address);
  const asked = {
    hostname: place,
    headers: { host, accept: 'text/html,*/*' },
    agent: false,
    timeout: slowest,
    // A product under work signs its own certificate.
    ...(protocol === 'https:'
      ? { rejectUnauthorized: false, ...(isIP(hostname) ? {} : { servername: hostname }) }
      : {}),
  } as const;
  return new Promise((done) => {
    const nothing = () => done({ status: 0 });
    const request = (protocol === 'https:' ? secure : plain)(address, asked, (response) => {
      const { statusCode: status = 0, headers } = response;
      response.destroy();
      done({ status, ...(headers.location ? { next: headers.location } : {}) });
    });
    request.on('timeout', () => request.destroy()).on('error', nothing);
    request.end();
  });
}

/**
 * Whether there is a page at this address. That something listens does not say it: before the product, there can be what
 * sends each name to its container, and it says that it found nothing.
 */
async function hasPage(address: string, left = 5): Promise<boolean> {
  const place = await listensAt(address);
  if (!place) return false;
  const { status, next } = await ask(address, place);
  if (status < 300 || status >= 400 || !next) return (status >= 200 && status < 400) || status === 401;
  const to = URL.canParse(next, address) ? new URL(next, address) : undefined;
  // To sign in elsewhere, for example: the product has answered.
  if (to?.hostname !== new URL(address).hostname) return true;
  return left > 0 && hasPage(to.href, left - 1);
}

/** A product under work builds its page each time that it is asked: it is not, every few seconds. */
const often = { there: 30_000, missing: 10_000 };
const pages = new Map<string, { until: number; isThere: boolean; asking?: Promise<void> }>();

/** What is known of a page, asked again from time to time. A slow one is known the next time. */
async function pageIsAt(address: string): Promise<boolean> {
  const page = pages.get(address) ?? { until: 0, isThere: false };
  pages.set(address, page);
  if (!page.asking && page.until <= performance.now()) {
    page.asking = hasPage(address)
      .catch(() => false)
      .then((isThere) => {
        page.isThere = isThere;
        page.until = performance.now() + (isThere ? often.there : often.missing);
        delete page.asking;
      });
  }
  if (page.asking) await Promise.race([page.asking, new Promise((done) => setTimeout(done, longest))]);
  return page.isThere;
}

/**
 * Where the product answers on this computer: what the agent said, and what the identity sheet has said since the planning,
 * by its host. The accounts are the ones that the agent said.
 */
export async function demoHere(project: { root: string }): Promise<(Demo & { sheet: string[] }) | undefined> {
  const [demo, { values }] = await Promise.all([demoOf(project).catch(() => undefined), identityOf(project)]);
  const said = Array.isArray(values.localAddress) ? values.localAddress : [];
  const sheet = [...new Set(said.map((one) => new URL(String(one)).href))];
  if (!demo && sheet.length === 0) return undefined;
  const { addresses = [], accounts = [], ...rest } = demo ?? {};
  const isIn = (address: string) => addresses.some((one) => one.address === address);
  const others = sheet
    .filter((address) => !isIn(address))
    .map((address) => ({ name: address.replace(/^https?:\/\/|\/$/g, ''), address }));
  return { ...rest, addresses: [...addresses, ...others], accounts, sheet };
}

/** What the person has at hand. One of the addresses is enough: the rest of the stack can start later. */
export async function demoSeen(project: { root: string }): Promise<DemoSeen | undefined> {
  const demo = await demoHere(project);
  if (!demo) return undefined;
  const { addresses, accounts, signIn, sheet } = demo;
  // The one that they agreed to comes first.
  const all = [...new Set([...sheet, ...addresses.map(({ address }) => address)])];
  const up = await Promise.all(
    all.map(async (address) => {
      if (await listensAt(address)) return address;
      // Started again, it is asked at once.
      if (!pages.get(address)?.asking) pages.delete(address);
      return undefined;
    }),
  );
  const listening = up.filter((one) => one !== undefined);
  const shown = await Promise.all(listening.map(pageIsAt));
  const page = listening.find((_, i) => shown[i]);
  return {
    isUp: listening.length > 0,
    ...(page ? { page } : {}),
    addresses,
    accounts: accounts.map(({ role, login }) => ({ role, login })),
    canSignIn: signIn !== undefined,
  };
}

export interface Hands {
  copy(text: string): void;
  open(address: string): void;
  signIn(at: { address: string; steps: Step[] }): Promise<boolean>;
}

/** Does what the person asks of an address or of an account, as the file has it now. */
export async function actOnDemo(
  demo: Demo | undefined,
  act: DemoAct,
  name: string,
  { copy, open, signIn }: Hands,
): Promise<boolean> {
  const address = demo?.addresses.find((one) => one.name === name)?.address;
  const account = demo?.accounts.find(({ role }) => role === name);
  if (act === 'copy-address' || act === 'outside') {
    if (!address) return false;
    if (act === 'outside') open(address);
    else copy(address);
    return true;
  }
  if (!demo || !account) return false;
  if (act === 'sign-in') return demo.signIn ? signIn(stepsTo(demo, name)) : false;
  copy(act === 'copy-login' ? account.login : account.password);
  return true;
}

const acts: readonly DemoAct[] = ['copy-address', 'outside', 'copy-login', 'copy-password', 'sign-in'];

export function checkDemoAct(message: unknown): DemoAct {
  const act = acts.find((one) => one === message);
  if (!act) throw new Error('Not something to do with an address or an account');
  return act;
}
