import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProject, demoOf, type Project, setDemo } from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { actOnDemo, checkDemoAct, demoSeen } from '../electron/demo.ts';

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
  server = createServer((socket) => socket.end());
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
