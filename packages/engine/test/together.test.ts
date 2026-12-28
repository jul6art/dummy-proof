// Three programs write in the same project: the app, the server of the plugin and its hooks.
import { type ChildProcess, execFileSync, fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gateOf, openProject, type Project, prove, readState } from '@dummy-proof/engine';
import { expect, it, onTestFinished } from 'vitest';
import { box, file, killed, put, start, text } from './helpers/project.ts';

/** Starting a program takes much longer on Windows. */
const patience = process.platform === 'win32' ? 4 : 1;

const here = (name: string) => fileURLToPath(new URL(`./helpers/${name}`, import.meta.url));
const stage = { stage: 0 };

async function rival(project: Project): Promise<ChildProcess> {
  const child = fork(here('rival.ts'), [project.root, project.agreements ?? ''], { stdio: 'inherit' });
  onTestFinished(() => void child.kill());
  expect((await once(child, 'message'))[0]).toBe('ready');
  return child;
}

async function race(rounds: number): Promise<void> {
  const project = await start();
  const rivals = [
    [await rival(project), 'one'],
    [await rival(project), 'two'],
  ] as const;
  const empty = await text(project, 'stages/0.yaml');
  for (let round = 0; round < rounds; round++) {
    const answers = rivals.map(async ([child]) => (await once(child, 'message'))[0]);
    for (const [child, id] of rivals) child.send(id);
    expect(await Promise.all(answers)).toEqual(['done', 'done']);
    expect(await gateOf(project, stage)).toMatchObject({ open: true, missing: [] });
    expect((await readState(project)).status).toBe('gate-ready');
    await put(project, 'stages/0.yaml', empty);
  }
  expect((await readdir(file(project, '.'))).filter((name) => /lock|tmp/.test(name))).toEqual([]);
}

// A thousand times in all, side by side to take less time.
it(
  'two programs that tick two boxes at the same moment lose neither',
  async () => {
    await Promise.all([200, 200, 200, 200, 200].map(race));
  },
  60_000 * patience,
);

it('two calls of one program wait for each other too', async () => {
  const ids = Array.from({ length: 12 }, (_, i) => `box-${i}`);
  const project = await start(
    'repository',
    ids.map((id) => box(id)),
  );
  await Promise.all(ids.map((id) => prove(project, stage, id)));
  expect((await gateOf(project, stage)).open).toBe(true);
});

it('a program killed while it writes leaves the file as it was, and stops nobody', async () => {
  const project = await start();
  const before = await text(project, 'stages/0.yaml');
  // Killed at the worst moment: the new text is written beside, and not in place yet.
  const child = spawn(
    process.execPath,
    [
      '--import',
      new URL('./helpers/killed.ts', import.meta.url).href,
      here('once.ts'),
      project.root,
      'one',
      project.agreements ?? '',
    ],
    {
      stdio: 'inherit',
    },
  );
  expect(await once(child, 'exit')).toEqual(killed);
  expect(await text(project, 'stages/0.yaml')).toBe(before);
  expect(await readdir(file(project, '.'))).toContain('lock');
  const started = performance.now();
  await prove(await openProject(project.root), stage, 'two');
  expect(performance.now() - started).toBeLessThan(1_000);
  expect((await gateOf(project, stage)).missing).toEqual(['one']);
});

it.skipIf(process.platform === 'win32')(
  'a program that slept and lost its turn writes nothing more',
  async () => {
    const project = await start();
    // It stops by itself once its proof is written, before the box.
    const child = spawn(
      process.execPath,
      ['--import', here('asleep.ts'), here('once.ts'), project.root, 'one', project.agreements ?? ''],
      {
        stdio: ['ignore', 'inherit', 'pipe'],
      },
    );
    onTestFinished(() => void child.kill('SIGKILL'));
    const said = child.stderr.setEncoding('utf8').toArray();
    const lock = file(project, 'lock');
    while (!(await readdir(file(project, 'proofs'))).some((name) => name.endsWith('.yaml'))) {
      await new Promise((later) => setTimeout(later, 10));
    }
    // It stops an instant after that. Woken up before, it would sleep for ever.
    while (
      !execFileSync('ps', ['-o', 'state=', '-p', String(child.pid)], { encoding: 'utf8' }).startsWith('T')
    ) {
      await new Promise((later) => setTimeout(later, 10));
    }
    await utimes(lock, new Date(), new Date(Date.now() - 60_000));
    await prove(project, stage, 'two');
    const before = await text(project, 'stages/0.yaml');
    const over = once(child, 'exit');
    child.kill('SIGCONT');
    expect((await over)[0]).toBe(1);
    expect((await said).join('')).toContain('took over');
    expect(await text(project, 'stages/0.yaml')).toBe(before);
    expect((await gateOf(project, stage)).missing).toEqual(['one']);
  },
);

it(
  'a program killed at any moment leaves files that can be read',
  async () => {
    const project = await start();
    for (let round = 0; round < 25; round++) {
      const child = fork(here('rival.ts'), [project.root, project.agreements ?? ''], { stdio: 'inherit' });
      await once(child, 'message');
      child.send('one');
      child.send('two');
      await new Promise((later) => setTimeout(later, round % 9));
      child.kill('SIGKILL');
      await once(child, 'exit');
      await readState(project);
      await gateOf(project, stage);
    }
    await prove(project, stage, 'one');
    await prove(project, stage, 'two');
    expect((await gateOf(project, stage)).open).toBe(true);
  },
  30_000 * patience,
);

it('a lock nobody will ever give back is taken after a while, a live one is waited for', async () => {
  const project = await start();
  const lock = file(project, 'lock');
  // The number of a program that is running, as when the system gives the number of a dead one to another.
  await writeFile(lock, `${process.pid} from-another-day`);
  await utimes(lock, new Date(), new Date(Date.now() - 60_000));
  await prove(project, stage, 'one');

  // Killed before it wrote its name.
  await writeFile(lock, '');
  await utimes(lock, new Date(), new Date(Date.now() - 2_000));
  const started = performance.now();
  await prove(project, stage, 'one');
  expect(performance.now() - started).toBeLessThan(1_000);

  // Killed while it was removing the lock of another one that was killed.
  const gone = spawn(process.execPath, ['-e', '']);
  await once(gone, 'exit');
  await writeFile(lock, `${gone.pid} killed`);
  await writeFile(`${lock}.break`, `${gone.pid} killed-too`);
  const again = performance.now();
  await prove(project, stage, 'one');
  expect(performance.now() - again).toBeLessThan(1_000);

  await writeFile(lock, `${process.pid} at-work`);
  let ticked = false;
  const waiting = prove(project, stage, 'two').then(() => {
    ticked = true;
  });
  await new Promise((later) => setTimeout(later, 300));
  expect(ticked).toBe(false);
  expect(await text(project, 'lock')).toBe(`${process.pid} at-work`);
  await rm(lock);
  await waiting;
  expect((await gateOf(project, stage)).open).toBe(true);
});
