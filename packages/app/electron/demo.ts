import { lookup } from 'node:dns/promises';
import { connect } from 'node:net';
import { type Demo, demoOf, type Step, stepsTo } from '@dummy-proof/engine';
import type { DemoAct, DemoSeen } from './api.ts';
import { isLoopback } from './preview-rules.ts';

const longest = 1_000;

/** Whether something listens at this address, on this computer. Nothing is asked of it, and no other machine is reached. */
async function answers(address: string): Promise<boolean> {
  const { protocol, hostname, port } = new URL(address);
  const host = hostname.replace(/^\[|\]$/g, '');
  // A browser keeps these on this computer by itself, and the system does not know all of them.
  const isNamed = /(^|\.)localhost$/.test(host);
  const places = isNamed ? ['127.0.0.1', '::1'] : isLoopback(host) ? [host] : [];
  if (places.length === 0) {
    const found = await lookup(host, { all: true }).catch(() => []);
    if (found.length === 0 || !found.every((one) => isLoopback(one.address))) return false;
    places.push(...found.map((one) => one.address));
  }
  const all = await Promise.all(
    places.map(
      (one) =>
        new Promise<boolean>((done) => {
          const socket = connect({ host: one, port: Number(port) || (protocol === 'https:' ? 443 : 80) });
          const end = (is: boolean) => {
            socket.destroy();
            done(is);
          };
          socket.setTimeout(longest, () => end(false));
          socket.once('connect', () => end(true));
          socket.once('error', () => end(false));
        }),
    ),
  );
  return all.includes(true);
}

/** What the person has at hand. One of the addresses is enough: the rest of the stack can start later. */
export async function demoSeen(project: { root: string }): Promise<DemoSeen | undefined> {
  const demo = await demoOf(project);
  if (!demo) return undefined;
  const { addresses, accounts, signIn } = demo;
  const up = await Promise.all(addresses.map(({ address }) => answers(address)));
  return {
    isUp: up.includes(true),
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
