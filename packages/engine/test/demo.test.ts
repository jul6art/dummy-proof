import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProject, demoOf, type Project, setDemo, stepsTo } from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { box, folder, text } from './helpers/project.ts';

const addresses = [
  { name: 'The site', address: 'http://localhost:3000/' },
  { name: 'Administration', address: 'https://clinic.localhost/admin' },
];
const accounts = [
  { role: 'Administrator', login: 'admin@example.test', password: 'test-admin-1', demo: true },
  { role: 'Patient', login: 'patient', password: 'demo-patient', demo: true },
];
const signIn = {
  address: 'http://localhost:3000/login',
  login: 'Email',
  password: 'Password',
  press: 'Log in',
};
const start = async (): Promise<Project> =>
  createProject(await folder(), { documents: 'repository', checklist: [box('a')] });
const file = (project: Project) => readFile(join(project.root, '.dummy-proof/demo.yaml'), 'utf8');

describe('the addresses and the accounts of demonstration', () => {
  it('are kept in a file that a person can read, and take the place of the ones before', async () => {
    const project = await start();
    expect(await demoOf(project)).toBeUndefined();
    await setDemo(project, { addresses, accounts, signIn });
    expect(await demoOf(project)).toEqual({ addresses, accounts, signIn });
    expect(await file(project)).toContain('role: Administrator');
    // The journal says that it was done, and not with what.
    expect(await text(project, 'journal.jsonl')).toContain('"addresses":2,"accounts":2');
    expect(await text(project, 'journal.jsonl')).not.toContain('test-admin-1');
    await setDemo(project, { addresses: addresses.slice(1), accounts: [] });
    expect(await demoOf(project)).toEqual({ addresses: addresses.slice(1), accounts: [] });
  });

  it('are on this computer, and nowhere else', async () => {
    const project = await start();
    for (const address of [
      'https://clinic.example.com/',
      'http://192.168.1.4:3000/',
      'http://localhost.example/',
      'http://127.0.0.1.example/',
      'http://admin:test@localhost:3000/',
      'file:///etc/hosts',
      'localhost:3000',
      '',
      7,
    ]) {
      const given = { addresses: [{ name: 'The site', address }], accounts };
      await expect(setDemo(project, given), String(address)).rejects.toThrow();
      const page = { addresses, accounts, signIn: { ...signIn, address } };
      await expect(setDemo(project, page), String(address)).rejects.toThrow();
    }
    for (const address of ['http://clinic.test/', 'http://127.0.0.1:8025/', 'http://[::1]:3000/'])
      await setDemo(project, { addresses: [{ name: 'The site', address }], accounts });
  });

  it('are of nobody: a real key, a real password or a real address is written nowhere', async () => {
    const project = await start();
    const key = `sk-${'a'.repeat(30)}`;
    const real = 'kX9!vR2q#Lm7';
    for (const wrong of [
      { password: key },
      { login: key },
      { password: real },
      { login: 'somebody@company.com' },
      { role: 'somebody@company.com' },
      { password: 'somebody@company.com' },
      { login: 'somebody＠company.com' },
      { demo: false },
      { demo: undefined },
      { password: '' },
      { password: 'two\nlines' },
    ]) {
      const refused = setDemo(project, { addresses, accounts: [{ ...accounts[0], ...wrong }] });
      await expect(refused, JSON.stringify(wrong)).rejects.toThrow();
      // Neither in what the agent reads back.
      await expect(refused).rejects.not.toMatchObject({
        message: expect.stringMatching(/sk-a|kX9|company/),
      });
    }
    await expect(file(project)).rejects.toThrow();
    for (const one of [key, real, 'company.com'])
      expect(await text(project, 'journal.jsonl')).not.toContain(one);
    for (const login of ['a@example.com', 'a@clinic.example', 'a@clinic.test', 'a@localhost'])
      await setDemo(project, { addresses, accounts: [{ ...accounts[0], login }] });
    // The sign is one like the others in a password.
    for (const password of ['test-P@ss-1', 'test@1', 'test-one@clinic.test'])
      await setDemo(project, { addresses, accounts: [{ ...accounts[0], password }] });
  });

  it('have each a name of their own', async () => {
    const project = await start();
    for (const wrong of [
      { addresses: [addresses[0], addresses[0]] },
      { accounts: [accounts[0], accounts[0]] },
      { addresses: 'none' },
      { accounts: Array.from({ length: 21 }, (_, i) => ({ ...accounts[0], role: `Role ${i}` })) },
      { signIn: { ...signIn, press: '' } },
    ])
      await expect(
        setDemo(project, { addresses, accounts, ...wrong }),
        JSON.stringify(wrong),
      ).rejects.toThrow();
  });

  it('are read again from the file as from anybody', async () => {
    const project = await start();
    await setDemo(project, { addresses, accounts, signIn });
    const before = await file(project);
    const path = join(project.root, '.dummy-proof/demo.yaml');
    for (const [from, to] of [
      ['http://localhost:3000/login', 'https://evil.example/login'],
      ['http://localhost:3000/\n', 'https://evil.example/\n'],
      ['demo: true', 'demo: false'],
      ['addresses:', 'addresses: 7\nothers:'],
    ] as const) {
      expect(before).toContain(from);
      await writeFile(path, before.replace(from, to));
      await expect(demoOf(project), to).rejects.toThrow();
    }
  });

  it('say what is done to go in as somebody', () => {
    const demo = { addresses, accounts, signIn } as Parameters<typeof stepsTo>[0];
    expect(stepsTo(demo, 'Patient')).toEqual({
      address: signIn.address,
      steps: [
        { fill: 'Email', with: 'patient' },
        { fill: 'Password', with: 'demo-patient' },
        { press: 'Log in' },
      ],
    });
    expect(() => stepsTo(demo, 'Nobody')).toThrow();
    const { signIn: _, ...none } = demo;
    expect(() => stepsTo(none, 'Patient')).toThrow();
  });
});
