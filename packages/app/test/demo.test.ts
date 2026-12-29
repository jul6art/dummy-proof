import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createServer as createSite, type RequestListener } from 'node:http';
import { createServer as createSecureSite } from 'node:https';
import { type AddressInfo, createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProject, demoOf, type Project, setDemo } from '@dummy-proof/engine';
import { fillIdentity } from '@dummy-proof/engine/person';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { actOnDemo, checkDemoAct, demoHere, demoSeen } from '../electron/demo.ts';

const lookup = vi.hoisted(() => vi.fn());
vi.mock('node:dns/promises', () => ({ lookup }));

const box = {
  id: 'brief',
  label: { en: 'The brief', fr: 'Le brief' },
  expects: { type: 'file', path: 'docs/history.md' },
} as const;
let project: Project;
let server: Server;
let port: number;

beforeEach(async () => {
  project = await createProject(mkdtempSync(join(tmpdir(), 'demo-')), {
    documents: 'local',
    checklist: [box],
  });
  // What it is asked is left unread: read, or the connection never closes.
  server = createServer(
    (socket) =>
      void socket
        .on('error', () => {})
        .resume()
        .end(),
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  ({ port } = server.address() as { port: number });
});
afterEach(() => void server.close());

const account = { role: 'Administrator', login: 'admin@example.test', password: 'test-admin-1', demo: true };
const set = (at: string, more: object = {}) =>
  setDemo(project, {
    addresses: [
      { name: 'The site', address: at },
      { name: 'Mail', address: 'http://127.0.0.1:9/' },
    ],
    accounts: [account],
    ...more,
  });

it('has them once something answers there, without their passwords', async () => {
  expect(await demoSeen(project)).toBeUndefined();
  for (const name of ['localhost', 'clinic.localhost', '127.0.0.1']) {
    await set(`http://${name}:${port}/`);
    expect(await demoSeen(project), name).toEqual({
      isUp: true,
      addresses: [
        { name: 'The site', address: `http://${name}:${port}/` },
        { name: 'Mail', address: 'http://127.0.0.1:9/' },
      ],
      accounts: [{ role: account.role, login: account.login }],
      canSignIn: false,
    });
  }
  // A name that leads here, and another one that also leads elsewhere. The system is asked once.
  lookup.mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
  await set(`http://clinic.test:${port}/`);
  for (let i = 0; i < 3; i++) expect((await demoSeen(project))?.isUp).toBe(true);
  expect(lookup).toHaveBeenCalledTimes(1);
  lookup.mockResolvedValue([
    { address: '127.0.0.1', family: 4 },
    { address: '192.0.2.1', family: 4 },
  ]);
  await set(`http://shared.test:${port}/`);
  expect((await demoSeen(project))?.isUp).toBe(false);
  lookup.mockRejectedValue(new Error('ENOTFOUND'));
  // A name that leads nowhere on this computer.
  await set(`http://nobody-has-this.test:${port}/`);
  expect((await demoSeen(project))?.isUp).toBe(false);
  await set(`http://localhost:${port}/`);
  await new Promise((done) => server.close(done));
  expect((await demoSeen(project))?.isUp).toBe(false);
});

it('copies one thing at a time, and opens and signs in with what the file says now', async () => {
  const signIn = {
    address: `http://localhost:${port}/login`,
    login: 'Email',
    password: 'Password',
    press: 'Go',
  };
  await set(`http://localhost:${port}/`);
  const hands = { copy: vi.fn(), open: vi.fn(), signIn: vi.fn(async () => true) };
  const act = async (one: string, name: string) =>
    actOnDemo(await demoOf(project), checkDemoAct(one), name, hands);
  expect(await act('copy-login', 'Administrator')).toBe(true);
  expect(await act('copy-password', 'Administrator')).toBe(true);
  expect(await act('copy-address', 'Mail')).toBe(true);
  expect(hands.copy.mock.calls).toEqual([['admin@example.test'], ['test-admin-1'], ['http://127.0.0.1:9/']]);
  expect(await act('outside', 'The site')).toBe(true);
  expect(hands.open).toHaveBeenCalledExactlyOnceWith(`http://localhost:${port}/`);
  // Nobody said where one signs in.
  expect(await act('sign-in', 'Administrator')).toBe(false);
  await set(`http://localhost:${port}/`, { signIn });
  expect(await act('sign-in', 'Administrator')).toBe(true);
  expect(hands.signIn).toHaveBeenCalledExactlyOnceWith({
    address: signIn.address,
    steps: [
      { fill: 'Email', with: account.login },
      { fill: 'Password', with: account.password },
      { press: 'Go' },
    ],
  });
  for (const [one, name] of [
    ['copy-login', 'Nobody'],
    ['outside', 'Administrator'],
    ['copy-password', 'The site'],
    ['sign-in', 'Nobody'],
  ] as const)
    expect(await act(one, name), one).toBe(false);
  expect(hands.copy).toHaveBeenCalledTimes(3);
  expect(() => checkDemoAct('copy')).toThrow();
});

describe('the page to look at while the work goes on', () => {
  /** What answers at an address, and how many times it was asked. */
  async function site(answer: RequestListener, at = 0): Promise<{ port: number; stop: () => Promise<void> }> {
    const its = createSite(answer);
    await new Promise<void>((done) => its.listen(at, '127.0.0.1', done));
    const stop = () =>
      new Promise<void>((done) => {
        its.close(() => done());
        its.closeAllConnections();
      });
    onTestFinished(stop);
    return { port: (its.address() as AddressInfo).port, stop };
  }
  const says = (...localAddress: string[]) => fillIdentity(project, { localAddress });
  const pageNow = async () => (await demoSeen(project))?.page;

  it('is the one of the identity sheet: the agent has nothing to say', async () => {
    const asked: (string | undefined)[] = [];
    const { port } = await site((request, response) => {
      asked.push(request.headers.host);
      response.end('<h1>Clinic</h1>');
    });
    const address = `http://dummy.localhost:${port}/`;
    await says(address.slice(0, -1));
    expect(await demoSeen(project)).toEqual({
      isUp: true,
      page: address,
      addresses: [{ name: `dummy.localhost:${port}`, address }],
      accounts: [],
      canSignIn: false,
    });
    // By its name, as a browser asks it. It builds its page each time: it is asked once.
    expect(asked).toEqual([`dummy.localhost:${port}`]);
    for (let i = 0; i < 3; i++) expect(await pageNow()).toBe(address);
    expect(asked).toHaveLength(1);
    // Beside the ones that the agent said, once each.
    await set(address);
    expect((await demoHere(project))?.addresses.map(({ name }) => name)).toEqual(['The site', 'Mail']);
    const copy = vi.fn();
    await says(`http://other.localhost:${port}`);
    const act = [await demoHere(project), 'copy-address', `other.localhost:${port}`] as const;
    expect(await actOnDemo(...act, { copy, open: vi.fn(), signIn: vi.fn() })).toBe(true);
    expect(copy).toHaveBeenCalledExactlyOnceWith(`http://other.localhost:${port}/`);
  });

  it('is not there when all that answers says that it found nothing', async () => {
    let now = 404;
    const { port, stop } = await site((_request, response) => void response.writeHead(now).end());
    await says(`http://localhost:${port}`);
    expect(await demoSeen(project)).toMatchObject({ isUp: true });
    expect(await pageNow()).toBeUndefined();
    // Stopped, then started again, it is asked at once.
    for (const status of [502, 500, 403]) {
      now = status;
      await says(`http://a${status}.localhost:${port}`);
      expect(await pageNow(), String(status)).toBeUndefined();
    }
    await stop();
    expect((await demoSeen(project))?.isUp).toBe(false);
    const again = await site((_request, response) => void response.end('Here'), port);
    expect(await pageNow()).toBe(`http://a403.localhost:${port}/`);
    await again.stop();
    expect(await pageNow()).toBeUndefined();
  });

  it('takes the first one that has a page, and waits for no slow one', async () => {
    const slow = await site(() => {});
    const { port } = await site((_request, response) => void response.writeHead(401).end());
    await says(`http://localhost:${slow.port}`, `http://localhost:${port}`);
    const from = performance.now();
    expect(await pageNow()).toBe(`http://localhost:${port}/`);
    expect(performance.now() - from).toBeLessThan(5_000);
  });

  it('goes where it is sent on this computer, with a certificate of the house, and no further', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'demo-'));
    const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
    const made = [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=clinic.localhost',
    ];
    execFileSync('openssl', [...made, '-keyout', key, '-out', cert], { stdio: 'ignore' });
    let status = 404;
    const its = { key: readFileSync(key), cert: readFileSync(cert) };
    const secure = createSecureSite(its, (_request, response) => void response.writeHead(status).end());
    await new Promise<void>((done) => secure.listen(0, '127.0.0.1', done));
    onTestFinished(() => void secure.close().closeAllConnections());
    const { port: its443 } = secure.address() as AddressInfo;
    let next = (name: string) => `https://${name}:${its443}/`;
    const { port } = await site((request, response) => {
      const [name = ''] = String(request.headers.host).split(':');
      response.writeHead(301, { location: next(name) }).end();
    });
    const pageOf = async (name: string) => {
      await says(`http://${name}.localhost:${port}`);
      return pageNow();
    };
    // What sends everybody to its `https` side does so whether the product is there or not.
    expect(await pageOf('one')).toBeUndefined();
    status = 200;
    expect(await pageOf('two')).toBe(`http://two.localhost:${port}/`);
    // To sign in on another machine: that one is asked nothing.
    next = () => 'https://accounts.example.com/login';
    lookup.mockClear();
    expect(await pageOf('three')).toBe(`http://three.localhost:${port}/`);
    expect(lookup).not.toHaveBeenCalled();
    // A circle ends.
    next = (name) => `http://${name}:${port}/`;
    expect(await pageOf('four')).toBeUndefined();
  });

  it('is never asked of another machine', async () => {
    lookup.mockResolvedValue([{ address: '192.0.2.1', family: 4 }]);
    await says('http://elsewhere.test:80');
    expect(await demoSeen(project)).toMatchObject({ isUp: false });
    expect(await pageNow()).toBeUndefined();
  });

  it('is still there when nobody can read what the agent said', async () => {
    const { port } = await site((_request, response) => void response.end('Here'));
    await writeFile(join(project.root, '.dummy-proof/demo.yaml'), 'addresses: 3\n');
    await expect(demoOf(project)).rejects.toThrow();
    await says(`http://localhost:${port}`);
    expect(await pageNow()).toBe(`http://localhost:${port}/`);
  });
});
